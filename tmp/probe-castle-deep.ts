import { createVirtual } from "@drktgh/virtual";
import { readFileSync } from "node:fs";

const rawPath = "/mnt/c/Users/faiq Ahmad Nashshar/Downloads/castle-sdk-db7df1b73-cddbb1d2f3f75.js";

const debugNames = [
  "gB", "hB", "_B", "qi", "Ji", "TZ", "a$", "arr17", "FB", "qse", "Ore", "Jz", "Nz",
  "Dz", "Tz", "Xue", "Voe", "Doe", "cae", "_ie", "xre", "Une", "_te", "Eee",
  "vie", "Zle", "Ele", "Sne", "Qoe", "Cie", "fie", "Ise", "Mse", "gse",
  "Gae", "kae", "Rie", "Cte", "Wz", "Bne", "Yne", "Vse", "Cce", "sce", "Qce",
  "Qae", "Loe", "wre", "Xee", "Jee", "Aee", "zre", "une", "nne", "foe",
  "xae", "Yie", "PB", "tue", "Yle", "Kce", "Lse", "Ms", "li", "Gie", "fI",
  "cse", "sse", "ose", "Wte", "gz", "qa", "ure",
];

function buildSdk(): string {
  let s = readFileSync(rawPath, "utf8");
  s = s.slice(s.indexOf("var t=e("));
  const marker = "window[c3](`compassneedscalibration`,function(){K$[E][jy][j][V]+=F})";
  const idx = s.indexOf(marker);
  if (idx < 0) throw new Error("no tail marker");
  const props = debugNames
    .map((n) => `get ${n}(){try{return typeof ${n}==="undefined"?undefined:${n}}catch(e){return undefined}}`)
     + ",get arr17(){try{return $}catch(e){return undefined}}";
  const dbg = marker + `;globalThis.__castleDbg={${props}};`;
  s = s.slice(0, idx) + dbg + s.slice(idx + marker.length);
  const bzCall = "bz()[hv](e=>{";
  if (s.split(bzCall).length !== 2) throw new Error("bz callback marker not unique");
  s = s.replace(bzCall, bzCall + "globalThis.__bzArg=e;");
  const wteCall = "$[A9]=Wte(e)";
  if (s.split(wteCall).length !== 2) throw new Error("Wte call marker not unique");
  s = s.replace(wteCall, "$[A9]=(globalThis.__gzResult=e,Wte(e))");
  s = s.replace(/export default t\(\);\s*$/, "window.__castleSdk=t();");
  const helper = "var e=function(fn){var done=false,exp;return function(){if(!done){var m={exports:{}};fn(m.exports,m,m.exports);exp=m.exports;done=true;}return exp;};};";
  return helper + s;
}

const sdkSrc = buildSdk();
const origin = "https://example.com";
const sdkUrl = "https://example.com/castle-debug.js";

