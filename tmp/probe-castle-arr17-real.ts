import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "/home/drktgh/old/pw/node_modules/playwright/index.mjs";

const rawPath = "/mnt/c/Users/faiq Ahmad Nashshar/Downloads/castle-sdk-db7df1b73-cddbb1d2f3f75.js";
const debugNames = [
  "gB", "hB", "_B", "qi", "Ji", "TZ", "a$", "FB", "qse", "Ore", "Jz", "Nz",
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
const html = `<!doctype html><html><head><title>Login</title></head><body><div id="root"></div><script type="module">window.__importDone=false;import('/castle-debug.js').then(()=>{window.__importDone=true})</script></body></html>`;

async function run(label: string, launchArgs: string[], outPath: string) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: "/home/drktgh/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome",
    args: ["--no-sandbox", ...launchArgs],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      screen: { width: 1920, height: 1080 },
      ignoreHTTPSErrors: true,
      timezoneId: "UTC",
    });
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "castle-probe.test") return route.abort();
      if (url.pathname === "/castle-debug.js") {
        return route.fulfill({ status: 200, contentType: "application/javascript", body: sdkSrc });
      }
      if (url.pathname === "/i/flow/login") {
        return route.fulfill({ status: 200, contentType: "text/html", body: html });
      }
      return route.fulfill({ status: 404, contentType: "text/plain", body: "not found" });
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 300)));
    await page.goto(`${origin}/i/flow/login`, { waitUntil: "load" });
    await page.waitForFunction(() => (window as any).__importDone === true || (window as any).__castleSdk, null, { timeout: 15000 });
    const env = await page.evaluate(() => {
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
      };
    });
    await page.evaluate(() => {
      (window as any).__castleSdk.configure({ pk: "pk_local_probe" });
    });
    const info = await page.evaluate(async () => {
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
      try { out.fI = JSON.parse(JSON.stringify(d.fI)); } catch (e: any) { out.fI = "ERR:" + e?.message; }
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
    });
    const result = { label, errors, env, info };
    writeFileSync(outPath, JSON.stringify(result, null, 2));
    return {
      label,
      outPath,
      errors,
      env,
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
    };
  } finally {
    await browser.close();
  }
}

try {
  const results = [];
  results.push(await run("module-https-default", [], "/home/drktgh/github/drktgh/twitter/tmp/arr17-real-module-default.json"));
  results.push(await run("module-https-no-automation", ["--disable-blink-features=AutomationControlled"], "/home/drktgh/github/drktgh/twitter/tmp/arr17-real-module-noauto.json"));
  console.log(JSON.stringify(results, null, 2));
} catch (e: any) {
  console.log("FATAL", String(e?.stack ?? e).slice(0, 1200));
}
