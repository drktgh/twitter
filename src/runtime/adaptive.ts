import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { NetworkLogEntry, VirtualSession } from "@drktgh/virtual";
import { parseSync } from "oxc-parser";
import { TwitterError } from "../errors.ts";

/** Named resolution strategy inside an adaptable capability chain. */
export interface CapabilityStrategy<T> {
  readonly name: string;
  tryResolve(): Promise<T | null | undefined>;
}

/** Structured diagnostic emitted when a fallback strategy saves a capability lookup. */
export interface AdaptiveDiagnostic {
  readonly capability: string;
  readonly succeededStrategy: string;
  readonly failedStrategies: readonly { readonly name: string; readonly reason: string }[];
}

export type AdaptiveDiagnosticHandler = (diagnostic: AdaptiveDiagnostic) => void;

/** Result of running a tiered capability resolver chain. */
export interface CapabilityResolution<T> {
  readonly value: T;
  readonly strategy: string;
  readonly failedStrategies: readonly { readonly name: string; readonly reason: string }[];
  readonly degraded: boolean;
}

/**
 * Execute ordered discovery strategies until one returns a non-nullish value.
 * Records per-strategy failures and invokes `onDiagnostic` whenever a non-primary
 * fallback had to rescue the lookup (surfacing frontend drift early).
 */
