import { readFileSync } from "node:fs";
import { chromium } from "/home/drktgh/old/pw/node_modules/playwright/index.mjs";

const rawPath = "/mnt/c/Users/faiq Ahmad Nashshar/Downloads/castle-sdk-db7df1b73-cddbb1d2f3f75.js";
function buildSdk(): string {
  let s = readFileSync(rawPath, "utf8");
  s = s.slice(s.indexOf("var t=e("));
  const marker = 'window[c3](`compassneedscalibration`,function(){K$[E][jy][j][V]+=F})';
  const idx = s.indexOf(marker);
  if (idx < 0) throw new Error("no tail marker");
  const dbg = marker + ';globalThis.__castleDbg={get gB(){return gB},get hB(){return hB},get _B(){return _B},get qi(){return qi},get Ji(){return Ji},get TZ(){return TZ},get a$(){return a$},get FB(){return FB},get vr(){return vr},get _r(){return _r},get arr17(){return $}};';
  s = s.slice(0, idx) + dbg + s.slice(idx + marker.length);
  s = s.replace(/export default t\(\);\s*$/, "window.__castleSdk=t();");
  const helper = 'var e=function(fn){var done=false,exp;return function(){if(!done){var m={exports:{}};fn(m.exports,m,m.exports);exp=m.exports;done=true;}return exp;};};';
  return helper + s;
}

const sdkSrc = buildSdk();
let server: ReturnType<typeof Bun.serve>;
server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/castle-debug.js") {
      return new Response(sdkSrc, { headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
    }
    if (url.pathname === "/i/flow/login") {
      return new Response('<!doctype html><html><head><title>Login</title></head><body><div id="root"></div><script src="/castle-debug.js"></script></body></html>', {
        headers: { "content-type": "text/html", "cache-control": "no-store" },
      });
    }
    return new Response("not found", { status: 404 });
  },
});
const origin = `http://127.0.0.1:${server.port}`;

async function run(label: string, launchArgs: string[]) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: "/home/drktgh/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome",
    args: ["--no-sandbox", ...launchArgs],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, screen: { width: 1920, height: 1080 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 200)));
    await page.goto(`${origin}/i/flow/login`, { waitUntil: "load" });
    await page.evaluate(() => {
      const w = window as any;
      w.__castleSdk.configure({ pk: "pk_local_probe" });
    });
    const info = await page.evaluate(async () => {
      const w = window as any;
      const out: any = {};
      const d = w.__castleDbg;
      out.ua = navigator.userAgent;
      out.webdriver = navigator.webdriver;
      out.cpuPerformance = "cpuPerformance" in navigator;
      out.styleMedia = typeof w.styleMedia;
      out.currentScript = document.currentScript === null ? null : true;
      out.b = (() => { try { return String(d._B()); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.gb = (() => { try { return String(d.gB()); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.hb = (() => { try { return String(d.hB()); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.a$ = (() => { try { return JSON.stringify(d.a$); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      try {
        const token = await w.__castleSdk.createRequestToken();
        out.tokenType = typeof token;
        out.tokenLen = typeof token === "string" ? token.length : null;
      } catch (e: any) { out.tokenErr = String(e?.message ?? e).slice(0, 300); }
      const a = d.arr17;
      out.arr17len = a?.length;
      out.arr17 = Array.from({ length: a?.length || 0 }, (_, i) => {
        let v = a[i];
        if (typeof v === "string" && v.length > 250) v = v.slice(0, 250) + "...<len=" + v.length + ">";
        if (v && typeof v === "object") { try { v = Object.prototype.toString.call(v) + ":" + JSON.stringify(v).slice(0, 160); } catch { v = "object"; } }
        return v;
      });
      return out;
    });
    return { label, errors, info };
  } finally {
    await browser.close();
  }
}

try {
  const results = [];
  results.push(await run("headless-default", []));
  results.push(await run("headless-no-automation", ["--disable-blink-features=AutomationControlled"]));
  console.log(JSON.stringify(results, null, 2));
} finally {
  server.stop(true);
}
