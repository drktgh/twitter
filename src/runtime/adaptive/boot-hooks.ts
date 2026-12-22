import type { VirtualSession } from "@drktgh/virtual";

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

