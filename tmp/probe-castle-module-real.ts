import { readFileSync } from "node:fs";
import { chromium } from "/home/drktgh/old/pw/node_modules/playwright/index.mjs";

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
const origin = "https://castle-probe.test";
const html = `<!doctype html><html><head><title>Login</title></head><body><div id="root"></div><script type="module">window.__importDone=false;import('/castle-debug.js').then(()=>{window.__importDone=true})</script></body></html>`;

async function run(label: string, launchArgs: string[]) {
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
      const summarize = (v: any, depth = 0): any => {
        if (v === null || v === undefined) return v;
        const t = typeof v;
        if (t === "string") return v.length > 200 ? v.slice(0, 200) + "...<len=" + v.length + ">" : v;
        if (t === "number" || t === "boolean") return v;
        if (t === "function") return "[fn len=" + v.length + "]";
        if (depth > 5) return Object.prototype.toString.call(v);
        if (Array.isArray(v)) return { arrLen: v.length, items: v.slice(0, 16).map((x) => summarize(x, depth + 1)) };
        try {
          const obj: any = {};
          const keys = Object.keys(v).slice(0, 16);
          for (const k of keys) obj[k] = summarize(v[k], depth + 1);
          return { objKeys: Object.keys(v).length, obj };
        } catch {
          return String(v).slice(0, 200);
        }
      };
      out.ua = navigator.userAgent;
      out.webdriver = navigator.webdriver;
      out.secureContext = w.isSecureContext;
      out.protocol = location.protocol;
      out.host = location.host;
      out.port = location.port;
      out.currentScript = document.currentScript;
      const uaData = (navigator as any).userAgentData;
      out.uaData = uaData ? JSON.stringify(uaData.toJSON ? uaData.toJSON() : uaData) : null;
      out.sharedWorker = typeof (w as any).SharedWorker;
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
      return out;
    });
    return { label, errors, info };
  } finally {
    await browser.close();
  }
}

try {
  const results = [];
  results.push(await run("module-https-default", []));
  results.push(await run("module-https-no-automation", ["--disable-blink-features=AutomationControlled"]));
  console.log(JSON.stringify(results, null, 2));
} catch (e: any) {
  console.log("FATAL", String(e?.stack ?? e).slice(0, 1200));
}
