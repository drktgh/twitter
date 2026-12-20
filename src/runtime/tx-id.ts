import type { JsHandle, VirtualSession } from "@drktgh/virtual";
import { TwitterError } from "../errors.ts";

/** Live `x-client-transaction-id` generator backed by X's dynamically loaded module. */
export interface TxIdGenerator extends AsyncDisposable {
  readonly moduleUrl: string;
  generate(pathOrHost: string, method: string): Promise<string>;
  generateForUrl(url: string | URL, method: string): Promise<string>;
}

const TX_IMPORT_PATTERN =
  /=>import\([`"']([^`"']+)[`"']\)\.then\([A-Za-z_$][\w$]*=>[A-Za-z_$][\w$]*\.default\(\)\)/;

/**
 * Dynamically discover X's transaction-id module URL from scripts loaded by the page
 * without hardcoding any bundle hash.
 */
export async function discoverTxIdModuleUrl(session: VirtualSession): Promise<string> {
  const hits = await session.network.grep(TX_IMPORT_PATTERN);
  for (const hit of hits) {
    const relPath = hit.captures[0];
    if (!relPath) continue;
    return new URL(relPath, hit.url).href;
  }
  const direct = await session.network.findScript(/twitter-site-verification|r-2rnpeo/);
  if (direct) return direct.url;
  throw new TwitterError(
    "Could not dynamically locate X's transaction-id module in loaded scripts",
    "TX_ID_MODULE_NOT_FOUND",
  );
}

/**
 * Instantiate a live `x-client-transaction-id` generator inside `session`.
 * Must run while X's initial `<svg id="loading-x-anim-*">` and
 * `<meta name="twitter-site-verification">` elements are present in the DOM.
 */
export async function createTxIdGenerator(session: VirtualSession): Promise<TxIdGenerator> {
  let animCount = await session.eval<number>(
    'document.querySelectorAll(\'svg[id^="loading-x-anim-"]\').length',
  );
  if (animCount === 0) {
    // Logged-out x.com SPA hydration strips `loading-x-anim-*` SVGs during goto();
    // recover the exact SSR SVGs from the captured HTML response before initializing.
    const svgHits = await session.network.grep(
      /<svg[^>]*id="loading-x-anim-\d+"[^>]*>[\s\S]*?<\/svg>/g,
    );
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
        'document.querySelectorAll(\'svg[id^="loading-x-anim-"]\').length',
      );
    }
  }
  if (animCount === 0) {
    throw new TwitterError(
      "Cannot initialize transaction-id generator: loading-x-anim-* SVGs are absent",
      "TX_ID_DOM_MISSING",
    );
  }

  const moduleUrl = await discoverTxIdModuleUrl(session);
  const handle: JsHandle = await session.importModule(moduleUrl, { invokeFactory: true });
  // Prime cached keyframe/verification closures before SPA hydration removes the SVGs.
  await handle.callAsync<string>("call", [null, "/", "GET"]);

  return {
    moduleUrl,
    generate(pathOrHost: string, method: string): Promise<string> {
      return handle.callAsync<string>("call", [null, pathOrHost, method.toUpperCase()]);
    },
    generateForUrl(rawUrl: string | URL, method: string): Promise<string> {
      const parsed = rawUrl instanceof URL ? rawUrl : new URL(rawUrl);
      if (parsed.hostname === "jf.x.com" || parsed.hostname.endsWith(".jf.x.com")) {
        return handle.callAsync<string>("call", [null, "jf", "PATCH"]);
      }
      return handle.callAsync<string>("call", [null, parsed.pathname, method.toUpperCase()]);
    },
    async [Symbol.asyncDispose](): Promise<void> {
      await handle.dispose();
    },
  };
}
