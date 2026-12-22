import { createVirtual } from "@drktgh/virtual";
import { readFileSync, writeFileSync } from "node:fs";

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
    .join(",")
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
const origin = "https://castle-probe.test";
const sdkUrl = `${origin}/castle-debug.js`;
const preset = (process.env.BROWSER_PRESET ?? "linux-chrome") as any;
const outPath = process.env.OUT_PATH ?? "/home/drktgh/github/drktgh/twitter/tmp/arr17-virtual-mapcheck.json";

const session = await createVirtual({
  browser: preset,
  profile: "stealth",
  origin,
  defaultNetworkMode: "block",
  seed: 42,
  clockStartMs: 1760000000000,
  bridgeBinaryPath: "/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge",
  profileOverrides: {
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36",
    platform: "Linux x86_64",
    timezone: "UTC",
    timezoneOffsetMinutes: 0,
    hardwareConcurrency: 8,
    deviceMemoryGb: 8,
    innerWidth: 1440,
    innerHeight: 900,
    outerWidth: 1440,
    outerHeight: 900,
    screenWidth: 1920,
    screenHeight: 1080,
    availWidth: 1920,
    availHeight: 1040,
    availLeft: 0,
    availTop: 0,
    devicePixelRatio: 1,
    webglVendor: "Google Inc. (Google)",
    webglRenderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
  },
});

try {
  await session.loadHtml(
    "<!doctype html><html><head><title>Login</title></head><body><div id=root></div></body></html>",
    `${origin}/i/flow/login`,
  );
  await session.loadScript(sdkSrc, sdkUrl, false);
  const env = await session.fn(() => {
    const nav: any = navigator;
    const gl = document.createElement("canvas").getContext("webgl");
    let glInfo: any = null;
    if (gl) {
      const dbgExt = gl.getExtension("WEBGL_debug_renderer_info");
      glInfo = {
        vendor: dbgExt ? gl.getParameter(dbgExt.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbgExt ? gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      };
    }
    return {
      ua: navigator.userAgent,
      platform: nav.platform,
      language: navigator.language,
      languages: navigator.languages,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      maxTouchPoints: nav.maxTouchPoints,
      screen: { w: screen.width, h: screen.height, aw: screen.availWidth, ah: screen.availHeight, at: screen.availTop, al: screen.availLeft },
      inner: { w: innerWidth, h: innerHeight },
      outer: { w: outerWidth, h: outerHeight },
      dpr: devicePixelRatio,
      gl: glInfo,
      uaData: nav.userAgentData && nav.userAgentData.toJSON ? nav.userAgentData.toJSON() : null,
      webdriver: nav.webdriver,
      secureContext: isSecureContext,
      protocol: location.protocol,
      host: location.host,
      port: location.port,
      currentScript: document.currentScript,
      title: document.title,
      historyLength: history.length,
      navChain: (() => { const out: any[] = []; let cur: any = navigator; do { out.push(Object.getOwnPropertyNames(cur)); cur = Object.getPrototypeOf(cur); } while (cur); return out; })(),
    };
  });
  const cfg = await session.fn(() => {
    try {
      (window as any).__castleSdk.configure({ pk: "pk_local_probe" });
      return "configured";
    } catch (e: any) {
      return "cfgErr:" + String(e?.message ?? e).slice(0, 200);
    }
  });
  await session.clock.advance(16);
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
    try {
      out.arr17 = Array.from(d.arr17 as any[]);
    } catch (e: any) {
      out.arr17Err = String(e?.message ?? e);
    }
    try {
      out.a$ = JSON.parse(JSON.stringify(d.a$));
    } catch (e: any) {
      out.a$Err = String(e?.message ?? e);
    }
    try { out._B = String(d._B()); } catch (e: any) { out._B = "ERR:" + e?.message; }
    try { out.hB = String(d.hB()); } catch (e: any) { out.hB = "ERR:" + e?.message; }
    try { out.gB = String(d.gB()); } catch (e: any) { out.gB = "ERR:" + e?.message; }
    try { out.li = JSON.parse(JSON.stringify(d.li())); } catch (e: any) { out.li = "ERR:" + e?.message; }
    try { out.Gie = JSON.parse(JSON.stringify(d.Gie())); } catch (e: any) { out.Gie = "ERR:" + e?.message; }
    try { out.fI = d.fI; } catch {}
    const e = w.__bzArg;
    try {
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
    try { out.gzResult = JSON.parse(JSON.stringify(w.__gzResult)); } catch { out.gzResult = null; }
    return out;
  }, [], { maxWaitMs: 60000 });
  const result = { env, cfg, info };
  writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    outPath,
    env,
    cfg,
    tokenLen: info.tokenLen,
    tokenErr: info.tokenErr,
    arr17len: info.arr17?.length,
    slots: info.arr17 ? Object.fromEntries([3, 23, 44, 54, 80, 106, 249, 257, 404, 415, 474, 549, 688].map((i) => [i, info.arr17[i]])) : null,
    _B: info._B,
    hB: info.hB,
    gB: info.gB,
    cse: info.cse,
    sse: info.sse,
    ose: info.ose,
    PB: info.PB,
    tue: info.tue,
    Yle: info.Yle,
    Kce: info.Kce,
    Lse: info.Lse,
    Yie: info.Yie,
    gzResult: info.gzResult,
  }, null, 2));
} finally {
  await session.close();
}