export async function resolveWithStrategies<T>(
  capability: string,
  strategies: readonly CapabilityStrategy<T>[],
  options?: {
    readonly errorCode?: string;
    readonly onDiagnostic?: AdaptiveDiagnosticHandler;
  },
): Promise<CapabilityResolution<T>> {
  const failedStrategies: { readonly name: string; readonly reason: string }[] = [];

  for (let i = 0; i < strategies.length; i += 1) {
    const strategy = strategies[i];
    if (!strategy) continue;
    try {
      const value = await strategy.tryResolve();
      if (value !== null && value !== undefined) {
        const degraded = i > 0;
        if (degraded && options?.onDiagnostic) {
          options.onDiagnostic({
            capability,
            succeededStrategy: strategy.name,
            failedStrategies,
          });
        }
        return {
          value,
          strategy: strategy.name,
          failedStrategies,
          degraded,
        };
      }
      failedStrategies.push({ name: strategy.name, reason: "returned null" });
    } catch (err) {
      failedStrategies.push({
        name: strategy.name,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const summary = failedStrategies.map((f) => `${f.name}: ${f.reason}`).join("; ");
  throw new TwitterError(
    `Adaptive resolution failed for ${capability} (${summary})`,
    options?.errorCode ?? "ADAPTIVE_RESOLUTION_FAILED",
  );
}

/** Runtime state captured in-realm by {@link ADAPTIVE_BOOT_INIT_SCRIPT}. */
export interface AdaptiveBootState {
  readonly bearerToken: string | null;
  readonly txIdScriptUrls: readonly string[];
  readonly castleScriptUrls: readonly string[];
  readonly verificationMetaContent: string | null;
  readonly animSvgs: readonly { readonly id: string; readonly html: string }[];
}

/**
 * Lightweight init script injected via `session.evaluateOnNewDocument(...)` before page scripts run.
 * Captures pre-hydration DOM invariants (`twitter-site-verification`, `loading-x-anim-*` SVGs)
 * and observes outgoing `fetch`/`XMLHttpRequest` headers + call-stack script URLs without
 * mutating network payloads or relying on bundler filenames.
 */
export const ADAPTIVE_BOOT_INIT_SCRIPT = `(() => {
  if (typeof globalThis === "undefined" || globalThis.__xAdaptive) return;
  const state = {
    bearerToken: null,
    txIdScriptUrls: [],
    castleScriptUrls: [],
    verificationMetaContent: null,
    animSvgs: [],
  };
  const seenTx = new Set();
  const seenCastle = new Set();
  const seenSvg = new Set();

  const extractStackUrls = () => {
    try {
      const stack = String(new Error().stack || "");
      const out = [];
      const re = /https?:\\/\\/[^\\s)'"]+\\.js(?:\\?[^\\s)'"]*)?/g;
      let m;
      while ((m = re.exec(stack)) !== null) {
        if (m[0]) out.push(m[0]);
      }
      return out;
    } catch {
      return [];
    }
  };

  const recordUrls = (urls, seen, target) => {
    for (const url of urls) {
      if (!seen.has(url)) {
        seen.add(url);
        target.push(url);
      }
    }
  };

  const snapshotDom = () => {
    try {
      if (typeof document === "undefined") return;
      if (!state.verificationMetaContent) {
        const meta = document.querySelector('meta[name="twitter-site-verification"]');
        const content = meta && meta.getAttribute ? meta.getAttribute("content") : null;
        if (content) state.verificationMetaContent = content;
      }
      const svgs = document.querySelectorAll('svg[id^="loading-x-anim-"]');
      for (const svg of svgs) {
        const id = svg && svg.id ? String(svg.id) : "";
        if (id && !seenSvg.has(id) && svg.outerHTML) {
          seenSvg.add(id);
          state.animSvgs.push({ id, html: svg.outerHTML });
        }
      }
    } catch {}
  };

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("DOMContentLoaded", snapshotDom, { once: true });
  }
  if (typeof Element !== "undefined" && Element.prototype && Element.prototype.remove) {
    const origRemove = Element.prototype.remove;
    Element.prototype.remove = function () {
      try {
        if (this && this.id && String(this.id).startsWith("loading-x-anim-")) {
          snapshotDom();
        }
      } catch {}
      return origRemove.apply(this, arguments);
    };
  }

  const inspectHeader = (name, value) => {
    const k = String(name || "").toLowerCase();
    const v = String(value || "");
    if (k === "authorization" && /^Bearer\\s+[A-Za-z0-9%_=-]{40,}$/i.test(v)) {
      if (!state.bearerToken) state.bearerToken = v;
    }
    if (k === "x-client-transaction-id" && v.length > 0) {
      recordUrls(extractStackUrls(), seenTx, state.txIdScriptUrls);
    }
  };

  if (typeof globalThis.fetch === "function") {
    const origFetch = globalThis.fetch;
    globalThis.fetch = function (input, init) {
      try {
        const url = typeof input === "string" ? input : input && input.url ? String(input.url) : "";
        if (/jf\\.x\\.com/i.test(url)) {
          recordUrls(extractStackUrls(), seenCastle, state.castleScriptUrls);
        }
        const headers = init && init.headers;
        if (headers) {
          if (typeof headers.forEach === "function") {
            headers.forEach((v, k) => inspectHeader(k, v));
          } else if (Array.isArray(headers)) {
            for (const pair of headers) {
              if (Array.isArray(pair) && pair.length >= 2) inspectHeader(pair[0], pair[1]);
            }
          } else if (typeof headers === "object") {
            for (const [k, v] of Object.entries(headers)) inspectHeader(k, v);
          }
        }
        if (init && typeof init.body === "string" && init.body.includes("$castle_token")) {
          recordUrls(extractStackUrls(), seenCastle, state.castleScriptUrls);
        }
      } catch {}
      return origFetch.apply(this, arguments);
    };
  }

  if (typeof XMLHttpRequest !== "undefined" && XMLHttpRequest.prototype) {
    const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    if (typeof origSetHeader === "function") {
      XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
        try {
          inspectHeader(name, value);
        } catch {}
        return origSetHeader.apply(this, arguments);
      };
    }
  }

  globalThis.__xAdaptive = state;
})();`;

/** Install {@link ADAPTIVE_BOOT_INIT_SCRIPT} if the session supports `evaluateOnNewDocument`. */
export async function installAdaptiveBootHooks(session: VirtualSession): Promise<boolean> {
  const withHook = session as VirtualSession & {
    evaluateOnNewDocument?: (script: string) => Promise<unknown>;
  };
  if (typeof withHook.evaluateOnNewDocument !== "function") {
    return false;
  }
  await withHook.evaluateOnNewDocument(ADAPTIVE_BOOT_INIT_SCRIPT);
  return true;
}

/** Read the in-realm {@link AdaptiveBootState} snapshot if present. */
export async function readAdaptiveBootState(
  session: VirtualSession,
): Promise<AdaptiveBootState | null> {
  try {
    const raw = await session.eval<AdaptiveBootState | null>(
      "typeof globalThis.__xAdaptive === 'object' && globalThis.__xAdaptive ? globalThis.__xAdaptive : null",
    );
    if (!raw || typeof raw !== "object") return null;
    return raw;
  } catch {
    return null;
  }
}

interface AstNode {
  readonly type?: string;
  readonly value?: unknown;
  readonly source?: AstNode | null;
  readonly quasis?: readonly { readonly value?: { readonly cooked?: string; readonly raw?: string } }[];
  readonly expressions?: readonly unknown[];
  readonly [key: string]: unknown;
}

function readStaticString(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  const n = node as AstNode;
  if (n.type === "Literal" && typeof n.value === "string") {
    return n.value;
  }
  if (
    n.type === "TemplateLiteral" &&
    Array.isArray(n.expressions) &&
    n.expressions.length === 0 &&
    Array.isArray(n.quasis) &&
    n.quasis.length === 1
  ) {
    const q = n.quasis[0]?.value;
    return typeof q?.cooked === "string" ? q.cooked : typeof q?.raw === "string" ? q.raw : null;
  }
  return null;
}

function walkAst(root: unknown, visit: (node: AstNode) => void): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== "object") continue;
    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i -= 1) stack.push(current[i]);
      continue;
    }
    const node = current as AstNode;
    if (typeof node.type === "string") visit(node);
    for (const val of Object.values(node)) {
      if (val && typeof val === "object") stack.push(val);
    }
  }
}

