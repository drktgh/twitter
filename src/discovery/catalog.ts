import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, join, posix, resolve } from "node:path";
import type { VirtualSession } from "@drktgh/virtual";
import { parseSync } from "oxc-parser";
import { extractModuleSpecifiersFromAst } from "../runtime/adaptive.ts";
import { TwitterCatalogError } from "../errors.ts";
import type { ProviderBinding } from "./providers.ts";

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

export interface RequiredArgumentDef {
  readonly name: string;
  readonly defaultValue: unknown;
  readonly isConditionBoolean: boolean;
}

export interface DiscoveredGraphQLOperation {
  readonly name: string;
  readonly id: string;
  readonly kind: "query" | "mutation" | "subscription";
  readonly url: string;
  readonly chunk: string;
  readonly text?: string | null;
  readonly metadata: OperationMetadata;
  readonly request: RequestTemplate;
  readonly variables?: readonly string[];
  readonly providedVariables?: readonly string[];
  readonly requiredArguments?: readonly RequiredArgumentDef[];
  readonly response?: unknown;
}

export interface DiscoveredRestEndpoint {
  readonly path: string;
  readonly url: string;
  readonly templated: boolean;
  readonly chunk: string;
  readonly request: RequestTemplate;
  readonly requests?: readonly RequestTemplate[];
  readonly response?: unknown;
}

export interface XApiCatalog {
  readonly generatedAt: string;
  readonly origin: string;
  readonly build: string | null;
  readonly entry: string | null;
  readonly entries?: readonly string[];
  readonly startupChunk?: string | null;
  readonly providers?: Readonly<Record<string, ProviderBinding>>;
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
  readonly fetchChunk?: (url: string) => Promise<string | null>;
  /** Optional live `@drktgh/virtual` session for browser-backed entry discovery. */
  readonly session?: VirtualSession;
}

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && "type" in value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function unwrapParens(node: unknown): AstNode | null {
  let cur: unknown = node;
  while (isAstNode(cur) && cur.type === "ParenthesizedExpression") {
    cur = cur.expression;
  }
  return isAstNode(cur) ? cur : null;
}

