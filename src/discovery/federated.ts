import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseRelayOperations, type DiscoveredGraphQLOperation } from "./catalog/index.ts";

export const DEFAULT_XCHAT_MANIFEST_URL = "https://chat.x.com/embed-v1.json";
export const DEFAULT_XCALLS_MANIFEST_URL = "https://call.x.com/embed-v1.json";
export const DEFAULT_XCHAT_WS_URL = "wss://chat-ws.x.com/ws";
export const DEFAULT_XCALLS_BATCH_URL = "https://x.com/xcalls/batch";
export const DEFAULT_XCHAT_MEDIA_UPLOAD_URL = "https://upload.x.com/1.1/media/upload.json";
export const DEFAULT_XCHAT_MEDIA_BASE_URL = "https://ton.x.com/i/ton/data/xchat_media/";

/** Default Juicebox PIN-recovery realms and pinned SHA-256 keys discovered from live `dm-core-*.js`. */
export const DEFAULT_JUICEBOX_REALMS: readonly string[] = [
  "https://realm-a.x.com/",
  "https://realm-b.x.com/",
  "https://d1muhwhmpsz4u8.cloudfront.net/",
];

const TRUSTED_PUBLIC_PATH_RE =
  /^https:\/\/abs\.twimg\.com\/x-web\/(?:xchat|xcalls)\/embed\/(?:[0-9a-f]{40}\/)?$/i;

const LOCALE_CHUNK_RE = /assets\/[a-z]{2}(?:-[a-z0-9]+)?-[A-Za-z0-9_-]+\.js$/i;

const KOTLIN_APOLLO_OP_RE =
  /return\s*[`"']([A-Za-z0-9_-]{22})[`"']\s*\}\s*operationId\(\)\s*\{\s*return\s+this\.[A-Za-z0-9_$]+\(\)\s*\}[\s\S]{0,200}?[A-Za-z0-9_$]+\(\)\s*\{\s*return\s*[`"']([A-Za-z0-9_]+)[`"']\s*\}\s*operationName\(\)/g;

const XCHAT_GRAPHQL_BASE = "https://api.x.com/graphql";
const FETCH_TIMEOUT_MS = 20_000;

export interface ParsedFederatedManifest {
  readonly id: string;
  readonly name: string;
  readonly manifestUrl: string;
  readonly publicPath: string;
  readonly remoteEntry: string;
  readonly assetPaths: readonly string[];
  readonly assetUrls: readonly string[];
  readonly trustedCdn: boolean;
}

export interface FederatedChunkSignals {
  readonly relayOps: readonly DiscoveredGraphQLOperation[];
  readonly kotlinApolloOps: readonly DiscoveredGraphQLOperation[];
  readonly wsUrls: readonly string[];
  readonly wasmAssets: readonly string[];
  readonly juiceboxRealms: readonly string[];
  readonly grpcServices: readonly string[];
  readonly batchPaths: readonly string[];
}

export interface FederatedRemoteCatalog {
  readonly generatedAt: string;
  readonly id: string;
  readonly name: string;
  readonly manifestUrl: string;
  readonly publicPath: string;
  readonly remoteEntry: string;
  readonly scannedChunks: number;
  readonly operations: readonly DiscoveredGraphQLOperation[];
  readonly wsUrls: readonly string[];
  readonly wasmAssets: readonly string[];
  readonly juiceboxRealms: readonly string[];
  readonly grpcServices: readonly string[];
  readonly batchPaths: readonly string[];
}

export interface DiscoverFederatedOptions {
  readonly cacheDir?: string;
  readonly refresh?: boolean;
  readonly maxAgeMs?: number;
  readonly concurrency?: number;
  readonly includeLocaleChunks?: boolean;
  readonly fetchJson?: (url: string) => Promise<unknown>;
  readonly fetchText?: (url: string) => Promise<string | null>;
}

function asRec(value: unknown): Readonly<Record<string, unknown>> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : null;
}

/**
 * Parse a Module Federation `embed-v1.json` manifest from `chat.x.com` or `call.x.com`.
 * Note: exposed JS asset paths resolve directly against `metaData.publicPath` (NOT the
 * `remoteEntry` hash subdirectory).
 */