/**
 * Extract all static module specifiers (`import ... from "..."`, `export ... from "..."`,
 * and dynamic `import("...")`) from JS source using `oxc-parser`.
 * Resilient to minifiers, `__vitePreload` wrappers, and async/await rewrites.
 */

/** In-memory grep hit returned by {@link NetworkLogSnapshot.grep}. */
export interface SnapshotGrepHit {
  readonly url: string;
  readonly match: string;
  readonly captures: readonly string[];
  readonly entry: NetworkLogEntry;
}

/**
 * Single-fetch in-memory snapshot of `session.network.log()`.
 * Eliminates repeated multi-MB IPC log transfers across `tx-id`, `castle`, and `session` boot.
 */
export interface NetworkLogSnapshot {
  readonly entries: readonly NetworkLogEntry[];
  readonly byUrl: ReadonlyMap<string, string>;
  readonly maxSeq: number;
  grep(pattern: RegExp | string): Promise<readonly SnapshotGrepHit[]>;
  findScript(pattern: RegExp | string): Promise<NetworkLogEntry | null>;
}

function toRegExp(pattern: RegExp | string): RegExp {
  return typeof pattern === "string" ? new RegExp(pattern) : pattern;
}

function buildNetworkSnapshot(
  session: VirtualSession,
  entries: readonly NetworkLogEntry[],
): NetworkLogSnapshot {
  const byUrl = new Map<string, string>();
  let maxSeq = 0;
  for (const e of entries) {
    if (typeof e.seq === "number" && e.seq > maxSeq) {
      maxSeq = e.seq;
    }
    if (e.url && typeof e.response_body === "string") {
      byUrl.set(e.url, e.response_body);
    }
  }

  return {
    entries,
    byUrl,
    maxSeq,
    async grep(pattern: RegExp | string): Promise<readonly SnapshotGrepHit[]> {
      if (entries.length === 0 && typeof session.network?.grep === "function") {
        return session.network.grep(pattern);
      }
      const re = toRegExp(pattern);
      const hits: SnapshotGrepHit[] = [];
      for (const entry of entries) {
        const body = entry.response_body;
        if (!body) continue;
        if (re.global) {
          re.lastIndex = 0;
          let m: RegExpExecArray | null;
          while ((m = re.exec(body)) !== null) {
            hits.push({
              url: entry.url,
              match: m[0] ?? "",
              captures: m.slice(1).map((c) => c ?? ""),
              entry,
            });
            if (m[0] === "") re.lastIndex += 1;
          }
        } else {
          const m = re.exec(body);
          if (m) {
            hits.push({
              url: entry.url,
              match: m[0] ?? "",
              captures: m.slice(1).map((c) => c ?? ""),
              entry,
            });
          }
        }
      }
      return hits;
    },
    async findScript(pattern: RegExp | string): Promise<NetworkLogEntry | null> {
      if (entries.length === 0 && typeof session.network?.findScript === "function") {
        return session.network.findScript(pattern);
      }
      const re = toRegExp(pattern);
      for (const entry of entries) {
        const body = entry.response_body;
        if (!body) continue;
        if (re.global) re.lastIndex = 0;
        if (re.test(body)) return entry;
      }
      return null;
    },
  };
}

