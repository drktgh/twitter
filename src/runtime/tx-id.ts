import type { JsHandle, VirtualSession } from "@drktgh/virtual";
import { TwitterError } from "../errors.ts";
import {
  captureNetworkSnapshot,
  extractModuleSpecifiersFromAst,
  readAdaptiveBootState,
  resolveWithStrategies,
  type AdaptiveDiagnosticHandler,
  type NetworkLogSnapshot,
} from "./adaptive/index.ts";

/** Live `x-client-transaction-id` generator backed by X's dynamically loaded module. */
export interface TxIdGenerator extends AsyncDisposable {
  readonly moduleUrl: string;
  readonly resolvedBy?: string;
  generate(pathOrHost: string, method: string): Promise<string>;
  generateForUrl(url: string | URL, method: string): Promise<string>;
}

const TX_IMPORT_PATTERN =
  /=>import\([`"']([^`"']+)[`"']\)\.then\([A-Za-z_$][\w$]*=>[A-Za-z_$][\w$]*\.default\(\)\)/;

const TX_LOADER_HINT = /x-client-transaction-id|ondemand\.s|transaction-id/i;
const TX_DIRECT_EVIDENCE = /twitter-site-verification/;

function isJsUrl(url: string): boolean {
  return /\.js(?:[?#]|$)/i.test(url);
}

function looksLikeTxChunkSpecifier(spec: string): boolean {
  if (!isJsUrl(spec)) return false;
  return /ondemand|tx|transaction|^[./].*\.js/i.test(spec);
}

/**
 * Dynamically discover X's transaction-id module URL from the live session using
 * a tiered adaptable strategy chain (no hardcoded bundle hashes or CSS class names).
 */
export async function discoverTxIdModuleUrl(
  session: VirtualSession,
  options?: {
    readonly onDiagnostic?: AdaptiveDiagnosticHandler;
    readonly snapshot?: NetworkLogSnapshot;
  },
): Promise<string> {
  const snapshot = options?.snapshot ?? (await captureNetworkSnapshot(session));
  const resolution = await resolveWithStrategies<string>(
    "txIdModule",
    [
      {
        name: "adaptive-stack",
        async tryResolve() {
          const state = await readAdaptiveBootState(session);
          if (!state || state.txIdScriptUrls.length === 0) return null;
          for (const url of state.txIdScriptUrls) {
            if (!isJsUrl(url)) continue;
            const body = snapshot.byUrl.get(url);
            if (body && !/^\s*</.test(body) && TX_DIRECT_EVIDENCE.test(body)) return url;
          }
          for (const url of state.txIdScriptUrls) {
            if (isJsUrl(url)) return url;
          }
          return null;
        },
      },
      {
        name: "ast-dynamic-import",
        async tryResolve() {
          for (const entry of snapshot.entries) {
            const body = entry.responseBody;
            if (!body || !isJsUrl(entry.url) || /^\s*</.test(body)) continue;
            if (!TX_LOADER_HINT.test(body) && !TX_IMPORT_PATTERN.test(body)) continue;
            const { dynamicImports } = extractModuleSpecifiersFromAst(body);
            const candidates = dynamicImports.filter(looksLikeTxChunkSpecifier);
            for (const spec of candidates) {
              const idx = body.indexOf(spec);
              const windowSlice =
                idx >= 0 ? body.slice(Math.max(0, idx - 320), idx + spec.length + 320) : body;
              if (TX_LOADER_HINT.test(windowSlice) || /\.default\s*\(\s*\)/.test(windowSlice)) {
                return new URL(spec, entry.url).href;
              }
            }
          }
          return null;
        },
      },
      {
        name: "legacy-regex",
        async tryResolve() {
          const hits = await snapshot.grep(TX_IMPORT_PATTERN);
          for (const hit of hits) {
            const relPath = hit.captures[0];
            if (relPath && isJsUrl(relPath)) return new URL(relPath, hit.url).href;
          }
          return null;
        },
      },
      {
        name: "direct-verification-script",
        async tryResolve() {
          const hits = await snapshot.grep(TX_DIRECT_EVIDENCE);
          for (const hit of hits) {
            const body = hit.entry.responseBody ?? "";
            if (!isJsUrl(hit.url) || /^\s*</.test(body)) continue;
            const { dynamicImports } = extractModuleSpecifiersFromAst(body);
            for (const spec of dynamicImports) {
              if (!isJsUrl(spec)) continue;
              const idx = body.indexOf(spec);
              const windowSlice =
                idx >= 0 ? body.slice(Math.max(0, idx - 320), idx + spec.length + 320) : body;
              if (/\.default\s*\(\s*\)/.test(windowSlice)) {
                return new URL(spec, hit.url).href;
              }
            }
          }
          return null;
        },
      },
    ],
    {
      errorCode: "TX_ID_MODULE_NOT_FOUND",
      ...(options?.onDiagnostic ? { onDiagnostic: options.onDiagnostic } : {}),
    },
  );
  return resolution.value;
}

async function ensureVerificationMetaAndSvgs(
  session: VirtualSession,
  getSnapshot: () => Promise<NetworkLogSnapshot>,
): Promise<number> {
  // Fast single-RPC check when both verification <meta> and loading-x-anim-* SVGs are already in DOM.
  const domState = await session.eval<{ readonly hasMeta: boolean; readonly animCount: number }>(
    `(() => ({
      hasMeta: Boolean(document.querySelector('meta[name="twitter-site-verification"]')?.getAttribute("content")),
      animCount: document.querySelectorAll('svg[id^="loading-x-anim-"]').length,
    }))()`,
  );
  if (domState.hasMeta && domState.animCount > 0) {
    return domState.animCount;
  }

  const adaptive = await readAdaptiveBootState(session);

  // Restore <meta name="twitter-site-verification"> if hydration removed or mutated <head>.
  if (!domState.hasMeta) {
    let metaContent = adaptive?.verificationMetaContent ?? null;
    if (!metaContent) {
      const snapshot = await getSnapshot();
      const metaHits = await snapshot.grep(
        /<meta[^>]*name=["']twitter-site-verification["'][^>]*content=["']([^"']+)["']/i,
      );
      metaContent = metaHits[0]?.captures[0] ?? null;
    }
    if (metaContent) {
      await session.eval(`(() => {
        const meta = document.createElement("meta");
        meta.setAttribute("name", "twitter-site-verification");
        meta.setAttribute("content", ${JSON.stringify(metaContent)});
        (document.head || document.documentElement).appendChild(meta);
      })()`);
    }
  }

  let animCount = domState.animCount;
  if (animCount > 0) return animCount;

  // Prefer pre-hydration DOM snapshot captured before React stripped the splash SVGs.
  if (adaptive && adaptive.animSvgs.length > 0) {
    const html = adaptive.animSvgs.map((s) => s.html).join("");
    await session.eval(`(() => {
      const host = document.getElementById("loading-x-anim-svgs") ?? document.body;
      if (host) host.insertAdjacentHTML("beforeend", ${JSON.stringify(html)});
    })()`);
    animCount = await session.eval<number>(
      "document.querySelectorAll('svg[id^=\"loading-x-anim-\"]').length",
    );
    if (animCount > 0) return animCount;
  }

  // Fallback: recover exact SSR SVGs from captured HTML responses.
  const snapshot = await getSnapshot();
  const svgHits = await snapshot.grep(/<svg[^>]*id="loading-x-anim-\d+"[^>]*>[\s\S]*?<\/svg>/g);
  const byId = new Map<string, string>();
  for (const hit of svgHits) {
    const svg = hit.match;
    if (!svg) continue;
    const idMatch = /id="(loading-x-anim-\d+)"/.exec(svg);
    const id = idMatch?.[1];
    if (id && !byId.has(id)) byId.set(id, svg);
  }
  if (byId.size > 0) {
    const html = [...byId.values()].join("");
    await session.eval(`(() => {
      const host = document.getElementById("loading-x-anim-svgs") ?? document.body;
      if (host) host.insertAdjacentHTML("beforeend", ${JSON.stringify(html)});
    })()`);
    animCount = await session.eval<number>(
      "document.querySelectorAll('svg[id^=\"loading-x-anim-\"]').length",
    );
  }

  return animCount;
}

/**
 * Instantiate a live `x-client-transaction-id` generator inside `session`.
 * Automatically restores `<meta name="twitter-site-verification">` and
 * `<svg id="loading-x-anim-*">` if SPA hydration stripped them during `goto()`.
 */
export async function createTxIdGenerator(
  session: VirtualSession,
  options?: {
    readonly onDiagnostic?: AdaptiveDiagnosticHandler;
    readonly snapshot?: NetworkLogSnapshot;
    readonly cachedModuleUrl?: string;
  },
): Promise<TxIdGenerator> {
  let cachedSnap: NetworkLogSnapshot | null = options?.snapshot ?? null;
  const getSnapshot = async (): Promise<NetworkLogSnapshot> => {
    if (!cachedSnap) cachedSnap = await captureNetworkSnapshot(session);
    return cachedSnap;
  };
  const animCount = await ensureVerificationMetaAndSvgs(session, getSnapshot);
  if (animCount === 0) {
    throw new TwitterError(
      "Cannot initialize transaction-id generator: loading-x-anim-* SVGs are absent",
      "TX_ID_DOM_MISSING",
    );
  }

  let moduleUrl: string | null = null;
  let handle: JsHandle | null = null;
  if (options?.cachedModuleUrl && isJsUrl(options.cachedModuleUrl)) {
    try {
      handle = await session.importModule(options.cachedModuleUrl, {
        invokeFactory: true,
        advanceClock: false,
      });
      moduleUrl = options.cachedModuleUrl;
    } catch {
      handle = null;
      moduleUrl = null;
    }
  }
  if (!handle || !moduleUrl) {
    moduleUrl = await discoverTxIdModuleUrl(session, { ...options, snapshot: await getSnapshot() });
    if (!isJsUrl(moduleUrl)) {
      throw new TwitterError(
        `Resolved transaction-id module is not a JavaScript chunk: ${moduleUrl}`,
        "TX_ID_MODULE_NOT_FOUND",
      );
    }
    handle = await session.importModule(moduleUrl, {
      invokeFactory: true,
      advanceClock: false,
    });
  }
  // Prime cached keyframe/verification closures before SPA hydration removes the SVGs.
  try {
    await handle.callAsync<string>("call", [null, "/", "GET"], { advanceClock: false });
  } catch (err) {
    await handle.dispose().catch(() => {});
    throw err;
  }

  return {
    moduleUrl,
    generate(pathOrHost: string, method: string): Promise<string> {
      return handle.callAsync<string>("call", [null, pathOrHost, method.toUpperCase()], {
        advanceClock: false,
      });
    },
    generateForUrl(rawUrl: string | URL, method: string): Promise<string> {
      const parsed = rawUrl instanceof URL ? rawUrl : new URL(rawUrl);
      if (parsed.hostname === "jf.x.com" || parsed.hostname.endsWith(".jf.x.com")) {
        return handle.callAsync<string>("call", [null, "jf", "PATCH"], { advanceClock: false });
      }
      return handle.callAsync<string>("call", [null, parsed.pathname, method.toUpperCase()], {
        advanceClock: false,
      });
    },
    async [Symbol.asyncDispose](): Promise<void> {
      await handle.dispose();
    },
  };
}