export function parseFederatedManifest(
  manifestJson: unknown,
  manifestUrl: string,
  options?: { readonly includeLocaleChunks?: boolean },
): ParsedFederatedManifest | null {
  const root = asRec(manifestJson);
  const meta = asRec(root?.metaData);
  const remoteEntryRec = asRec(meta?.remoteEntry);
  const id = typeof root?.id === "string" ? root.id : null;
  const name = typeof root?.name === "string" ? root.name : id;
  const publicPath = typeof meta?.publicPath === "string" ? meta.publicPath : null;
  const remoteEntry = typeof remoteEntryRec?.name === "string" ? remoteEntryRec.name : null;

  if (!id || !name || !publicPath || !remoteEntry) return null;

  const assetPaths = new Set<string>();
  const exposes = Array.isArray(root?.exposes) ? root.exposes : [];
  for (const exp of exposes) {
    const expRec = asRec(exp);
    const assets = asRec(expRec?.assets);
    const js = asRec(assets?.js);
    const sync = Array.isArray(js?.sync) ? js.sync : [];
    const asyncList = Array.isArray(js?.async) ? js.async : [];
    for (const rel of [...sync, ...asyncList]) {
      if (typeof rel !== "string" || rel.length === 0) continue;
      if (!options?.includeLocaleChunks && LOCALE_CHUNK_RE.test(rel)) continue;
      assetPaths.add(rel);
    }
  }

  const normalizedBase = publicPath.endsWith("/") ? publicPath : `${publicPath}/`;
  const resolvedPaths = [...assetPaths].sort();
  const assetUrls = resolvedPaths.map((rel) => new URL(rel, normalizedBase).href);

  return {
    id,
    name,
    manifestUrl,
    publicPath: normalizedBase,
    remoteEntry,
    assetPaths: resolvedPaths,
    assetUrls,
    trustedCdn: TRUSTED_PUBLIC_PATH_RE.test(normalizedBase),
  };
}

/**
 * Extract Kotlin/JS Apollo `operationId()`/`operationName()` pairs from XChat's
 * compiled `dm-core-*.js` bundle.
 */