/**
 * Capture `session.network.log()` once into local memory so downstream discovery
 * strategies run zero extra bridge RPCs. Falls back to `session.network.grep/findScript`
 * only if `log()` is empty (preserving compatibility with minimal mock sessions).
 */
export async function captureNetworkSnapshot(
  session: VirtualSession,
): Promise<NetworkLogSnapshot> {
  const entries = await session.network.log().catch(() => [] as NetworkLogEntry[]);
  return buildNetworkSnapshot(session, entries);
}

/**
 * Incrementally refresh an existing {@link NetworkLogSnapshot} using `sinceSeq`
 * so multi-MB earlier response bodies are never re-serialized over stdio IPC.
 */
export async function refreshNetworkSnapshot(
  session: VirtualSession,
  previous: NetworkLogSnapshot | null | undefined,
): Promise<NetworkLogSnapshot> {
  if (!previous) {
    return captureNetworkSnapshot(session);
  }
  const filter = previous.maxSeq > 0 ? { sinceSeq: previous.maxSeq } : undefined;
  const logFn = session.network.log as (
    filter?: { readonly sinceSeq?: number; readonly urlPattern?: string; readonly includeBodies?: boolean; readonly limit?: number },
  ) => Promise<NetworkLogEntry[]>;
  const delta = await logFn.call(session.network, filter).catch(() => [] as NetworkLogEntry[]);
  if (delta.length === 0) {
    return previous;
  }
  if (previous.maxSeq > 0) {
    const fresh = delta.filter(
      (entry) => typeof entry.seq !== "number" || entry.seq > previous.maxSeq,
    );
    if (fresh.length === 0) {
      return previous;
    }
    return buildNetworkSnapshot(session, [...previous.entries, ...fresh]);
  }
  return buildNetworkSnapshot(session, delta);
}

export function extractModuleSpecifiersFromAst(
  source: string,
  preparsedAst?: unknown,
): {
  readonly staticImports: readonly string[];
  readonly dynamicImports: readonly string[];
} {
  const staticImports = new Set<string>();
  const dynamicImports = new Set<string>();

  if (!preparsedAst && !source.includes("import") && !source.includes("export")) {
    return { staticImports: [], dynamicImports: [] };
  }

  try {
    const program = preparsedAst ?? parseSync("chunk.js", source, { sourceType: "module" }).program;
    walkAst(program, (node) => {
      if (
        node.type === "ImportDeclaration" ||
        node.type === "ExportAllDeclaration" ||
        node.type === "ExportNamedDeclaration"
      ) {
        const spec = readStaticString(node.source);
        if (spec) staticImports.add(spec);
      } else if (node.type === "ImportExpression") {
        const spec = readStaticString(node.source);
        if (spec) dynamicImports.add(spec);
      }
    });
  } catch {
    // Caller falls back to regex if syntax is non-standard or truncated.
  }

  return {
    staticImports: [...staticImports],
    dynamicImports: [...dynamicImports],
  };
}

/**
 * Rewrite an ES module's default export (`export default <expr>` or `export { <id> as default }`)
 * into a global assignment (`window.<globalName> = ...`) using `oxc-parser` AST spans.
 * Falls back cleanly to `null` if no default export is present.
 */
export function rewriteDefaultExportToGlobal(
  source: string,
  globalName: string,
): string | null {
  try {
    const parsed = parseSync("esm.js", source, { sourceType: "module" });
    const body = parsed.program.body as unknown as readonly (AstNode & {
      readonly start?: number;
      readonly end?: number;
      readonly declaration?: AstNode & { readonly start?: number; readonly end?: number };
      readonly specifiers?: readonly {
        readonly type?: string;
        readonly local?: { readonly name?: string };
        readonly exported?: { readonly name?: string; readonly value?: string };
      }[];
    })[];

    for (let i = body.length - 1; i >= 0; i -= 1) {
      const stmt = body[i];
      if (!stmt || typeof stmt.start !== "number" || typeof stmt.end !== "number") continue;

      if (stmt.type === "ExportDefaultDeclaration" && stmt.declaration) {
        const declStart = stmt.declaration.start;
        if (typeof declStart === "number") {
          const expr = source.slice(declStart, stmt.end).replace(/;\s*$/, "");
          return `${source.slice(0, stmt.start)}window.${globalName}=(${expr});${source.slice(stmt.end)}`;
        }
      }

      if (stmt.type === "ExportNamedDeclaration" && Array.isArray(stmt.specifiers)) {
        const defSpec = stmt.specifiers.find(
          (s) => s.exported?.name === "default" || s.exported?.value === "default",
        );
        const localName = defSpec?.local?.name;
        if (localName) {
          return `${source.slice(0, stmt.start)}window.${globalName}=${localName};${source.slice(stmt.end)}`;
        }
      }
    }
  } catch {
    // Fallback handled below
  }

  const exportAt = source.lastIndexOf("export default ");
  if (exportAt !== -1) {
    return `${source.slice(0, exportAt)}window.${globalName}=${source
      .slice(exportAt + "export default ".length)
      .replace(/;\s*$/, "")};`;
  }
  return null;
}

