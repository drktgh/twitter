import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { parseSync } from "oxc-parser";
import { TwitterCatalogError } from "../errors.ts";

const X_ORIGIN = "https://x.com";
const X_ASSET_BASE = "https://abs.twimg.com/x-web/x-web/";
const X_API_ORIGIN = "https://api.x.com";
const DEFAULT_CONCURRENCY = 24;
const MAX_CHUNKS = 5_000;
const FETCH_TIMEOUT_MS = 20_000;
const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

export interface RequestHeaderTemplate {
  readonly name: string;
  readonly value: string;
  readonly source: string;
  readonly when: string;
}

export interface RequestTemplate {
  readonly method: string | null;
  readonly url: string;
  readonly headers: readonly RequestHeaderTemplate[];
  readonly query?: Readonly<Record<string, unknown>> | null;
  readonly body?: {
    readonly contentType?: string | null;
    readonly kind?: string | null;
    readonly shape?: unknown;
  } | null;
}

export interface OperationMetadata {
  readonly forcePost: boolean;
  readonly keepalive: boolean;
  readonly asLoggedInAccount: boolean;
  readonly getSendVariables: boolean;
  readonly headers: Readonly<Record<string, string>>;
}

export interface DiscoveredGraphQLOperation {
  readonly name: string;
  readonly id: string;
  readonly kind: "query" | "mutation" | "subscription";
  readonly url: string;
  readonly chunk: string;
  readonly metadata: OperationMetadata;
  readonly request: RequestTemplate;
  readonly variables?: readonly string[];
  readonly providedVariables?: readonly string[];
  readonly response?: unknown;
}

export interface DiscoveredRestEndpoint {
  readonly path: string;
  readonly url: string;
  readonly templated: boolean;
  readonly chunk: string;
  readonly request: RequestTemplate;
  readonly response?: unknown;
}

export interface XApiCatalog {
  readonly generatedAt: string;
  readonly origin: string;
  readonly build: string | null;
  readonly entry: string | null;
  readonly entries?: readonly string[];
  readonly graphql: {
    readonly endpoint: string;
    readonly operations: readonly DiscoveredGraphQLOperation[];
    readonly references?: readonly unknown[];
    readonly fragments?: Readonly<Record<string, unknown>>;
  };
  readonly rest: readonly DiscoveredRestEndpoint[];
}

export interface DiscoverCatalogOptions {
  readonly cacheDir?: string;
  readonly catalogPath?: string;
  readonly refresh?: boolean;
  readonly maxAgeMs?: number;
  readonly origin?: string;
  readonly assetBase?: string;
  readonly concurrency?: number;
  readonly fetchHtml?: (url: string) => Promise<string>;
}

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && "type" in value;
}

function propKeyName(prop: AstNode): string | null {
  const key = prop.key;
  if (!isAstNode(key)) return null;
  if (key.type === "Identifier" && typeof key.name === "string") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  return null;
}

function staticString(node: unknown): string | null {
  if (!isAstNode(node)) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (
    node.type === "TemplateLiteral" &&
    Array.isArray(node.expressions) &&
    node.expressions.length === 0 &&
    Array.isArray(node.quasis) &&
    node.quasis.length === 1
  ) {
    const quasi = node.quasis[0];
    if (isAstNode(quasi) && isAstNode(quasi.value) && typeof quasi.value.cooked === "string") {
      return quasi.value.cooked;
    }
  }
  return null;
}

function staticBoolean(node: unknown): boolean | null {
  if (!isAstNode(node)) return null;
  if (node.type === "Literal" && typeof node.value === "boolean") return node.value;
  if (node.type === "UnaryExpression" && node.operator === "!" && isAstNode(node.argument)) {
    if (node.argument.type === "Literal" && typeof node.argument.value === "number") {
      return node.argument.value === 0;
    }
    if (node.argument.type === "Literal" && typeof node.argument.value === "boolean") {
      return !node.argument.value;
    }
  }
  return null;
}