async function run(label: string, patchedCurrentScript: boolean) {
  const session = await createVirtual({
    browser: "chrome-desktop",
    profile: "stealth",
    origin,
    defaultNetworkMode: "block",
    seed: 42,
    clockStartMs: 1760000000000,
    bridgeBinaryPath: "/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge",
  });
  try {
    await session.loadHtml(
      "<!doctype html><html><head></head><body><div id=root></div></body></html>",
      `${origin}/i/flow/login`,
    );
    if (patchedCurrentScript) {
      const patch = await session.fn((url: string) => {
        const proto = Object.getOwnPropertyDescriptor(Document.prototype, "currentScript");
        const own = Object.getOwnPropertyDescriptor(document, "currentScript");
        const info = {
          proto: proto && {
            configurable: proto.configurable,
            enumerable: proto.enumerable,
            hasGet: typeof proto.get === "function",
            hasSet: typeof proto.set === "function",
            writable: "writable" in proto ? proto.writable : null,
            value: "value" in proto ? proto.value : null,
          },
          own: own && {
            configurable: own.configurable,
            enumerable: own.enumerable,
            hasGet: typeof own.get === "function",
            hasSet: typeof own.set === "function",
            writable: "writable" in own ? own.writable : null,
            value: "value" in own ? own.value : null,
          },
          initial: document.currentScript,
        };
        (globalThis as any).__csInfo = info;
        (globalThis as any).__fakeScript = { src: url, async: true, defer: false };
        try {
          Object.defineProperty(document, "currentScript", {
            configurable: true,
            enumerable: true,
            get() {
              return (globalThis as any).__fakeScript;
            },
          });
        } catch (e: any) {
          (globalThis as any).__csPatchErr = String(e?.message ?? e);
          try {
            (document as any).currentScript = (globalThis as any).__fakeScript;
          } catch (e2: any) {
            (globalThis as any).__csPatchErr += " | set:" + String(e2?.message ?? e2);
          }
        }
        return {
          info,
          patchErr: (globalThis as any).__csPatchErr ?? null,
          now: document.currentScript && document.currentScript.src,
        };
      }, [sdkUrl]);
      console.log(`[${label}] currentScript patch test:`, JSON.stringify(patch));
    }
    await session.loadScript(sdkSrc, sdkUrl, false);
    if (patchedCurrentScript) {
      await session.fn(() => {
        try {
          delete (document as any).currentScript;
        } catch {}
        (globalThis as any).__fakeScript = null;
      });
    }
    const pre = await session.fn(() => {
      const w = window as any;
      const d = w.__castleDbg;
      const uaData = (navigator as any).userAgentData;
      return {
        hasDbg: Boolean(d),
        currentScript: document.currentScript,
        a$: JSON.stringify(d?.a$),
        _B: (() => { try { return String(d._B()); } catch (e: any) { return "ERR:" + e?.message; } })(),
        hB: (() => { try { return String(d.hB()); } catch (e: any) { return "ERR:" + e?.message; } })(),
        gB: (() => { try { return String(d.gB()); } catch (e: any) { return "ERR:" + e?.message; } })(),
        ua: navigator.userAgent,
        uaData: uaData ? JSON.stringify(uaData.toJSON ? uaData.toJSON() : uaData) : null,
        secureContext: (window as any).isSecureContext,
        protocol: location.protocol,
        host: location.host,
        port: location.port,
        href: location.href,
        sharedWorker: typeof (window as any).SharedWorker,
      };
    });
    console.log(`[${label}] PRE:`, JSON.stringify(pre));
    const cfg = await session.fn(() => {
      try {
        (window as any).__castleSdk.configure({ pk: "pk_local_probe" });
        return "configured";
      } catch (e: any) {
        return "cfgErr:" + String(e?.message ?? e).slice(0, 200);
      }
    });
    console.log(`[${label}] CFG:`, cfg);
    await session.clock.advance(1000);
    const info = await session.fnAsync(async () => {
      const w = window as any;
      const d = w.__castleDbg;
      const out: any = {};
      try {
        const token = await w.__castleSdk.createRequestToken();
        out.tokenLen = typeof token === "string" ? token.length : null;
      } catch (e: any) {
        out.tokenErr = String(e?.message ?? e).slice(0, 300);
      }
      const summarize = (v: any, depth = 0): any => {
        if (v === null || v === undefined) return v;
        const t = typeof v;
        if (t === "string") return v.length > 200 ? v.slice(0, 200) + "...<len=" + v.length + ">" : v;
        if (t === "number" || t === "boolean") return v;
        if (t === "function") return "[fn len=" + v.length + "]";
        if (depth > 5) return Object.prototype.toString.call(v);
        if (Array.isArray(v)) {
          return { arrLen: v.length, items: v.slice(0, 16).map((x) => summarize(x, depth + 1)) };
        }
        try {
          const obj: any = {};
          const keys = Object.keys(v).slice(0, 16);
          for (const k of keys) obj[k] = summarize(v[k], depth + 1);
          return { objKeys: Object.keys(v).length, obj };
        } catch {
          return String(v).slice(0, 200);
        }
      };
      const e = w.__bzArg;
      out.hasBzArg = e !== undefined;
      out.bzArg = summarize(e);
      try {
        out.e1105 = summarize(e?.[1]?.[1]?.[0]?.[5]);
        out.qa1105 = summarize(d.qa(e?.[1]?.[1]?.[0]?.[5]));
        out.cse = String(d.cse(e));
        out.sse = String(d.sse(e));
        out.ose = String(d.ose(e));
        out.PB = d.PB(e);
        out.tue = d.tue(e);
        out.Yle = d.Yle(e);
        out.Kce = d.Kce(e);
        out.Lse = d.Lse(e);
        out.Yie = d.Yie(e);
      } catch (err: any) {
        out.evalErr = String(err?.message ?? err).slice(0, 300);
      }
      out.gzResult = w.__gzResult === undefined ? null : summarize(w.__gzResult);
      out.msPort = (() => { try { return d.Ms((x: any) => x.port); } catch (e: any) { return "ERR:" + e?.message; } })();
      out.msHref = (() => { try { return d.Ms((x: any) => x.href); } catch (e: any) { return "ERR:" + e?.message; } })();
      out.li = (() => { try { return summarize(d.li()); } catch (e: any) { return "ERR:" + e?.message; } })();
      const a = d.arr17;
      out.arr17len = a?.length;
      out.slots = {};
      for (const i of [23, 249, 257, 404, 415, 474, 549, 688]) out.slots[i] = summarize(a?.[i]);
      out.a$ = (() => { try { return JSON.stringify(d.a$); } catch (e: any) { return "ERR:" + e?.message; } })();
      out._B = (() => { try { return String(d._B()); } catch (e: any) { return "ERR:" + e?.message; } })();
      out.hB = (() => { try { return String(d.hB()); } catch (e: any) { return "ERR:" + e?.message; } })();
      out.gB = (() => { try { return String(d.gB()); } catch (e: any) { return "ERR:" + e?.message; } })();
      out.currentScript = document.currentScript;
      return out;
    }, [], { maxWaitMs: 60000 });
    console.log(`[${label}] INFO:`, JSON.stringify(info, null, 2));
  } finally {
    await session.close();
  }
}

try {
  await run("unpatched", false);
  await run("patched-currentScript", true);
} catch (e: any) {
  console.log("FATAL", String(e?.stack ?? e).slice(0, 1200));
}