/** Build-hash-keyed warm-boot cache persisted in `cacheDir/runtime-discovery.json`. */
export interface RuntimeDiscoveryCacheEntry {
  readonly entryUrl: string;
  readonly txModuleUrl?: string;
  readonly bearerToken?: string;
  readonly guestActivatePath?: string;
  readonly castleSdkUrl?: string;
  readonly castlePublicKey?: string;
  readonly jfVersion?: string;
  readonly updatedAt: string;
}

/** Extract the live `entry-client*.js` URL from a {@link NetworkLogSnapshot} with zero extra RPCs. */
export function detectEntryUrlFromSnapshot(snapshot: NetworkLogSnapshot): string | null {
  for (const entry of snapshot.entries) {
    if (/entry-client[^\s]*\.js(?:[?#]|$)/i.test(entry.url)) {
      return entry.url;
    }
  }
  return null;
}

/** Detect the live `entry-client*.js` URL via metadata-only `network.log({ includeBodies: false })`. */
export async function detectEntryUrlLightweight(session: VirtualSession): Promise<string | null> {
  const logFn = session.network.log as (
    filter?: { readonly includeBodies?: boolean },
  ) => Promise<NetworkLogEntry[]>;
  const entries = await logFn.call(session.network, { includeBodies: false }).catch(() => [] as NetworkLogEntry[]);
  for (const entry of entries) {
    if (/entry-client[^\s]*\.js(?:[?#]|$)/i.test(entry.url)) {
      return entry.url;
    }
  }
  return null;
}

/**
 * Load cached runtime discovery URLs for `entryUrl`.
 * Returns `null` automatically whenever X deploys a new `entry-client` hash.
 */
export function loadRuntimeDiscoveryCache(
  cacheDir: string,
  entryUrl: string,
): RuntimeDiscoveryCacheEntry | null {
  const filePath = join(resolve(cacheDir), "runtime-discovery.json");
  if (!existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<RuntimeDiscoveryCacheEntry>;
    if (!parsed || parsed.entryUrl !== entryUrl) return null;
    return {
      entryUrl: parsed.entryUrl,
      ...(typeof parsed.txModuleUrl === "string" ? { txModuleUrl: parsed.txModuleUrl } : {}),
      ...(typeof parsed.bearerToken === "string" ? { bearerToken: parsed.bearerToken } : {}),
      ...(typeof parsed.guestActivatePath === "string"
        ? { guestActivatePath: parsed.guestActivatePath }
        : {}),
      ...(typeof parsed.castleSdkUrl === "string" ? { castleSdkUrl: parsed.castleSdkUrl } : {}),
      ...(typeof parsed.castlePublicKey === "string"
        ? { castlePublicKey: parsed.castlePublicKey }
        : {}),
      ...(typeof parsed.jfVersion === "string" ? { jfVersion: parsed.jfVersion } : {}),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Persist or merge discovered runtime URLs keyed by the current `entryUrl` build hash. */
export function saveRuntimeDiscoveryCache(
  cacheDir: string,
  patch: Omit<RuntimeDiscoveryCacheEntry, "updatedAt">,
): void {
  const filePath = join(resolve(cacheDir), "runtime-discovery.json");
  const prev = loadRuntimeDiscoveryCache(cacheDir, patch.entryUrl);
  const next: RuntimeDiscoveryCacheEntry = {
    ...(prev ?? {}),
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(next, null, 2));
  } catch {
    // Non-fatal cache write failure
  }
}