function walkAst(node: unknown, visit: (n: AstNode) => void): void {
  if (!isAstNode(node)) return;
  visit(node);
  for (const val of Object.values(node)) {
    if (Array.isArray(val)) {
      for (const item of val) walkAst(item, visit);
    } else if (isAstNode(val)) {
      walkAst(val, visit);
    }
  }
}

/** Extract the live `entry-client-*.js` URL from an X HTML page. */
export function discoverEntryUrl(html: string, assetBase = X_ASSET_BASE): string | null {
  const absMatch =
    /https:\/\/abs\.twimg\.com\/x-web\/x-web\/assets\/entry-client-[A-Za-z0-9._-]+\.js/.exec(html);
  if (absMatch) return absMatch[0];
  const relMatch = /["'(]((?:\.\/)?assets\/entry-client-[A-Za-z0-9._-]+\.js)["')]/.exec(html);
  if (relMatch?.[1]) {
    const cleaned = relMatch[1].replace(/^\.\//, "");
    return new URL(cleaned, assetBase).href;
  }
  return null;
}

/** Extract reachable JS chunk references (absolute, `assets/*`, and relative imports). */
export function extractChunkRefs(source: string, file = ""): string[] {
  const found = new Set<string>();
  const dir = file ? posix.dirname(file.replace(/^\/+/, "")) : "";

  for (const m of source.matchAll(/["'`](assets\/[A-Za-z0-9._/-]+\.js)["'`]/g)) {
    if (m[1]) found.add(m[1]);
  }
  for (const m of source.matchAll(
    /https:\/\/abs\.twimg\.com\/x-web\/x-web\/(assets\/[A-Za-z0-9._/-]+\.js)/g,
  )) {
    if (m[1]) found.add(m[1]);
  }
  for (const m of source.matchAll(
    /(?:import|from)\s*(?:\(\s*)?["'`](\.\.?\/[A-Za-z0-9._/-]+\.js)["'`]/g,
  )) {
    const rel = m[1];
    if (!rel) continue;
    const normalized = dir ? posix.normalize(posix.join(dir, rel)) : posix.normalize(rel);
    if (normalized.startsWith("assets/")) found.add(normalized);
  }
  return [...found].sort();
}

/**
 * Extract argument names and `__relay_internal__pv__*` provider keys for a named Relay
 * operation directly from a cached chunk's JS source.
 */
export function extractOperationArgsFromSource(
  source: string,
  operationName: string,
): { readonly variables: readonly string[]; readonly providedVariables: readonly string[] } {
  const variables = new Set<string>();
  const provided = new Set<string>();

  const candidates = [`\`${operationName}\``, `"${operationName}"`, `'${operationName}'`];
  for (const needle of candidates) {
    let offset = 0;
    while (offset < source.length) {
      const idx = source.indexOf(needle, offset);
      if (idx < 0) break;
      offset = idx + needle.length;
      const window = source.slice(Math.max(0, idx - 3_500), Math.min(source.length, idx + 4_500));

      for (const m of window.matchAll(
        /kind\s*:\s*[`"']LocalArgument[`"']\s*,\s*name\s*:\s*[`"']([^`"']+)[`"']/g,
      )) {
        const argName = m[1];
        if (!argName) continue;
        if (argName.startsWith("__relay_internal__pv__")) {
          provided.add(argName);
        } else {
          variables.add(argName);
        }
      }

      const pvBlockIdx = window.search(/providedVariables\s*:\s*\{/);
      if (pvBlockIdx >= 0) {
        let depth = 0;
        let end = window.indexOf("{", pvBlockIdx);
        for (; end < window.length; end += 1) {
          const ch = window[end];
          if (ch === "{") depth += 1;
          else if (ch === "}") {
            depth -= 1;
            if (depth === 0) break;
          }
        }
        const pvBlock = window.slice(pvBlockIdx, end + 1);
        for (const m of pvBlock.matchAll(/(__relay_internal__pv__[A-Za-z0-9_]+)/g)) {
          if (m[1]) provided.add(m[1]);
        }
      }

      for (const m of window.matchAll(/(__relay_internal__pv__[A-Za-z0-9_]+)/g)) {
        if (m[1]) provided.add(m[1]);
      }
    }
  }

  return {
    variables: [...variables].sort(),
    providedVariables: [...provided].sort(),
  };
}

function defaultGraphQLHeaders(): RequestHeaderTemplate[] {
  return [
    { name: "content-type", value: "application/json", source: "GraphQL fetcher", when: "always" },
    { name: "authorization", value: "Bearer <bearer token>", source: "client bearer token", when: "always" },
    { name: "x-twitter-auth-type", value: "OAuth2Session", source: "auth_token cookie", when: "authenticated" },
    { name: "x-csrf-token", value: "<ct0>", source: "ct0 cookie", when: "authenticated" },
    { name: "x-client-transaction-id", value: "<generated transaction id>", source: "transaction-id module", when: "always" },
  ];
}

function defaultRestHeaders(): RequestHeaderTemplate[] {
  return [
    { name: "authorization", value: "Bearer <bearer token>", source: "client bearer token", when: "always" },
    { name: "x-twitter-auth-type", value: "OAuth2Session", source: "auth_token cookie", when: "authenticated" },
    { name: "x-csrf-token", value: "<ct0>", source: "ct0 cookie", when: "authenticated" },
  ];
}

/** Parse persisted Relay GraphQL operations from a single JS bundle chunk. */
export function parseRelayOperations(
  source: string,
  chunk: string,
): DiscoveredGraphQLOperation[] {
  if (!source.includes("operationKind") || !source.includes("params")) {
    return [];
  }

  let ast: unknown;
  try {
    ast = parseSync(chunk, source, { sourceType: "module" }).program;
  } catch {
    return [];
  }

  const byName = new Map<string, DiscoveredGraphQLOperation>();

  walkAst(ast, (node) => {
    if (node.type !== "ObjectExpression" || !Array.isArray(node.properties)) return;

    let name: string | null = null;
    let id: string | null = null;
    let kind: "query" | "mutation" | "subscription" | null = null;
    const provided = new Set<string>();
    const metadata: {
      forcePost: boolean;
      keepalive: boolean;
      asLoggedInAccount: boolean;
      getSendVariables: boolean;
      headers: Record<string, string>;
    } = {
      forcePost: false,
      keepalive: false,
      asLoggedInAccount: false,
      getSendVariables: false,
      headers: {},
    };

    for (const prop of node.properties) {
      if (!isAstNode(prop) || prop.type !== "Property") continue;
      const key = propKeyName(prop);
      if (!key) continue;

      if (key === "name") name = staticString(prop.value);
      else if (key === "id") id = staticString(prop.value);
      else if (key === "operationKind") {
        const opKind = staticString(prop.value);
        if (opKind === "query" || opKind === "mutation" || opKind === "subscription") {
          kind = opKind;
        }
      } else if (key === "providedVariables" && isAstNode(prop.value) && Array.isArray(prop.value.properties)) {
        for (const pvProp of prop.value.properties) {
          if (!isAstNode(pvProp) || pvProp.type !== "Property") continue;
          const pvKey = propKeyName(pvProp);
          if (pvKey) provided.add(pvKey);
        }
      } else if (key === "metadata" && isAstNode(prop.value) && Array.isArray(prop.value.properties)) {
        for (const mProp of prop.value.properties) {
          if (!isAstNode(mProp) || mProp.type !== "Property") continue;
          const mk = propKeyName(mProp);
          if (!mk) continue;
          if (mk === "forcePost") metadata.forcePost = staticBoolean(mProp.value) ?? false;
          else if (mk === "keepalive") metadata.keepalive = staticBoolean(mProp.value) ?? false;
          else if (mk === "asLoggedInAccount") {
            metadata.asLoggedInAccount = staticBoolean(mProp.value) ?? false;
          } else if (mk === "getSendVariables") {
            metadata.getSendVariables = staticBoolean(mProp.value) ?? false;
          }
        }
      }
    }

    if (!name || !id || !kind) return;
    const method =
      kind === "mutation" || metadata.forcePost || metadata.getSendVariables ? "POST" : "GET";
    const url = `${X_API_ORIGIN}/graphql/${id}/${name}`;
    const existing = byName.get(name);
    const mergedProvided = new Set<string>([
      ...(existing?.providedVariables ?? []),
      ...provided,
    ]);
    const extracted = extractOperationArgsFromSource(source, name);
    for (const p of extracted.providedVariables) mergedProvided.add(p);

    const mergedVars = new Set<string>([
      ...(existing?.variables ?? []),
      ...extracted.variables,
    ]);

    byName.set(name, {
      name,
      id,
      kind,
      url,
      chunk,
      metadata,
      request: {
        method,
        url,
        headers: defaultGraphQLHeaders(),
        body:
          method === "POST"
            ? { contentType: "application/json", kind: "json", shape: { queryId: id, variables: "<GraphQL variables>" } }
            : null,
      },
      variables: [...mergedVars].sort(),
      providedVariables: [...mergedProvided].sort(),
    });
  });

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Extract REST API endpoints (`/1.1/*`, `/2/*`, `/i/api/*`) from a JS bundle chunk. */
export function parseRestEndpoints(source: string, chunk: string): DiscoveredRestEndpoint[] {
  const byPath = new Map<string, DiscoveredRestEndpoint>();
  const pathRe =
    /["'`](\/(?:1\.1|2|i\/api)\/[A-Za-z0-9_./:-]+(?:\.json)?(?:\?[^"'`\s]*)?)["'`]/g;

  for (const m of source.matchAll(pathRe)) {
    const rawPath = m[1];
    if (!rawPath || rawPath.length < 6) continue;
    const idx = m.index ?? 0;
    const nearby = source.slice(idx, Math.min(source.length, idx + 220));
    const methodMatch = /method\s*:\s*["'`](GET|POST|PUT|DELETE|PATCH)["'`]/i.exec(nearby);
    const method = methodMatch?.[1] ? methodMatch[1].toUpperCase() : null;
    const templated = rawPath.includes("${");
    const url = rawPath.startsWith("http") ? rawPath : `${X_API_ORIGIN}${rawPath}`;
    const existing = byPath.get(rawPath);
    if (existing && existing.request.method && !method) continue;
    byPath.set(rawPath, {
      path: rawPath,
      url,
      templated,
      chunk,
      request: {
        method,
        url,
        headers: defaultRestHeaders(),
      },
    });
  }

  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** Load an existing `x-apis.json` catalog file if readable. */
export function loadCatalogFile(path: string): XApiCatalog | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<XApiCatalog>;
    if (!parsed.graphql || !Array.isArray(parsed.graphql.operations) || !Array.isArray(parsed.rest)) {
      return null;
    }
    return {
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : new Date(0).toISOString(),
      origin: typeof parsed.origin === "string" ? parsed.origin : X_ORIGIN,
      build: typeof parsed.build === "string" ? parsed.build : null,
      entry: typeof parsed.entry === "string" ? parsed.entry : null,
      entries: Array.isArray(parsed.entries) ? parsed.entries : undefined,
      graphql: {
        endpoint: parsed.graphql.endpoint ?? `${X_API_ORIGIN}/graphql`,
        operations: parsed.graphql.operations,
        references: parsed.graphql.references,
        fragments: parsed.graphql.fragments,
      },
      rest: parsed.rest,
    };
  } catch {
    return null;
  }
}

/** Persist a discovered catalog to disk. */
export function saveCatalogFile(path: string, catalog: XApiCatalog): void {
  const fullPath = resolve(path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, JSON.stringify(catalog, null, 2));
}

async function fetchWithTimeout(url: string): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers: { "user-agent": DEFAULT_UA, accept: "*/*" },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Crawl X's live `x-web` bundle graph (entry -> chunks -> relative imports), extract every
 * persisted Relay operation and REST endpoint, cache chunks on disk, and persist `x-apis.json`.
 */
export async function discoverCatalog(options: DiscoverCatalogOptions = {}): Promise<XApiCatalog> {
  const origin = options.origin ?? X_ORIGIN;
  const assetBase = options.assetBase ?? X_ASSET_BASE;
  const cacheDir = options.cacheDir ? resolve(options.cacheDir) : undefined;
  const catalogPath =
    options.catalogPath ?? (cacheDir ? join(cacheDir, "x-apis.json") : undefined);

  if (!options.refresh && catalogPath) {
    const cached = loadCatalogFile(catalogPath);
    if (cached) {
      const ageMs = Date.now() - Date.parse(cached.generatedAt);
      const maxAge = options.maxAgeMs ?? 86_400_000;
      if (!Number.isFinite(ageMs) || ageMs <= maxAge) {
        return cached;
      }
    }
  }

  const bundlesDir = cacheDir ? join(cacheDir, "api-bundles") : undefined;
  const readChunk = async (relChunk: string): Promise<string | null> => {
    const clean = relChunk.replace(/^\/+/, "");
    const localPath = bundlesDir ? join(bundlesDir, clean) : null;
    if (!options.refresh && localPath && existsSync(localPath)) {
      return readFileSync(localPath, "utf8");
    }
    const url = new URL(clean, assetBase).href;
    const resp = await fetchWithTimeout(url);
    if (!resp.ok) return null;
    const text = await resp.text();
    if (localPath) {
      mkdirSync(dirname(localPath), { recursive: true });
      writeFileSync(localPath, text);
    }
    return text;
  };

  const fetchHtml = options.fetchHtml ?? (async (url: string) => (await fetchWithTimeout(url)).text());
  const html = await fetchHtml(origin);
  const entryUrl = discoverEntryUrl(html, assetBase);
  if (!entryUrl) {
    throw new TwitterCatalogError(`Could not find entry-client-*.js URL in ${origin} HTML`);
  }

  const entryChunk = entryUrl.replace(assetBase, "").replace(/^\/+/, "");
  const queue: string[] = [entryChunk];
  const seen = new Set<string>(queue);
  const operations = new Map<string, DiscoveredGraphQLOperation>();
  const restEndpoints = new Map<string, DiscoveredRestEndpoint>();
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);

  const worker = async (): Promise<void> => {
    while (queue.length > 0 && seen.size <= MAX_CHUNKS) {
      const chunk = queue.shift();
      if (!chunk) return;
      const src = await readChunk(chunk).catch(() => null);
      if (!src) continue;

      for (const op of parseRelayOperations(src, chunk)) {
        operations.set(op.name, op);
      }
      for (const ep of parseRestEndpoints(src, chunk)) {
        const prev = restEndpoints.get(ep.path);
        if (!prev || (!prev.request.method && ep.request.method)) {
          restEndpoints.set(ep.path, ep);
        }
      }
      for (const ref of extractChunkRefs(src, chunk)) {
        if (!seen.has(ref) && seen.size < MAX_CHUNKS) {
          seen.add(ref);
          queue.push(ref);
        }
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const catalog: XApiCatalog = {
    generatedAt: new Date().toISOString(),
    origin,
    build: null,
    entry: entryUrl,
    entries: [entryUrl],
    graphql: {
      endpoint: `${X_API_ORIGIN}/graphql`,
      operations: [...operations.values()].sort((a, b) => a.name.localeCompare(b.name)),
    },
    rest: [...restEndpoints.values()].sort((a, b) => a.path.localeCompare(b.path)),
  };

  if (catalogPath) {
    saveCatalogFile(catalogPath, catalog);
  }
  return catalog;
}

/** Indexed view over an {@link XApiCatalog} with alias fallback and lazy chunk enrichment. */
export class CatalogIndex {
  readonly raw: XApiCatalog;
  private readonly exactOps = new Map<string, DiscoveredGraphQLOperation>();
  private readonly lowerOps = new Map<string, DiscoveredGraphQLOperation>();
  private readonly restByPath = new Map<string, DiscoveredRestEndpoint>();
  private readonly bundlesDir: string | null;
  private readonly enrichedCache = new Map<
    string,
    { readonly variables: readonly string[]; readonly providedVariables: readonly string[] }
  >();

  constructor(catalog: XApiCatalog, options?: { readonly cacheDir?: string }) {
    this.raw = catalog;
    this.bundlesDir = options?.cacheDir ? join(resolve(options.cacheDir), "api-bundles") : null;
    for (const op of catalog.graphql.operations) {
      this.exactOps.set(op.name, op);
      this.lowerOps.set(op.name.toLowerCase(), op);
    }
    for (const ep of catalog.rest) {
      this.restByPath.set(ep.path, ep);
    }
  }

  /** Look up a GraphQL operation by exact name or ordered fallback aliases. */
  getOperation(nameOrAliases: string | readonly string[]): DiscoveredGraphQLOperation | null {
    const names = typeof nameOrAliases === "string" ? [nameOrAliases] : nameOrAliases;
    for (const name of names) {
      const exact = this.exactOps.get(name);
      if (exact) return this.withEnrichedArgs(exact);
    }
    for (const name of names) {
      const lower = this.lowerOps.get(name.toLowerCase());
      if (lower) return this.withEnrichedArgs(lower);
    }
    return null;
  }

  /** Resolve a GraphQL operation or throw {@link TwitterCatalogError} with close suggestions. */
  requireOperation(nameOrAliases: string | readonly string[]): DiscoveredGraphQLOperation {
    const found = this.getOperation(nameOrAliases);
    if (found) return found;

    const names = typeof nameOrAliases === "string" ? [nameOrAliases] : nameOrAliases;
    const first = names[0] ?? "";
    const needle = first.toLowerCase();
    const suggestions = this.raw.graphql.operations
      .map((op) => op.name)
      .filter((name) => name.toLowerCase().includes(needle.slice(0, 6)))
      .slice(0, 8);

    throw new TwitterCatalogError(
      `GraphQL operation not found in discovered catalog: ${names.join(" | ")}`,
      { suggestions },
    );
  }

  /** Look up a discovered REST endpoint by exact path or prefix match. */
  getRestEndpoint(pathPattern: string): DiscoveredRestEndpoint | null {
    const exact = this.restByPath.get(pathPattern);
    if (exact) return exact;
    for (const ep of this.raw.rest) {
      if (ep.path === pathPattern || ep.path.startsWith(`${pathPattern}?`)) {
        return ep;
      }
    }
    return null;
  }

  /** Substring search across discovered GraphQL operations and REST endpoints. */
  search(query: string): {
    readonly graphql: readonly DiscoveredGraphQLOperation[];
    readonly rest: readonly DiscoveredRestEndpoint[];
  } {
    const q = query.toLowerCase();
    return {
      graphql: this.raw.graphql.operations.filter((op) => op.name.toLowerCase().includes(q)),
      rest: this.raw.rest.filter((ep) => ep.path.toLowerCase().includes(q)),
    };
  }

  /** Summary counts for diagnostics and logging. */
  stats(): {
    readonly build: string | null;
    readonly graphqlCount: number;
    readonly restCount: number;
    readonly generatedAt: string;
  } {
    return {
      build: this.raw.build,
      graphqlCount: this.raw.graphql.operations.length,
      restCount: this.raw.rest.length,
      generatedAt: this.raw.generatedAt,
    };
  }

  private withEnrichedArgs(op: DiscoveredGraphQLOperation): DiscoveredGraphQLOperation {
    if (op.providedVariables && op.providedVariables.length > 0) return op;
    if (!this.bundlesDir) return op;

    let cached = this.enrichedCache.get(op.name);
    if (!cached) {
      const chunkPath = join(this.bundlesDir, op.chunk.replace(/^\/+/, ""));
      if (!existsSync(chunkPath)) return op;
      try {
        const src = readFileSync(chunkPath, "utf8");
        cached = extractOperationArgsFromSource(src, op.name);
        this.enrichedCache.set(op.name, cached);
      } catch {
        return op;
      }
    }

    return {
      ...op,
      variables: op.variables && op.variables.length > 0 ? op.variables : cached.variables,
      providedVariables: cached.providedVariables,
    };
  }
}