export function parseKotlinApolloOperations(
  source: string,
  chunk: string,
): DiscoveredGraphQLOperation[] {
  if (!source.includes("operationId()") || !source.includes("operationName()")) {
    return [];
  }
  const found = new Map<string, DiscoveredGraphQLOperation>();
  KOTLIN_APOLLO_OP_RE.lastIndex = 0;
  let match: RegExpExecArray | null = KOTLIN_APOLLO_OP_RE.exec(source);
  while (match !== null) {
    const id = match[1];
    const name = match[2];
    if (id && name && !found.has(name)) {
      const kind: "query" | "mutation" = name.endsWith("Mutation") ? "mutation" : "query";
      const url = `${XCHAT_GRAPHQL_BASE}/${id}/${name}`;
      found.set(name, {
        name,
        id,
        kind,
        url,
        chunk,
        metadata: {
          forcePost: kind === "mutation",
          keepalive: false,
          asLoggedInAccount: false,
          getSendVariables: false,
          headers: {},
        },
        request: {
          method: kind === "mutation" ? "POST" : "GET",
          url,
          headers: [],
        },
      });
    }
    match = KOTLIN_APOLLO_OP_RE.exec(source);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Extract Relay ops, Kotlin Apollo ops, WebSocket URLs, Juicebox WASM/realms,
 * and ConnectRPC/gRPC-Web service paths from a single federated remote chunk.
 */
export function parseFederatedChunkSignals(source: string, chunk: string): FederatedChunkSignals {
  const relayOps = parseRelayOperations(source, chunk);
  const kotlinApolloOps = parseKotlinApolloOperations(source, chunk);

  const wsUrls = new Set<string>();
  for (const m of source.matchAll(/wss?:\/\/[a-zA-Z0-9._/${}:?=&-]+/g)) {
    if (m[0]) wsUrls.add(m[0]);
  }

  const wasmAssets = new Set<string>();
  for (const m of source.matchAll(/[a-zA-Z0-9._/-]*juicebox[a-zA-Z0-9._/-]*\.wasm\b/gi)) {
    if (m[0]) wasmAssets.add(m[0]);
  }

  const juiceboxRealms = new Set<string>();
  for (const m of source.matchAll(
    /https:\/\/(?:realm-[a-z0-9-]+\.x\.com|[a-z0-9]+\.cloudfront\.net)\/?/gi,
  )) {
    if (m[0]) juiceboxRealms.add(m[0].endsWith("/") ? m[0] : `${m[0]}/`);
  }

  const grpcServices = new Set<string>();
  for (const m of source.matchAll(/\/([a-z][a-z0-9_]*\.[a-z0-9_.]+\.[A-Z][A-Za-z0-9_]*Service)/g)) {
    if (m[1]) grpcServices.add(m[1]);
  }

  const batchPaths = new Set<string>();
  for (const m of source.matchAll(/[`"'](\/xcalls\/[a-zA-Z0-9._/-]+)[`"']/g)) {
    if (m[1]) batchPaths.add(m[1]);
  }

  return {
    relayOps,
    kotlinApolloOps,
    wsUrls: [...wsUrls].sort(),
    wasmAssets: [...wasmAssets].sort(),
    juiceboxRealms: [...juiceboxRealms].sort(),
    grpcServices: [...grpcServices].sort(),
    batchPaths: [...batchPaths].sort(),
  };
}

/** Load a previously cached federated remote catalog from disk. */
export function loadFederatedCatalogFile(path: string): FederatedRemoteCatalog | null {
  const full = resolve(path);
  if (!existsSync(full)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(full, "utf8"));
    const rec = asRec(parsed);
    if (!rec || typeof rec.id !== "string" || !Array.isArray(rec.operations)) return null;
    return parsed as FederatedRemoteCatalog;
  } catch {
    return null;
  }
}

const SAFE_MANIFEST_ID_RE = /^[a-z0-9_-]{1,64}$/i;
const ALLOWED_MANIFEST_HOSTS = new Set<string>(["chat.x.com", "call.x.com", "abs.twimg.com"]);

function isTrustedManifestUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && ALLOWED_MANIFEST_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function resolveFederatedAssetUrl(rel: string, publicPath: string): string | null {
  try {
    const base = new URL(publicPath);
    const resolved = new URL(rel, base);
    if (resolved.protocol !== "https:" || resolved.origin !== base.origin) {
      return null;
    }
    return resolved.href;
  } catch {
    return null;
  }
}

/** Persist a federated remote catalog to disk atomically. */
export function saveFederatedCatalogFile(path: string, catalog: FederatedRemoteCatalog): string {
  const full = resolve(path);
  mkdirSync(dirname(full), { recursive: true });
  const tmp = `${full}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(catalog, null, 2), { mode: 0o600 });
  renameSync(tmp, full);
  return full;
}

async function fetchDefaultText(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Crawl a live Module Federation remote (`https://chat.x.com/embed-v1.json` or
 * `https://call.x.com/embed-v1.json`), discover its Relay & Kotlin Apollo operations,
 * Juicebox WASM/realms, WebSocket endpoints, and gRPC-Web services, and cache results.
 */
export async function discoverFederatedRemote(
  manifestUrl: string,
  options: DiscoverFederatedOptions = {},
): Promise<FederatedRemoteCatalog | null> {
  const fetchJson =
    options.fetchJson ??
    (async (url: string) => {
      const text = await fetchDefaultText(url);
      return text ? (JSON.parse(text) as unknown) : null;
    });
  const fetchText = options.fetchText ?? fetchDefaultText;

  const cacheDir = options.cacheDir ? resolve(options.cacheDir) : undefined;
  const guessId = manifestUrl.includes("call.") ? "xcalls" : "xchat";
  const cachePath = cacheDir ? join(cacheDir, `x-federated-${guessId}.json`) : undefined;

  if (!options.refresh && cachePath) {
    const cached = loadFederatedCatalogFile(cachePath);
    if (cached) {
      const age = Date.now() - Date.parse(cached.generatedAt);
      const maxAge = options.maxAgeMs ?? 86_400_000;
      if (!Number.isFinite(age) || age <= maxAge) {
        return cached;
      }
    }
  }

  if (!options.fetchJson && !isTrustedManifestUrl(manifestUrl)) {
    return null;
  }

  const manifestJson = await fetchJson(manifestUrl);
  const manifest = parseFederatedManifest(manifestJson, manifestUrl, {
    includeLocaleChunks: options.includeLocaleChunks,
  });
  if (!manifest) return null;
  if (!options.fetchText && !manifest.trustedCdn) {
    return null;
  }

  const operations = new Map<string, DiscoveredGraphQLOperation>();
  const wsUrls = new Set<string>();
  const wasmAssets = new Set<string>();
  const juiceboxRealms = new Set<string>();
  const grpcServices = new Set<string>();
  const batchPaths = new Set<string>();
  const queue = [...manifest.assetPaths];
  const seen = new Set<string>(queue);
  let scannedChunks = 0;

  // Also check lazy sub-chunks referenced from `isStringUnion` (e.g., `dm-core-*.js`).
  const concurrency = Math.max(1, Math.min(24, options.concurrency ?? 12));
  let inFlight = 0;
  const waiters: Array<() => void> = [];
  const wakeAll = (): void => {
    while (waiters.length > 0) waiters.pop()?.();
  };
  const nextChunk = async (): Promise<string | null> => {
    while (true) {
      if (queue.length > 0) {
        const item = queue.shift() ?? null;
        if (item !== null) {
          inFlight += 1;
          return item;
        }
      }
      if (inFlight === 0) return null;
      await new Promise<void>((resolveWaiter) => {
        waiters.push(resolveWaiter);
      });
    }
  };

  const worker = async (): Promise<void> => {
    while (true) {
      const rel = await nextChunk();
      if (!rel) return;
      try {
        const url = resolveFederatedAssetUrl(rel, manifest.publicPath);
        if (!url) continue;
        const src = await fetchText(url);
        if (!src) continue;
        scannedChunks += 1;

        const signals = parseFederatedChunkSignals(src, rel);
        for (const op of signals.relayOps) operations.set(op.name, op);
        for (const op of signals.kotlinApolloOps) {
          if (!operations.has(op.name)) operations.set(op.name, op);
        }
        for (const u of signals.wsUrls) wsUrls.add(u);
        for (const w of signals.wasmAssets) wasmAssets.add(w);
        for (const r of signals.juiceboxRealms) juiceboxRealms.add(r);
        for (const s of signals.grpcServices) grpcServices.add(s);
        for (const b of signals.batchPaths) batchPaths.add(b);

        let added = false;
        for (const m of src.matchAll(/["'`](\.\/[a-zA-Z0-9._-]+\.js)["'`]/g)) {
          const sub = m[1];
          if (!sub) continue;
          const normalized = `assets/${sub.slice(2)}`;
          if (!seen.has(normalized) && !LOCALE_CHUNK_RE.test(normalized) && seen.size < 500) {
            seen.add(normalized);
            queue.push(normalized);
            added = true;
          }
        }
        if (added) wakeAll();
      } finally {
        inFlight -= 1;
        if (queue.length === 0 && inFlight === 0) wakeAll();
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const catalog: FederatedRemoteCatalog = {
    generatedAt: new Date().toISOString(),
    id: manifest.id,
    name: manifest.name,
    manifestUrl,
    publicPath: manifest.publicPath,
    remoteEntry: manifest.remoteEntry,
    scannedChunks,
    operations: [...operations.values()].sort((a, b) => a.name.localeCompare(b.name)),
    wsUrls: [...wsUrls].sort(),
    wasmAssets: [...wasmAssets].sort(),
    juiceboxRealms: [...juiceboxRealms].sort(),
    grpcServices: [...grpcServices].sort(),
    batchPaths: [...batchPaths].sort(),
  };

  if (cacheDir) {
    const safeId = SAFE_MANIFEST_ID_RE.test(manifest.id) ? manifest.id : guessId;
    saveFederatedCatalogFile(join(cacheDir, `x-federated-${safeId}.json`), catalog);
    if (safeId !== guessId) {
      saveFederatedCatalogFile(join(cacheDir, `x-federated-${guessId}.json`), catalog);
    }
  }
  return catalog;
}