function propKeyName(prop: AstNode): string | null {
  const key = prop.key;
  if (!isAstNode(key)) return null;
  if (key.type === "Identifier" && typeof key.name === "string") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  if (key.type === "TemplateLiteral") return staticString(key);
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
    if (isAstNode(quasi) && isRecord(quasi.value)) {
      const cooked = quasi.value.cooked ?? quasi.value.raw;
      if (typeof cooked === "string") return cooked;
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

function staticPrimitive(node: unknown): { readonly ok: true; readonly value: unknown } | null {
  if (!isAstNode(node)) return null;
  if (node.type === "NullLiteral") return { ok: true, value: null };
  if (node.type === "Literal") {
    const v = node.value;
    if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      return { ok: true, value: v };
    }
    return null;
  }
  const str = staticString(node);
  if (str !== null) return { ok: true, value: str };
  if (node.type === "UnaryExpression") {
    const inner = staticPrimitive(node.argument);
    if (!inner) return null;
    if (node.operator === "!") return { ok: true, value: !inner.value };
    if (node.operator === "-" && typeof inner.value === "number") {
      return { ok: true, value: -inner.value };
    }
    if (node.operator === "+") {
      const n = Number(inner.value);
      return Number.isFinite(n) ? { ok: true, value: n } : null;
    }
  }
  if (node.type === "ArrayExpression" && Array.isArray(node.elements)) {
    const out: unknown[] = [];
    for (const el of node.elements) {
      const parsed = staticPrimitive(el);
      if (!parsed) return null;
      out.push(parsed.value);
    }
    return { ok: true, value: out };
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

function astContainsString(node: unknown, needle: string): boolean {
  let found = false;
  walkAst(node, (n) => {
    if (found) return;
    const s = staticString(n);
    if (s && s.includes(needle)) {
      found = true;
    }
  });
  return found;
}

function astContainsMemberProp(node: unknown, propName: string): boolean {
  let found = false;
  walkAst(node, (n) => {
    if (found) return;
    if (
      n.type === "MemberExpression" &&
      n.computed !== true &&
      isAstNode(n.property) &&
      n.property.type === "Identifier" &&
      n.property.name === propName
    ) {
      found = true;
    }
  });
  return found;
}

function resolveRelativeChunk(fromChunk: string, specifier: string): string {
  const cleanFrom = fromChunk.replace(/^\/+/, "");
  const dir = posix.dirname(cleanFrom);
  const joined = dir === "." ? specifier : posix.join(dir, specifier);
  return posix.normalize(joined).replace(/^\/+/, "");
}

function collectObjectProp(obj: AstNode, propName: string): AstNode | null {
  if (obj.type !== "ObjectExpression" || !Array.isArray(obj.properties)) return null;
  for (const prop of obj.properties) {
    if (!isAstNode(prop) || prop.type !== "Property") continue;
    if (propKeyName(prop) === propName && isAstNode(prop.value)) {
      return prop.value;
    }
  }
  return null;
}

function collectLocalArgsFromNode(
  node: unknown,
  scopeVars: ReadonlyMap<string, AstNode>,
  variables: Set<string>,
  provided: Set<string>,
  argDefaults?: Map<string, unknown>,
  visited = new Set<string>(),
): void {
  if (!isAstNode(node)) return;
  if (node.type === "Identifier" && typeof node.name === "string") {
    if (visited.has(node.name)) return;
    visited.add(node.name);
    const bound = scopeVars.get(node.name);
    if (bound) {
      collectLocalArgsFromNode(bound, scopeVars, variables, provided, argDefaults, visited);
    }
    return;
  }
  if (node.type === "ArrayExpression" && Array.isArray(node.elements)) {
    for (const el of node.elements) {
      collectLocalArgsFromNode(el, scopeVars, variables, provided, argDefaults, visited);
    }
    return;
  }
  if (node.type === "ObjectExpression" && Array.isArray(node.properties)) {
    let kind: string | null = null;
    let name: string | null = null;
    let hasDefault = false;
    let defaultValue: unknown = null;
    for (const prop of node.properties) {
      if (!isAstNode(prop) || prop.type !== "Property") continue;
      const k = propKeyName(prop);
      if (k === "kind") kind = staticString(prop.value);
      else if (k === "name") name = staticString(prop.value);
      else if (k === "defaultValue") {
        const parsed = staticPrimitive(prop.value);
        if (parsed) {
          hasDefault = true;
          defaultValue = parsed.value;
        }
      }
    }
    if (kind === "LocalArgument" && name) {
      if (name.startsWith("__relay_internal__pv__")) {
        provided.add(name);
      } else {
        variables.add(name);
        if (argDefaults && !argDefaults.has(name)) {
          argDefaults.set(name, hasDefault ? defaultValue : null);
        }
      }
    }
  }
}

function collectConditionVariables(
  node: unknown,
  scopeVars: ReadonlyMap<string, AstNode>,
  out: Set<string>,
  seen: Set<AstNode> = new Set(),
): void {
  if (!isAstNode(node) || seen.has(node)) return;
  seen.add(node);

  if (node.type === "Identifier" && typeof node.name === "string") {
    const resolved = scopeVars.get(node.name);
    if (resolved) collectConditionVariables(resolved, scopeVars, out, seen);
    return;
  }

  if (node.type === "ObjectExpression" && Array.isArray(node.properties)) {
    let kind: string | null = null;
    let condName: string | null = null;
    for (const prop of node.properties) {
      if (!isAstNode(prop) || prop.type !== "Property") continue;
      const k = propKeyName(prop);
      if (k === "kind") kind = staticString(prop.value);
      else if (k === "condition") condName = staticString(prop.value);
    }
    if (kind === "Condition" && condName && !condName.startsWith("__relay_internal__pv__")) {
      out.add(condName);
    }
  }

  for (const val of Object.values(node)) {
    if (Array.isArray(val)) {
      for (const item of val) collectConditionVariables(item, scopeVars, out, seen);
    } else if (isAstNode(val)) {
      collectConditionVariables(val, scopeVars, out, seen);
    }
  }
}

function collectScopeBindings(fnNode: AstNode): Map<string, AstNode> {
  const vars = new Map<string, AstNode>();
  const body = fnNode.body;
  if (!isAstNode(body) || !Array.isArray(body.body)) return vars;
  for (const stmt of body.body) {
    if (!isAstNode(stmt) || stmt.type !== "VariableDeclaration" || !Array.isArray(stmt.declarations)) {
      continue;
    }
    for (const decl of stmt.declarations) {
      if (
        isAstNode(decl) &&
        decl.type === "VariableDeclarator" &&
        isAstNode(decl.id) &&
        decl.id.type === "Identifier" &&
        typeof decl.id.name === "string" &&
        isAstNode(decl.init)
      ) {
        vars.set(decl.id.name, decl.init);
      }
    }
  }
  return vars;
}

function extractArgsFromRequestObject(
  requestObj: AstNode,
  scopeVars: ReadonlyMap<string, AstNode>,
): {
  readonly variables: readonly string[];
  readonly providedVariables: readonly string[];
  readonly requiredArguments: readonly RequiredArgumentDef[];
} {
  const variables = new Set<string>();
  const provided = new Set<string>();
  const argDefaults = new Map<string, unknown>();
  const conditionVars = new Set<string>();

  const paramsNode = collectObjectProp(requestObj, "params");
  if (paramsNode) {
    const pvNode = collectObjectProp(paramsNode, "providedVariables");
    if (pvNode && pvNode.type === "ObjectExpression" && Array.isArray(pvNode.properties)) {
      for (const prop of pvNode.properties) {
        if (!isAstNode(prop) || prop.type !== "Property") continue;
        const key = propKeyName(prop);
        if (key) provided.add(key);
      }
    }
  }

  for (const branchName of ["operation", "fragment"] as const) {
    const branch = collectObjectProp(requestObj, branchName);
    if (!branch) continue;
    const argDefs = collectObjectProp(branch, "argumentDefinitions");
    if (argDefs) {
      collectLocalArgsFromNode(argDefs, scopeVars, variables, provided, argDefaults);
    }
    const selections = collectObjectProp(branch, "selections");
    if (selections) {
      collectConditionVariables(selections, scopeVars, conditionVars);
    }
  }

  const requiredArguments: RequiredArgumentDef[] = [];
  for (const name of [...variables].sort()) {
    const defaultValue = argDefaults.has(name) ? argDefaults.get(name) : null;
    requiredArguments.push({
      name,
      defaultValue,
      isConditionBoolean: conditionVars.has(name),
    });
  }

  return {
    variables: [...variables].sort(),
    providedVariables: [...provided].sort(),
    requiredArguments,
  };
}

function extractStaticHeadersObject(node: unknown, out: Record<string, string>): void {
  if (!isAstNode(node) || node.type !== "ObjectExpression" || !Array.isArray(node.properties)) {
    return;
  }
  for (const prop of node.properties) {
    if (!isAstNode(prop) || prop.type !== "Property") continue;
    if (prop.computed === true) continue;
    const key = propKeyName(prop);
    const val = staticString(prop.value);
    if (key && val !== null) {
      out[key] = val;
    }
  }
}

function extractMetadataHeaders(metaNode: AstNode, out: Record<string, string>): void {
  if (metaNode.type !== "ObjectExpression" || !Array.isArray(metaNode.properties)) return;
  for (const mProp of metaNode.properties) {
    if (!isAstNode(mProp)) continue;
    if (mProp.type === "Property" && propKeyName(mProp) === "headers") {
      extractStaticHeadersObject(mProp.value, out);
    } else if (mProp.type === "SpreadElement" && isAstNode(mProp.argument)) {
      const arg = mProp.argument;
      if (arg.type === "LogicalExpression" && arg.operator === "&&" && isAstNode(arg.right)) {
        const nestedHeaders = collectObjectProp(arg.right, "headers");
        if (nestedHeaders) extractStaticHeadersObject(nestedHeaders, out);
      } else if (arg.type === "ConditionalExpression") {
        if (isAstNode(arg.consequent)) {
          const nested = collectObjectProp(arg.consequent, "headers");
          if (nested) extractStaticHeadersObject(nested, out);
        }
        if (isAstNode(arg.alternate)) {
          const nested = collectObjectProp(arg.alternate, "headers");
          if (nested) extractStaticHeadersObject(nested, out);
        }
      }
    }
  }
}

function walkAstWithEnclosing(
  node: unknown,
  enclosingRequest: AstNode | null,
  scopeVars: ReadonlyMap<string, AstNode>,
  visit: (n: AstNode, enclosingRequest: AstNode | null, scopeVars: ReadonlyMap<string, AstNode>) => void,
): void {
  if (!isAstNode(node)) return;

  let nextScope = scopeVars;
  if (node.type === "FunctionExpression" || node.type === "FunctionDeclaration") {
    const local = collectScopeBindings(node);
    if (local.size > 0) {
      const merged = new Map(scopeVars);
      for (const [k, v] of local) merged.set(k, v);
      nextScope = merged;
    }
  }

  let nextReq = enclosingRequest;
  if (node.type === "ObjectExpression" && collectObjectProp(node, "params")) {
    const kindStr = staticString(collectObjectProp(node, "kind"));
    if (
      kindStr === "Request" ||
      collectObjectProp(node, "operation") !== null ||
      collectObjectProp(node, "fragment") !== null
    ) {
      nextReq = node;
    }
  }

  visit(node, nextReq, nextScope);
  for (const val of Object.values(node)) {
    if (Array.isArray(val)) {
      for (const item of val) walkAstWithEnclosing(item, nextReq, nextScope, visit);
    } else if (isAstNode(val)) {
      walkAstWithEnclosing(val, nextReq, nextScope, visit);
    }
  }
}

const STARTUP_CHUNK_FILENAME_PATTERN = /(?:^|\/)startup(?:-[A-Za-z0-9_-]+)?\.js$/i;

/** Derive the canonical asset base URL directly from a discovered `entry-client` URL. */
export function deriveAssetBase(entryUrl: string, fallback = X_ASSET_BASE): string {
  try {
    const dirUrl = new URL(".", entryUrl).href;
    return dirUrl.endsWith("/assets/") ? dirUrl.slice(0, -"assets/".length) : dirUrl;
  } catch {
    return fallback;
  }
}

/** Detect whether a JS chunk contains X's startup feature-switch/error-code definitions. */
export function isStartupBundleSource(source: string): boolean {
  if (
    source.includes("responsive_web_castle_public_key") &&
    source.includes("featureSwitch")
  ) {
    return true;
  }
  return (
    source.includes("client_feature_switch") ||
    (source.includes("BAD_AUTHENTICATION_DATA") && source.includes("RATE_LIMIT_EXCEEDED"))
  );
}

/** Extract the live `entry-client-*.js` URL from an X HTML page (host- and path-agnostic). */
export function discoverEntryUrl(html: string, assetBase = X_ASSET_BASE): string | null {
  // Tier 1: <script src="..."> or <link rel="modulepreload" href="..."> on any CDN/versioned path
  const tagMatch =
    /<(?:script|link)[^>]+(?:src|href)=["']([^"']*entry-client[^"'\s]*\.js(?:\?[^"'\s]*)?)["']/i.exec(
      html,
    );
  if (tagMatch?.[1]) {
    const raw = tagMatch[1].replace(/^\.\//, "");
    return /^https?:\/\//i.test(raw) ? raw : new URL(raw, assetBase).href;
  }
  // Tier 2: Any absolute https://.../.../entry-client*.js URL
  const anyAbsMatch = /https?:\/\/[^"'\\\s]+\/entry-client[^"'\\\s]*\.js/.exec(html);
  if (anyAbsMatch) return anyAbsMatch[0];
  // Tier 3: Relative or bare entry-client*.js reference
  const relMatch =
    /["'(]((?:\.\/)?(?:assets\/)?entry-client[^"'\\\s]+\.js)["')]/.exec(html);
  if (relMatch?.[1]) {
    const cleaned = relMatch[1].replace(/^\.\//, "");
    return new URL(cleaned, assetBase).href;
  }
  const bareMatch = /entry-client[^"'\\\s]+\.js/.exec(html);
  if (bareMatch?.[0]) {
    return new URL(bareMatch[0], assetBase).href;
  }
  return null;
}

/**
 * Discover X's live `entry-client` URL from an active `@drktgh/virtual` session
 * (live DOM module scripts/preloads first, then captured network log).
 */
export async function discoverEntryFromSession(session: VirtualSession): Promise<string | null> {
  try {
    const fromDom = await session.eval<string | null>(`(() => {
      const nodes = document.querySelectorAll('script[src], link[rel="modulepreload"][href]');
      for (const el of nodes) {
        const ref = el.getAttribute("src") || el.getAttribute("href") || "";
        if (/entry-client[^\s]*\.js/i.test(ref)) {
          try { return new URL(ref, location.href).href; } catch { return ref; }
        }
      }
      return null;
    })()`);
    if (fromDom) return fromDom;
  } catch {
    // Fall through to network log inspection
  }
  try {
    const entries = await session.network.log();
    for (const entry of entries) {
      if (/entry-client[^\s]*\.js/i.test(entry.url)) return entry.url;
    }
  } catch {
    // Ignore
  }
  return null;
}

function normalizeChunkRef(spec: string, dir: string): string | null {
  const cleanSpec = spec.split(/[?#]/, 1)[0] ?? "";
  if (!cleanSpec.endsWith(".js")) return null;
  if (/^https?:\/\//i.test(cleanSpec)) {
    const xwebMatch = /\/x-web\/[^/]+\/(.+\.js)$/.exec(cleanSpec);
    return xwebMatch?.[1] ? xwebMatch[1].replace(/^\/+/, "") : null;
  }
  if (cleanSpec.startsWith("./") || cleanSpec.startsWith("../")) {
    const baseDir = dir && dir !== "." ? dir : "";
    const normalized = baseDir
      ? posix.normalize(posix.join(baseDir, cleanSpec))
      : posix.normalize(cleanSpec);
    const stripped = normalized.replace(/^\.\//, "").replace(/^\/+/, "");
    if (!stripped || stripped.startsWith("..")) return null;
    return stripped;
  }
  if (cleanSpec.startsWith("assets/")) {
    return cleanSpec;
  }
  return null;
}

/**
 * Extract reachable JS chunk references using `oxc-parser` AST traversal (static imports,
 * re-exports, and dynamic `import()`) plus manifest/URL fallbacks. Supports both root-level
 * and `assets/`-prefixed chunk layouts.
 */
export function extractChunkRefs(
  source: string,
  file = "",
  preparsedAst?: unknown,
): string[] {
  const found = new Set<string>();
  const rawDir = file ? posix.dirname(file.replace(/^\/+/, "")) : "";
  const dir = rawDir === "." ? "" : rawDir;

  const { staticImports, dynamicImports } = extractModuleSpecifiersFromAst(source, preparsedAst);
  for (const spec of [...staticImports, ...dynamicImports]) {
    const norm = normalizeChunkRef(spec, dir);
    if (norm) found.add(norm);
  }

  for (const m of source.matchAll(/["'`](assets\/[A-Za-z0-9._/-]+\.js)["'`]/g)) {
    if (m[1]) found.add(m[1]);
  }
  for (const m of source.matchAll(
    /https?:\/\/[^"'`\s/]+\/x-web\/[^"'`\s/]+\/([A-Za-z0-9._/-]+\.js)/g,
  )) {
    if (m[1]) found.add(m[1]);
  }
  for (const m of source.matchAll(
    /(?:import|from)\s*(?:\(\s*)?["'`](\.\.?\/[A-Za-z0-9._/-]+\.js)["'`]/g,
  )) {
    const rel = m[1];
    if (!rel) continue;
    const norm = normalizeChunkRef(rel, dir);
    if (norm) found.add(norm);
  }
  return [...found].sort();
}

/**
 * Extract argument names, `__relay_internal__pv__*` provider keys, and required
 * `Condition` boolean metadata strictly for a named Relay operation using AST-scoped
 * Request traversal (preventing adjacent-operation bleed).
 */
export function extractOperationArgsFromSource(
  source: string,
  operationName: string,
  preparsedAst?: unknown,
): {
  readonly variables: readonly string[];
  readonly providedVariables: readonly string[];
  readonly requiredArguments: readonly RequiredArgumentDef[];
} {
  const variables = new Set<string>();
  const provided = new Set<string>();
  const reqMap = new Map<string, RequiredArgumentDef>();

  let ast: unknown = preparsedAst;
  if (!ast) {
    try {
      ast = parseSync("operation-chunk.js", source, { sourceType: "module" }).program;
    } catch {
      return { variables: [], providedVariables: [], requiredArguments: [] };
    }
  }

  let matched = false;
  walkAstWithEnclosing(ast, null, new Map(), (node, _enclosing, scopeVars) => {
    if (node.type !== "ObjectExpression") return;
    if (staticString(collectObjectProp(node, "kind")) !== "Request") return;
    const paramsNode = collectObjectProp(node, "params");
    const paramsName = paramsNode ? staticString(collectObjectProp(paramsNode, "name")) : null;
    const opNode = collectObjectProp(node, "operation");
    const opName = opNode ? staticString(collectObjectProp(opNode, "name")) : null;
    const fragNode = collectObjectProp(node, "fragment");
    const fragName = fragNode ? staticString(collectObjectProp(fragNode, "name")) : null;

    if (paramsName === operationName || opName === operationName || fragName === operationName) {
      matched = true;
      const extracted = extractArgsFromRequestObject(node, scopeVars);
      for (const v of extracted.variables) variables.add(v);
      for (const p of extracted.providedVariables) provided.add(p);
      for (const req of extracted.requiredArguments) {
        const prev = reqMap.get(req.name);
        if (!prev) {
          reqMap.set(req.name, req);
        } else {
          reqMap.set(req.name, {
            name: req.name,
            defaultValue: prev.defaultValue ?? req.defaultValue,
            isConditionBoolean: prev.isConditionBoolean || req.isConditionBoolean,
          });
        }
      }
    }
  });

  if (!matched) {
    // Fallback for standalone params objects without an enclosing Request wrapper.
    walkAst(ast, (node) => {
      if (node.type !== "ObjectExpression") return;
      const name = staticString(collectObjectProp(node, "name"));
      if (name !== operationName) return;
      const pvNode = collectObjectProp(node, "providedVariables");
      if (pvNode && pvNode.type === "ObjectExpression" && Array.isArray(pvNode.properties)) {
        for (const prop of pvNode.properties) {
          if (!isAstNode(prop) || prop.type !== "Property") continue;
          const key = propKeyName(prop);
          if (key) provided.add(key);
        }
      }
    });
  }

  return {
    variables: [...variables].sort(),
    providedVariables: [...provided].sort(),
    requiredArguments: [...reqMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function parseMetaObjectInto(
  metaNode: AstNode,
  target: {
    forcePost: boolean;
    keepalive: boolean;
    asLoggedInAccount: boolean;
    getSendVariables: boolean;
    headers: Record<string, string>;
  },
): void {
  if (staticBoolean(collectObjectProp(metaNode, "forcePost")) === true) target.forcePost = true;
  if (staticBoolean(collectObjectProp(metaNode, "keepalive")) === true) target.keepalive = true;
  if (staticBoolean(collectObjectProp(metaNode, "asLoggedInAccount")) === true) {
    target.asLoggedInAccount = true;
  }
  if (collectObjectProp(metaNode, "getSendVariables") !== null) target.getSendVariables = true;
  extractMetadataHeaders(metaNode, target.headers);
}

/**
 * Extract call-site `networkCacheConfig.metadata` / `cacheConfig.metadata` entries
 * (`forcePost`, `keepalive`, `asLoggedInAccount`, `getSendVariables`, static `headers`)
 * keyed by nearby referenced Relay operation name.
 */
export function extractCallSiteMetadata(
  source: string,
  preparsedAst?: unknown,
): Record<string, OperationMetadata> {
  if (!source.includes("networkCacheConfig") && !source.includes("cacheConfig")) {
    return {};
  }
  let ast: unknown = preparsedAst;
  if (!ast) {
    try {
      ast = parseSync("callsite.js", source, { sourceType: "module" }).program;
    } catch {
      return {};
    }
  }

  const out: Record<
    string,
    {
      forcePost: boolean;
      keepalive: boolean;
      asLoggedInAccount: boolean;
      getSendVariables: boolean;
      headers: Record<string, string>;
    }
  > = {};

  walkAst(ast, (node) => {
    if (
      node.type !== "CallExpression" ||
      !Array.isArray(node.arguments) ||
      node.arguments.length < 2
    ) {
      return;
    }
    const opNames: string[] = [];
    let metaNode: AstNode | null = null;
    for (const arg of node.arguments) {
      if (!isAstNode(arg)) continue;
      if (arg.type === "ObjectExpression") {
        const netCfg =
          collectObjectProp(arg, "networkCacheConfig") ?? collectObjectProp(arg, "cacheConfig");
        if (netCfg) {
          const m = collectObjectProp(netCfg, "metadata");
          if (m && m.type === "ObjectExpression") metaNode = m;
        }
        const directMeta = collectObjectProp(arg, "metadata");
        if (!metaNode && directMeta && directMeta.type === "ObjectExpression") {
          metaNode = directMeta;
        }
      }
      walkAst(arg, (inner) => {
        const s = staticString(inner);
        if (s && /^[A-Za-z][A-Za-z0-9_]+(?:Query|Mutation)$/.test(s)) {
          opNames.push(s);
        } else if (inner.type === "Identifier" && typeof inner.name === "string") {
          const m = /([A-Za-z][A-Za-z0-9_]+(?:Query|Mutation))/.exec(inner.name);
          if (m?.[1]) opNames.push(m[1]);
        }
      });
    }
    if (!metaNode || opNames.length === 0) return;

    for (const opName of new Set(opNames)) {
      let entry = out[opName];
      if (!entry) {
        entry = {
          forcePost: false,
          keepalive: false,
          asLoggedInAccount: false,
          getSendVariables: false,
          headers: {},
        };
        out[opName] = entry;
      }
      parseMetaObjectInto(metaNode, entry);
    }
  });

  return out;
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

/** Parse persisted and non-persisted Relay GraphQL operations from a single JS bundle chunk. */
export function parseRelayOperations(
  source: string,
  chunk: string,
  preparsedAst?: unknown,
): DiscoveredGraphQLOperation[] {
  if (!source.includes("operationKind") || !source.includes("params")) {
    return [];
  }

  let ast: unknown = preparsedAst;
  if (!ast) {
    try {
      ast = parseSync(chunk, source, { sourceType: "module" }).program;
    } catch {
      return [];
    }
  }

  const byName = new Map<string, DiscoveredGraphQLOperation>();

  walkAstWithEnclosing(ast, null, new Map(), (node, enclosingRequest, scopeVars) => {
    if (node.type !== "ObjectExpression" || !Array.isArray(node.properties)) return;

    let name: string | null = null;
    let id: string | null = null;
    let text: string | null = null;
    let hasTextField = false;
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
      else if (key === "text") {
        hasTextField = true;
        text = staticString(prop.value);
      } else if (key === "operationKind") {
        const opKind = staticString(prop.value);
        if (opKind === "query" || opKind === "mutation" || opKind === "subscription") {
          kind = opKind;
        }
      } else if (
        key === "providedVariables" &&
        isAstNode(prop.value) &&
        Array.isArray(prop.value.properties)
      ) {
        for (const pvProp of prop.value.properties) {
          if (!isAstNode(pvProp) || pvProp.type !== "Property") continue;
          const pvKey = propKeyName(pvProp);
          if (pvKey) provided.add(pvKey);
        }
      } else if (
        key === "metadata" &&
        isAstNode(prop.value) &&
        Array.isArray(prop.value.properties)
      ) {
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
        extractMetadataHeaders(prop.value, metadata.headers);
      }
    }

    if (!name || !kind) return;
    const isNonPersisted = !id && hasTextField && Boolean(text);
    if (!id && !isNonPersisted) return;

    const method =
      kind === "mutation" || metadata.forcePost || metadata.getSendVariables || isNonPersisted
        ? "POST"
        : "GET";
    const resolvedId = id ?? "";
    const url = resolvedId ? `${X_API_ORIGIN}/graphql/${resolvedId}/${name}` : `${X_API_ORIGIN}/graphql`;
    const existing = byName.get(name);
    const mergedProvided = new Set<string>([
      ...(existing?.providedVariables ?? []),
      ...provided,
    ]);
    const mergedVars = new Set<string>(existing?.variables ?? []);

    if (enclosingRequest) {
      const scopedArgs = extractArgsFromRequestObject(enclosingRequest, scopeVars);
      for (const v of scopedArgs.variables) mergedVars.add(v);
      for (const p of scopedArgs.providedVariables) mergedProvided.add(p);
    }

    byName.set(name, {
      name,
      id: resolvedId,
      kind,
      url,
      chunk,
      ...(isNonPersisted && text ? { text } : {}),
      metadata,
      request: {
        method,
        url,
        headers: defaultGraphQLHeaders(),
        body:
          method === "POST"
            ? {
                contentType: "application/json",
                kind: "json",
                shape: isNonPersisted
                  ? { query: "<GraphQL document>", variables: "<GraphQL variables>" }
                  : { queryId: resolvedId, variables: "<GraphQL variables>" },
              }
            : null,
      },
      variables: [...mergedVars].sort(),
      providedVariables: [...mergedProvided].sort(),
    });
  });

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// Cross-chunk AST Relay provider binding extractor (zero hardcoded flag tables)
// ---------------------------------------------------------------------------

interface ImportRef {
  readonly fromChunk: string;
  readonly imported: string; // "*" for namespace import
}

interface CjsExportRef {
  readonly localName: string;
}

interface ChunkProviderIndex {
  readonly path: string;
  readonly ast: AstNode;
  readonly imports: Map<string, ImportRef>;
  readonly exports: Map<string, string>; // exportedName -> localName
  readonly localDefs: Map<string, AstNode>; // module-level localName -> RHS / FunctionDeclaration / ObjectExpression
  readonly cjsModules: Map<string, { readonly localVars: Map<string, AstNode>; readonly exports: Map<string, CjsExportRef> }>; // moduleId -> bindings
  readonly cjsAliases: Map<string, string>; // localIdent -> moduleId (from `var P = r("module-id")`)
  readonly providedUses: Array<{ readonly key: string; readonly expr: AstNode; readonly modId: string | null }>;
  readonly helperRefs: {
    registerFnNames: Set<string>;
    requireFnNames: Set<string>;
    defineExportsFnNames: Set<string>;
  };
}

const PROVIDER_CHUNK_MARKERS = [
  "__relay_internal__pv__",
  "Relay feature-switch provider for ",
  "getValueWithoutImpression",
  "canAccessPayments",
  "relay-provider",
  "x-tfe-user-id",
];

function isRelevantProviderChunk(source: string): boolean {
  for (const marker of PROVIDER_CHUNK_MARKERS) {
    if (source.includes(marker)) return true;
  }
  return false;
}

function astContainsForIn(node: unknown): boolean {
  let found = false;
  walkAst(node, (n) => {
    if (found) return;
    if (n.type === "ForInStatement") {
      found = true;
    }
  });
  return found;
}

function astContainsPropKey(node: unknown, keyName: string): boolean {
  let found = false;
  walkAst(node, (n) => {
    if (found) return;
    if (n.type === "Property" && propKeyName(n) === keyName) {
      found = true;
    }
  });
  return found;
}

function indexChunkForProviders(
  path: string,
  source: string,
  helperCache: {
    resolved: boolean;
    helperExports: Map<string, "register" | "require" | "defineExports">;
  },
  allChunks: ReadonlyMap<string, string>,
): ChunkProviderIndex | null {
  let ast: unknown;
  try {
    ast = parseSync(path, source, { sourceType: "module" }).program;
  } catch {
    return null;
  }
  if (!isAstNode(ast)) return null;

  if (!helperCache.resolved) {
    helperCache.resolved = true;
    for (const [cPath, cSrc] of allChunks) {
      if (!cSrc.includes("Shared chunk ") || !cSrc.includes("was not registered")) continue;
      let hAst: unknown;
      try {
        hAst = parseSync(cPath, cSrc, { sourceType: "module" }).program;
      } catch {
        continue;
      }
      if (!isAstNode(hAst) || !Array.isArray(hAst.body)) continue;
      const roles = new Map<string, "register" | "require" | "defineExports">();
      walkAst(hAst, (n) => {
        if (n.type !== "VariableDeclarator" || !isAstNode(n.id) || n.id.type !== "Identifier") return;
        if (typeof n.id.name !== "string" || !isAstNode(n.init)) return;
        if (n.init.type !== "ArrowFunctionExpression" && n.init.type !== "FunctionExpression") return;
        if (astContainsString(n.init, "Shared chunk ") && astContainsString(n.init, "was not registered")) {
          roles.set(n.id.name, "require");
        } else if (Array.isArray(n.init.params) && n.init.params.length === 2) {
          if (
            astContainsForIn(n.init.body) &&
            astContainsPropKey(n.init.body, "enumerable") &&
            astContainsPropKey(n.init.body, "get") &&
            !astContainsMemberProp(n.init.body, "setPrototypeOf")
          ) {
            roles.set(n.id.name, "defineExports");
          } else if (!astContainsForIn(n.init.body)) {
            let hasIn = false;
            walkAst(n.init.body, (inner) => {
              if (inner.type === "BinaryExpression" && inner.operator === "in") hasIn = true;
            });
            if (hasIn) roles.set(n.id.name, "register");
          }
        }
      });
      for (const stmt of hAst.body) {
        if (isAstNode(stmt) && stmt.type === "ExportNamedDeclaration" && Array.isArray(stmt.specifiers)) {
          for (const spec of stmt.specifiers) {
            if (
              isAstNode(spec) &&
              isAstNode(spec.local) &&
              spec.local.type === "Identifier" &&
              typeof spec.local.name === "string" &&
              isAstNode(spec.exported) &&
              spec.exported.type === "Identifier" &&
              typeof spec.exported.name === "string"
            ) {
              const role = roles.get(spec.local.name);
              if (role) helperCache.helperExports.set(`${cPath}::${spec.exported.name}`, role);
            }
          }
        }
      }
    }
  }

  const imports = new Map<string, ImportRef>();
  const exportsMap = new Map<string, string>();
  const localDefs = new Map<string, AstNode>();
  const cjsModules = new Map<
    string,
    { readonly localVars: Map<string, AstNode>; readonly exports: Map<string, CjsExportRef> }
  >();
  const cjsAliases = new Map<string, string>();
  const providedUses: Array<{ readonly key: string; readonly expr: AstNode; readonly modId: string | null }> = [];
  const registerFnNames = new Set<string>();
  const requireFnNames = new Set<string>();
  const defineExportsFnNames = new Set<string>();

  if (Array.isArray(ast.body)) {
    for (const stmt of ast.body) {
      if (!isAstNode(stmt)) continue;
      if (stmt.type === "ImportDeclaration") {
        const specSrc = isAstNode(stmt.source) ? staticString(stmt.source) : null;
        if (!specSrc || !specSrc.startsWith(".") || !Array.isArray(stmt.specifiers)) continue;
        const targetChunk = resolveRelativeChunk(path, specSrc);
        for (const spec of stmt.specifiers) {
          if (!isAstNode(spec) || !isAstNode(spec.local) || spec.local.type !== "Identifier") continue;
          if (typeof spec.local.name !== "string") continue;
          if (spec.type === "ImportNamespaceSpecifier") {
            imports.set(spec.local.name, { fromChunk: targetChunk, imported: "*" });
          } else if (
            spec.type === "ImportSpecifier" &&
            isAstNode(spec.imported) &&
            spec.imported.type === "Identifier" &&
            typeof spec.imported.name === "string"
          ) {
            imports.set(spec.local.name, { fromChunk: targetChunk, imported: spec.imported.name });
          }
        }
      } else if (stmt.type === "ExportNamedDeclaration") {
        if (Array.isArray(stmt.specifiers) && !stmt.source) {
          for (const spec of stmt.specifiers) {
            if (
              isAstNode(spec) &&
              isAstNode(spec.local) &&
              spec.local.type === "Identifier" &&
              typeof spec.local.name === "string" &&
              isAstNode(spec.exported) &&
              spec.exported.type === "Identifier" &&
              typeof spec.exported.name === "string"
            ) {
              exportsMap.set(spec.exported.name, spec.local.name);
            }
          }
        }
        if (isAstNode(stmt.declaration) && stmt.declaration.type === "FunctionDeclaration") {
          const id = stmt.declaration.id;
          if (isAstNode(id) && id.type === "Identifier" && typeof id.name === "string") {
            exportsMap.set(id.name, id.name);
            localDefs.set(id.name, stmt.declaration);
          }
        }
      }
    }
  }

  for (const [localName, ref] of imports) {
    const role = helperCache.helperExports.get(`${ref.fromChunk}::${ref.imported}`);
    if (role === "register") registerFnNames.add(localName);
    else if (role === "require") requireFnNames.add(localName);
    else if (role === "defineExports") defineExportsFnNames.add(localName);
  }

  const walkModuleScope = (node: unknown, enclosingModId: string | null): void => {
    if (!isAstNode(node)) return;

    // Detect Rolldown shared module registrations: registerFn("mod-id", (exports) => { ... })
    if (
      node.type === "CallExpression" &&
      isAstNode(node.callee) &&
      node.callee.type === "Identifier" &&
      typeof node.callee.name === "string" &&
      registerFnNames.has(node.callee.name) &&
      Array.isArray(node.arguments) &&
      node.arguments.length === 2
    ) {
      const modId = staticString(node.arguments[0]);
      const factoryFn = unwrapParens(node.arguments[1]);
      if (
        modId &&
        factoryFn &&
        (factoryFn.type === "ArrowFunctionExpression" || factoryFn.type === "FunctionExpression")
      ) {
        const exportsParam =
          Array.isArray(factoryFn.params) &&
          isAstNode(factoryFn.params[0]) &&
          factoryFn.params[0].type === "Identifier" &&
          typeof factoryFn.params[0].name === "string"
            ? factoryFn.params[0].name
            : null;
        const modLocalVars = new Map<string, AstNode>();
        const modExports = new Map<string, CjsExportRef>();
        walkAst(factoryFn.body, (inner) => {
          if (
            inner.type === "VariableDeclarator" &&
            isAstNode(inner.id) &&
            inner.id.type === "Identifier" &&
            typeof inner.id.name === "string" &&
            isAstNode(inner.init)
          ) {
            if (
              inner.init.type === "CallExpression" &&
              isAstNode(inner.init.callee) &&
              inner.init.callee.type === "Identifier" &&
              typeof inner.init.callee.name === "string" &&
              requireFnNames.has(inner.init.callee.name) &&
              Array.isArray(inner.init.arguments) &&
              inner.init.arguments.length === 1
            ) {
              const reqModId = staticString(inner.init.arguments[0]);
              if (reqModId) cjsAliases.set(`${modId}::${inner.id.name}`, reqModId);
            }
            modLocalVars.set(inner.id.name, inner.init);
          } else if (
            inner.type === "AssignmentExpression" &&
            inner.operator === "=" &&
            isAstNode(inner.left) &&
            inner.left.type === "Identifier" &&
            typeof inner.left.name === "string" &&
            isAstNode(inner.right) &&
            (inner.right.type === "CallExpression" || inner.right.type === "ObjectExpression")
          ) {
            if (
              inner.right.type === "CallExpression" &&
              isAstNode(inner.right.callee) &&
              inner.right.callee.type === "Identifier" &&
              typeof inner.right.callee.name === "string" &&
              requireFnNames.has(inner.right.callee.name) &&
              Array.isArray(inner.right.arguments) &&
              inner.right.arguments.length === 1
            ) {
              const reqModId = staticString(inner.right.arguments[0]);
              if (reqModId) cjsAliases.set(`${modId}::${inner.left.name}`, reqModId);
            }
            modLocalVars.set(inner.left.name, inner.right);
          } else if (
            inner.type === "CallExpression" &&
            isAstNode(inner.callee) &&
            inner.callee.type === "Identifier" &&
            typeof inner.callee.name === "string" &&
            defineExportsFnNames.has(inner.callee.name) &&
            Array.isArray(inner.arguments) &&
            inner.arguments.length === 2
          ) {
            const firstArg = inner.arguments[0];
            const mapObj = inner.arguments[1];
            if (
              exportsParam &&
              isAstNode(firstArg) &&
              firstArg.type === "Identifier" &&
              firstArg.name === exportsParam &&
              isAstNode(mapObj) &&
              mapObj.type === "ObjectExpression" &&
              Array.isArray(mapObj.properties)
            ) {
              for (const prop of mapObj.properties) {
                if (!isAstNode(prop) || prop.type !== "Property") continue;
                const expName = propKeyName(prop);
                const val = prop.value;
                if (
                  expName &&
                  isAstNode(val) &&
                  (val.type === "ArrowFunctionExpression" || val.type === "FunctionExpression") &&
                  isAstNode(val.body) &&
                  val.body.type === "Identifier" &&
                  typeof val.body.name === "string"
                ) {
                  modExports.set(expName, { localName: val.body.name });
                }
              }
            }
          }
        });
        cjsModules.set(modId, { localVars: modLocalVars, exports: modExports });
        walkModuleScope(factoryFn.body, modId);
        return;
      }
    }

    // Only record into module-level `localDefs` when NOT inside a Rolldown registerFn body.
    if (enclosingModId === null) {
      if (
        node.type === "FunctionDeclaration" &&
        isAstNode(node.id) &&
        node.id.type === "Identifier" &&
        typeof node.id.name === "string"
      ) {
        if (!localDefs.has(node.id.name)) {
          localDefs.set(node.id.name, node);
        }
      }

      if (
        node.type === "VariableDeclarator" &&
        isAstNode(node.id) &&
        node.id.type === "Identifier" &&
        typeof node.id.name === "string" &&
        isAstNode(node.init)
      ) {
        const name = node.id.name;
        if (
          node.init.type === "CallExpression" &&
          isAstNode(node.init.callee) &&
          node.init.callee.type === "Identifier" &&
          typeof node.init.callee.name === "string" &&
          requireFnNames.has(node.init.callee.name) &&
          Array.isArray(node.init.arguments) &&
          node.init.arguments.length === 1
        ) {
          const reqModId = staticString(node.init.arguments[0]);
          if (reqModId) cjsAliases.set(name, reqModId);
        } else if (
          node.init.type === "CallExpression" ||
          node.init.type === "ObjectExpression" ||
          node.init.type === "ArrowFunctionExpression" ||
          node.init.type === "FunctionExpression"
        ) {
          if (!localDefs.has(name)) {
            localDefs.set(name, node.init);
          }
        }
      }

      if (
        node.type === "AssignmentExpression" &&
        node.operator === "=" &&
        isAstNode(node.left) &&
        node.left.type === "Identifier" &&
        typeof node.left.name === "string" &&
        isAstNode(node.right) &&
        (node.right.type === "CallExpression" || node.right.type === "ObjectExpression")
      ) {
        const name = node.left.name;
        const existing = localDefs.get(name);
        if (!existing || existing.type === "SequenceExpression") {
          localDefs.set(name, node.right);
        } else if (
          node.right.type === "CallExpression" &&
          Array.isArray(node.right.arguments) &&
          node.right.arguments.length >= 1 &&
          staticString(node.right.arguments[0]) !== null
        ) {
          localDefs.set(name, node.right);
        }
      }
    }

    // Capture all `providedVariables: { __relay_internal__pv__...: expr }` usages.
    if (node.type === "ObjectExpression") {
      const pvNode = collectObjectProp(node, "providedVariables");
      if (pvNode && pvNode.type === "ObjectExpression" && Array.isArray(pvNode.properties)) {
        for (const prop of pvNode.properties) {
          if (!isAstNode(prop) || prop.type !== "Property") continue;
          const pvKey = propKeyName(prop);
          if (pvKey && pvKey.startsWith("__relay_internal__pv__") && isAstNode(prop.value)) {
            providedUses.push({ key: pvKey, expr: prop.value, modId: enclosingModId });
          }
        }
      }
    }

    for (const val of Object.values(node)) {
      if (Array.isArray(val)) {
        for (const item of val) walkModuleScope(item, enclosingModId);
      } else if (isAstNode(val)) {
        walkModuleScope(val, enclosingModId);
      }
    }
  };

  walkModuleScope(ast, null);

  return {
    path,
    ast,
    imports,
    exports: exportsMap,
    localDefs,
    cjsModules,
    cjsAliases,
    providedUses,
    helperRefs: { registerFnNames, requireFnNames, defineExportsFnNames },
  };
}

/**
 * Extract exact AST-backed {@link ProviderBinding} descriptors for every
 * `__relay_internal__pv__*` key referenced across a map of JS bundle chunks.
 */
export function extractProviderBindings(
  chunks: ReadonlyMap<string, string>,
): Record<string, ProviderBinding> {
  const indices = new Map<string, ChunkProviderIndex>();
  const helperCache = {
    resolved: false,
    helperExports: new Map<string, "register" | "require" | "defineExports">(),
  };

  for (const [chunkPath, src] of chunks) {
    if (!isRelevantProviderChunk(src) && !(src.includes("Shared chunk ") && src.includes("was not registered"))) {
      continue;
    }
    const idx = indexChunkForProviders(chunkPath, src, helperCache, chunks);
    if (idx) indices.set(chunkPath, idx);
  }

  // Pass 1: locate the feature-switch provider factory function (`ps`) dynamically.
  const factoryTargets = new Set<string>(); // `${chunkPath}::${localName}`
  for (const idx of indices.values()) {
    for (const [localName, def] of idx.localDefs) {
      if (def.type !== "FunctionDeclaration" && def.type !== "FunctionExpression" && def.type !== "ArrowFunctionExpression") {
        continue;
      }
      if (
        astContainsString(def, "Relay feature-switch provider for ") ||
        astContainsMemberProp(def, "getValueWithoutImpression")
      ) {
        factoryTargets.add(`${idx.path}::${localName}`);
      }
    }
  }

  // Propagate factory aliases across ES exports and imports.
  const isFactoryCall = (idx: ChunkProviderIndex, callee: AstNode): boolean => {
    if (callee.type === "Identifier" && typeof callee.name === "string") {
      if (factoryTargets.has(`${idx.path}::${callee.name}`)) return true;
      const imp = idx.imports.get(callee.name);
      if (imp && imp.imported !== "*") {
        const targetIdx = indices.get(imp.fromChunk);
        const exportedLocal = targetIdx?.exports.get(imp.imported);
        if (targetIdx && exportedLocal && factoryTargets.has(`${targetIdx.path}::${exportedLocal}`)) {
          return true;
        }
      }
    }
    return false;
  };

  // Global index of Rolldown shared modules across all chunks.
  const globalCjsModules = new Map<
    string,
    {
      readonly chunkIdx: ChunkProviderIndex;
      readonly localVars: Map<string, AstNode>;
      readonly exports: Map<string, CjsExportRef>;
    }
  >();
  for (const idx of indices.values()) {
    for (const [modId, mod] of idx.cjsModules) {
      globalCjsModules.set(modId, { chunkIdx: idx, localVars: mod.localVars, exports: mod.exports });
    }
  }

  const resolveBindingFromExpr = (
    idx: ChunkProviderIndex,
    expr: AstNode,
    localOverride: ReadonlyMap<string, AstNode> | null,
    enclosingModId: string | null,
    visited: Set<string>,
  ): ProviderBinding | null => {
    if (expr.type === "Identifier" && typeof expr.name === "string") {
      const visitKey = `${idx.path}::${enclosingModId ?? "mod"}::${expr.name}`;
      if (visited.has(visitKey)) return null;
      visited.add(visitKey);

      const overrideDef = localOverride?.get(expr.name);
      if (overrideDef) {
        const resolved = resolveBindingFromDef(idx, overrideDef, localOverride, enclosingModId, visited);
        if (resolved) return resolved;
      }

      const localDef = idx.localDefs.get(expr.name);
      if (localDef) {
        const resolved = resolveBindingFromDef(idx, localDef, localOverride, enclosingModId, visited);
        if (resolved) return resolved;
      }

      const imp = idx.imports.get(expr.name);
      if (imp && imp.imported !== "*") {
        const targetIdx = indices.get(imp.fromChunk);
        if (targetIdx) {
          const exportedLocal = targetIdx.exports.get(imp.imported) ?? imp.imported;
          return resolveBindingFromExpr(
            targetIdx,
            { type: "Identifier", name: exportedLocal },
            null,
            null,
            visited,
          );
        }
      }
      return null;
    }

    if (
      expr.type === "MemberExpression" &&
      expr.computed !== true &&
      isAstNode(expr.object) &&
      expr.object.type === "Identifier" &&
      typeof expr.object.name === "string" &&
      isAstNode(expr.property) &&
      expr.property.type === "Identifier" &&
      typeof expr.property.name === "string"
    ) {
      const modId =
        (enclosingModId ? idx.cjsAliases.get(`${enclosingModId}::${expr.object.name}`) : undefined) ??
        idx.cjsAliases.get(expr.object.name);
      if (modId) {
        const mod = globalCjsModules.get(modId);
        const expRef = mod?.exports.get(expr.property.name);
        if (mod && expRef) {
          return resolveBindingFromExpr(
            mod.chunkIdx,
            { type: "Identifier", name: expRef.localName },
            mod.localVars,
            modId,
            visited,
          );
        }
      }
    }

    return resolveBindingFromDef(idx, expr, localOverride, enclosingModId, visited);
  };

  const resolveBindingFromDef = (
    idx: ChunkProviderIndex,
    def: AstNode,
    localOverride: ReadonlyMap<string, AstNode> | null,
    enclosingModId: string | null,
    visited: Set<string>,
  ): ProviderBinding | null => {
    // 1. Direct factory call: ps(flagName, defaultVal?, transform?)
    if (
      def.type === "CallExpression" &&
      isAstNode(def.callee) &&
      isFactoryCall(idx, def.callee) &&
      Array.isArray(def.arguments) &&
      def.arguments.length >= 1
    ) {
      const flagName = staticString(def.arguments[0]);
      if (!flagName) return null;
      const defaultParsed = def.arguments.length >= 2 ? staticPrimitive(def.arguments[1]) : null;
      const defaultValue = defaultParsed ? defaultParsed.value : false;

      if (def.arguments.length >= 3 && isAstNode(def.arguments[2])) {
        const transform = def.arguments[2];
        if (
          (transform.type === "ArrowFunctionExpression" || transform.type === "FunctionExpression") &&
          Array.isArray(transform.params) &&
          isAstNode(transform.params[0]) &&
          transform.params[0].type === "Identifier" &&
          typeof transform.params[0].name === "string"
        ) {
          const paramName = transform.params[0].name;
          const body =
            isAstNode(transform.body) && transform.body.type === "BlockStatement" && Array.isArray(transform.body.body)
              ? (() => {
                  const first = transform.body.body[0];
                  return isAstNode(first) && first.type === "ReturnStatement" && isAstNode(first.argument)
                    ? first.argument
                    : null;
                })()
              : isAstNode(transform.body)
                ? transform.body
                : null;

          if (body && body.type === "LogicalExpression" && body.operator === "||") {
            const left = body.left;
            const right = body.right;
            const isParamLeft = isAstNode(left) && left.type === "Identifier" && left.name === paramName;
            if (
              isParamLeft &&
              isAstNode(right) &&
              right.type === "CallExpression" &&
              isAstNode(right.callee) &&
              right.callee.type === "MemberExpression" &&
              isAstNode(right.callee.property) &&
              right.callee.property.type === "Identifier" &&
              right.callee.property.name === "get" &&
              isAstNode(right.callee.object)
            ) {
              const other = resolveBindingFromExpr(
                idx,
                right.callee.object,
                localOverride,
                enclosingModId,
                new Set(visited),
              );
              if (other && other.kind === "flag") {
                return {
                  kind: "flag_any",
                  flags: [flagName, other.flag],
                  defaultValue: Boolean(defaultValue) || Boolean(other.defaultValue),
                };
              }
              if (other && other.kind === "flag_any") {
                return {
                  kind: "flag_any",
                  flags: [flagName, ...other.flags],
                  defaultValue: Boolean(defaultValue) || other.defaultValue,
                };
              }
            }
          }

          if (body && body.type === "BinaryExpression" && isAstNode(body.left) && body.left.type === "Identifier" && body.left.name === paramName) {
            const rhs = staticPrimitive(body.right);
            if (rhs) {
              if (body.operator === ">" && typeof rhs.value === "number") {
                return { kind: "flag_gt", flag: flagName, threshold: rhs.value, defaultValue: Boolean(defaultValue) };
              }
              if (body.operator === ">=" && typeof rhs.value === "number") {
                return { kind: "flag_gte", flag: flagName, threshold: rhs.value, defaultValue: Boolean(defaultValue) };
              }
              if (
                (body.operator === "===" || body.operator === "==") &&
                (typeof rhs.value === "string" || typeof rhs.value === "number" || typeof rhs.value === "boolean")
              ) {
                return { kind: "flag_eq", flag: flagName, expected: rhs.value, defaultValue: Boolean(defaultValue) };
              }
            }
          }
        }
      }

      return { kind: "flag", flag: flagName, defaultValue };
    }

    // 2. Object provider: `{ get() { ... } }`
    if (def.type === "ObjectExpression") {
      const getProp = collectObjectProp(def, "get");
      if (getProp) {
        if (astContainsMemberProp(getProp, "canAccessPayments")) {
          return { kind: "viewer_can_send_money", defaultValue: false };
        }
        // Check direct body or single-hop local helper call (e.g. `return Fn()`)
        if (
          astContainsString(getProp, "auth_token") ||
          astContainsString(getProp, "x-tfe-user-id")
        ) {
          return { kind: "viewer_logged_in" };
        }
        let nestedFn: string | null = null;
        walkAst(getProp, (n) => {
          if (
            nestedFn === null &&
            n.type === "CallExpression" &&
            isAstNode(n.callee) &&
            n.callee.type === "Identifier" &&
            typeof n.callee.name === "string"
          ) {
            nestedFn = n.callee.name;
          }
        });
        if (nestedFn) {
          const target = idx.localDefs.get(nestedFn);
          if (
            target &&
            (astContainsString(target, "auth_token") ||
              astContainsString(target, "x-tfe-user-id"))
          ) {
            return { kind: "viewer_logged_in" };
          }
          if (target && astContainsMemberProp(target, "canAccessPayments")) {
            return { kind: "viewer_can_send_money", defaultValue: false };
          }
        }
      }
    }

    return null;
  };

  const bindings: Record<string, ProviderBinding> = {};
  for (const idx of indices.values()) {
    for (const use of idx.providedUses) {
      if (Object.prototype.hasOwnProperty.call(bindings, use.key)) continue;
      const modLocal = use.modId ? idx.cjsModules.get(use.modId)?.localVars ?? null : null;
      const binding = resolveBindingFromExpr(idx, use.expr, modLocal, use.modId, new Set());
      if (binding) {
        bindings[use.key] = binding;
      }
    }
  }

  return bindings;
}

function inferRestHost(rawPath: string): string {
  if (rawPath.startsWith("/i/media/upload")) return "https://upload.x.com";
  if (rawPath.startsWith("/onboarding/web/")) return "https://jf.x.com";
  return X_API_ORIGIN;
}

function mergeRequestTemplates(
  existing: readonly RequestTemplate[],
  incoming: readonly RequestTemplate[],
): RequestTemplate[] {
  const byKey = new Map<string, RequestTemplate>();
  for (const tpl of [...existing, ...incoming]) {
    const key = `${tpl.method ?? ""}::${tpl.url}`;
    if (!byKey.has(key)) byKey.set(key, tpl);
  }
  return [...byKey.values()].sort((a, b) =>
    `${a.method ?? "ZZZ"}:${a.url}`.localeCompare(`${b.method ?? "ZZZ"}:${b.url}`),
  );
}

/** Extract multi-method, multi-host REST endpoints (`/1.1/*`, `/2/*`, `/i/api/*`, `upload.x.com`, `jf.x.com`, `/fleets/v1/*`, Spaces). */
export function parseRestEndpoints(source: string, chunk: string): DiscoveredRestEndpoint[] {
  const byPath = new Map<string, DiscoveredRestEndpoint>();
  const pathRe =
    /["'`]((?:https:\/\/(?:api|upload|jf|caps)\.x\.com|https:\/\/x\.com\/i\/api|https:\/\/[a-z0-9.-]*(?:pscp|periscope)\.tv)?\/(?:1\.1|2|i\/api|i\/media\/upload2?|fleets\/v1|onboarding\/web|api\/v1\/(?:audiospace|broadcast))[A-Za-z0-9_./:${}-]*(?:\.json)?(?:\?[^"'`\s]*)?)["'`]/gi;

  for (const m of source.matchAll(pathRe)) {
    const matched = m[1];
    if (!matched || matched.length < 6) continue;
    const isAbs = matched.startsWith("http");
    let rawPath = matched;
    let url = matched;
    if (isAbs) {
      try {
        const parsed = new URL(matched);
        rawPath = `${parsed.pathname}${parsed.search}`;
      } catch {
        continue;
      }
    } else {
      url = `${inferRestHost(rawPath)}${rawPath}`;
    }

    const idx = m.index ?? 0;
    const nearby = source.slice(idx, Math.min(source.length, idx + 240));
    const methodMatch = /method\s*:\s*["'`](GET|POST|PUT|DELETE|PATCH)["'`]/i.exec(nearby);
    const method = methodMatch?.[1] ? methodMatch[1].toUpperCase() : null;
    const templated = rawPath.includes("${");
    const tpl: RequestTemplate = {
      method,
      url,
      headers: defaultRestHeaders(),
    };

    const existing = byPath.get(rawPath);
    if (existing) {
      const mergedRequests = mergeRequestTemplates(
        existing.requests ?? [existing.request],
        [tpl],
      );
      const primary =
        existing.request.method || !tpl.method ? existing.request : tpl;
      byPath.set(rawPath, {
        ...existing,
        request: primary,
        requests: mergedRequests,
      });
    } else {
      byPath.set(rawPath, {
        path: rawPath,
        url,
        templated,
        chunk,
        request: tpl,
        requests: [tpl],
      });
    }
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
      startupChunk: typeof parsed.startupChunk === "string" ? parsed.startupChunk : null,
      providers:
        parsed.providers && typeof parsed.providers === "object" ? parsed.providers : undefined,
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
 * persisted Relay operation, REST endpoint, and AST-exact Relay provider binding, cache
 * chunks on disk, and persist `x-apis.json`.
 */
export async function discoverCatalog(options: DiscoverCatalogOptions = {}): Promise<XApiCatalog> {
  const origin = options.origin ?? X_ORIGIN;
  let assetBase = options.assetBase ?? X_ASSET_BASE;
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
  const createdDirs = new Set<string>();
  const pendingWrites: Promise<void>[] = [];
  const readChunk = async (relChunk: string): Promise<string | null> => {
    const clean = relChunk.replace(/^\/+/, "");
    const localPath = bundlesDir ? join(bundlesDir, clean) : null;
    if (!options.refresh && localPath && existsSync(localPath)) {
      return readFileSync(localPath, "utf8");
    }
    const url = new URL(clean, assetBase).href;
    let text: string | null = null;
    if (options.fetchChunk) {
      text = await options.fetchChunk(url);
    } else {
      const resp = await fetchWithTimeout(url);
      if (!resp.ok) return null;
      text = await resp.text();
    }
    if (text && localPath) {
      const dir = dirname(localPath);
      if (!createdDirs.has(dir)) {
        mkdirSync(dir, { recursive: true });
        createdDirs.add(dir);
      }
      pendingWrites.push(writeFile(localPath, text).catch(() => {}));
    }
    return text;
  };

  let entryUrl: string | null = options.session
    ? await discoverEntryFromSession(options.session)
    : null;
  if (!entryUrl) {
    const fetchHtml = options.fetchHtml ?? (async (url: string) => (await fetchWithTimeout(url)).text());
    let html = await fetchHtml(origin);
    entryUrl = discoverEntryUrl(html, assetBase);
    if (!entryUrl) {
      const homeUrl = `${origin.replace(/\/+$/, "")}/home`;
      html = await fetchHtml(homeUrl).catch(() => "");
      entryUrl = discoverEntryUrl(html, assetBase);
    }
  }
  if (!entryUrl) {
    throw new TwitterCatalogError(`Could not find entry-client-*.js URL in ${origin} HTML`);
  }
  if (!options.assetBase) {
    assetBase = deriveAssetBase(entryUrl, assetBase);
  }

  const entryChunk = entryUrl.startsWith(assetBase)
    ? entryUrl.slice(assetBase.length).replace(/^\/+/, "")
    : entryUrl.replace(/^https?:\/\/[^/]+\//, "").replace(/^\/+/, "");
  const queue: string[] = [entryChunk];
  const seen = new Set<string>(queue);
  const operations = new Map<string, DiscoveredGraphQLOperation>();
  const restEndpoints = new Map<string, DiscoveredRestEndpoint>();
  const providerChunks = new Map<string, string>();
  const callSiteMeta = new Map<string, OperationMetadata>();
  let startupChunk: string | null = null;
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);

  const worker = async (): Promise<void> => {
    while (queue.length > 0 && seen.size <= MAX_CHUNKS) {
      const chunk = queue.shift();
      if (!chunk) return;
      const src = await readChunk(chunk).catch(() => null);
      if (!src) continue;

      if (!startupChunk && (STARTUP_CHUNK_FILENAME_PATTERN.test(chunk) || isStartupBundleSource(src))) {
        startupChunk = chunk;
      }
      if (
        isRelevantProviderChunk(src) ||
        (src.includes("Shared chunk ") && src.includes("was not registered"))
      ) {
        providerChunks.set(chunk, src);
      }

      const hasCallSite = src.includes("networkCacheConfig") || src.includes("cacheConfig");
      const hasRelayOps = src.includes("operationKind") && src.includes("params");
      const hasModules = src.includes("import") || src.includes("export");
      let chunkAst: unknown;
      if (hasCallSite || hasRelayOps || hasModules) {
        try {
          chunkAst = parseSync(chunk, src, { sourceType: "module" }).program;
        } catch {
          chunkAst = undefined;
        }
      }

      if (hasCallSite) {
        for (const [opName, meta] of Object.entries(extractCallSiteMetadata(src, chunkAst))) {
          const prev = callSiteMeta.get(opName);
          if (!prev) {
            callSiteMeta.set(opName, meta);
          } else {
            callSiteMeta.set(opName, {
              forcePost: prev.forcePost || meta.forcePost,
              keepalive: prev.keepalive || meta.keepalive,
              asLoggedInAccount: prev.asLoggedInAccount || meta.asLoggedInAccount,
              getSendVariables: prev.getSendVariables || meta.getSendVariables,
              headers: { ...prev.headers, ...meta.headers },
            });
          }
        }
      }

      if (hasRelayOps) {
        for (const op of parseRelayOperations(src, chunk, chunkAst)) {
          operations.set(op.name, op);
        }
      }
      for (const ep of parseRestEndpoints(src, chunk)) {
        const prev = restEndpoints.get(ep.path);
        if (!prev) {
          restEndpoints.set(ep.path, ep);
        } else {
          const mergedRequests = mergeRequestTemplates(
            prev.requests ?? [prev.request],
            ep.requests ?? [ep.request],
          );
          const primary = prev.request.method || !ep.request.method ? prev.request : ep.request;
          restEndpoints.set(ep.path, {
            ...prev,
            request: primary,
            requests: mergedRequests,
          });
        }
      }
      for (const ref of extractChunkRefs(src, chunk, chunkAst)) {
        if (!seen.has(ref) && seen.size < MAX_CHUNKS) {
          seen.add(ref);
          queue.push(ref);
        }
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (pendingWrites.length > 0) {
    await Promise.all(pendingWrites);
  }

  const providers = extractProviderBindings(providerChunks);

  // Merge call-site `networkCacheConfig.metadata` / `cacheConfig.metadata` onto ops.
  for (const [opName, meta] of callSiteMeta) {
    const existing = operations.get(opName);
    if (!existing) continue;
    operations.set(opName, {
      ...existing,
      metadata: {
        forcePost: existing.metadata.forcePost || meta.forcePost,
        keepalive: existing.metadata.keepalive || meta.keepalive,
        asLoggedInAccount: existing.metadata.asLoggedInAccount || meta.asLoggedInAccount,
        getSendVariables: existing.metadata.getSendVariables || meta.getSendVariables,
        headers: { ...existing.metadata.headers, ...meta.headers },
      },
    });
  }

  const catalog: XApiCatalog = {
    generatedAt: new Date().toISOString(),
    origin,
    build: null,
    entry: entryUrl,
    entries: [entryUrl],
    startupChunk,
    providers,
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
  private cachedBindings: Record<string, ProviderBinding> | null = null;
  private readonly enrichedCache = new Map<
    string,
    {
      readonly variables: readonly string[];
      readonly providedVariables: readonly string[];
      readonly requiredArguments: readonly RequiredArgumentDef[];
    }
  >();

  constructor(catalog: XApiCatalog, options?: { readonly cacheDir?: string }) {
    this.raw = catalog;
    this.bundlesDir = options?.cacheDir ? join(resolve(options.cacheDir), "api-bundles") : null;
    if (catalog.providers && Object.keys(catalog.providers).length > 0) {
      this.cachedBindings = { ...catalog.providers };
    }
    for (const op of catalog.graphql.operations) {
      this.exactOps.set(op.name, op);
      this.lowerOps.set(op.name.toLowerCase(), op);
    }
    for (const ep of catalog.rest) {
      this.restByPath.set(ep.path, ep);
    }
  }

  /** Return AST-discovered Relay provider bindings (lazily scanning cached bundles if needed). */
  getProviderBindings(): Readonly<Record<string, ProviderBinding>> {
    if (this.cachedBindings) return this.cachedBindings;
    if (!this.bundlesDir || !existsSync(this.bundlesDir)) {
      this.cachedBindings = {};
      return this.cachedBindings;
    }
    const assetsDir = join(this.bundlesDir, "assets");
    if (!existsSync(assetsDir)) {
      this.cachedBindings = {};
      return this.cachedBindings;
    }
    const relevant = new Map<string, string>();
    try {
      for (const file of readdirSync(assetsDir)) {
        if (!file.endsWith(".js")) continue;
        const full = join(assetsDir, file);
        const src = readFileSync(full, "utf8");
        if (isRelevantProviderChunk(src) || (src.includes("Shared chunk ") && src.includes("was not registered"))) {
          relevant.set(`assets/${file}`, src);
        }
      }
      this.cachedBindings = extractProviderBindings(relevant);
    } catch {
      this.cachedBindings = {};
    }
    return this.cachedBindings;
  }

  /** Return the cached startup bundle source if available on disk. */
  readStartupBundleSource(): string | null {
    if (!this.bundlesDir) return null;
    if (this.raw.startupChunk) {
      const explicit = join(this.bundlesDir, this.raw.startupChunk.replace(/^\/+/, ""));
      if (existsSync(explicit)) {
        return readFileSync(explicit, "utf8");
      }
    }
    for (const dir of [this.bundlesDir, join(this.bundlesDir, "assets")]) {
      if (!existsSync(dir)) continue;
      try {
        const startupFile = readdirSync(dir).find((f) => STARTUP_CHUNK_FILENAME_PATTERN.test(f));
        if (startupFile) return readFileSync(join(dir, startupFile), "utf8");
      } catch {
        // Try next directory
      }
    }
    return null;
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

  /** Merge additional discovered operations (e.g. from federated `chat.x.com` / `call.x.com` remotes). */
  mergeOperations(ops: readonly DiscoveredGraphQLOperation[]): number {
    let added = 0;
    for (const op of ops) {
      if (!this.exactOps.has(op.name)) added += 1;
      this.exactOps.set(op.name, op);
      this.lowerOps.set(op.name.toLowerCase(), op);
    }
    return added;
  }

  /** Summary counts for diagnostics and logging. */
  stats(): {
    readonly build: string | null;
    readonly graphqlCount: number;
    readonly restCount: number;
    readonly providerCount: number;
    readonly generatedAt: string;
  } {
    return {
      build: this.raw.build,
      graphqlCount: this.exactOps.size,
      restCount: this.raw.rest.length,
      providerCount: Object.keys(this.cachedBindings ?? this.raw.providers ?? {}).length,
      generatedAt: this.raw.generatedAt,
    };
  }

  private withEnrichedArgs(op: DiscoveredGraphQLOperation): DiscoveredGraphQLOperation {
    const hasProviders = Boolean(op.providedVariables && op.providedVariables.length > 0);
    const hasReqArgs = Boolean(op.requiredArguments && op.requiredArguments.length > 0);
    if (hasProviders && hasReqArgs) return op;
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
      providedVariables: hasProviders ? op.providedVariables : cached.providedVariables,
      requiredArguments: hasReqArgs ? op.requiredArguments : cached.requiredArguments,
    };
  }
}
