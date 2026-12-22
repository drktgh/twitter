import { createVirtual } from "@drktgh/virtual";
import { readFileSync } from "node:fs";

const rawPath = "/mnt/c/Users/faiq Ahmad Nashshar/Downloads/castle-sdk-db7df1b73-cddbb1d2f3f75.js";
let s = readFileSync(rawPath, "utf8");
s = s.slice(s.indexOf("var t=e("));
const marker = 'window[c3](`compassneedscalibration`,function(){K$[E][jy][j][V]+=F})';
const idx = s.indexOf(marker);
if (idx < 0) throw new Error("no tail marker");
const dbg = marker + ';globalThis.__castleDbg={get gB(){return gB},get hB(){return hB},get _B(){return _B},get qi(){return qi},get Ji(){return Ji},get TZ(){return TZ},get a$(){return a$},get FB(){return FB},get vr(){return vr},get _r(){return _r},get arr17(){return $}};';
s = s.slice(0, idx) + dbg + s.slice(idx + marker.length);
s = s.replace(/export default t\(\);\s*$/, "window.__castleSdk=t();");
const helper = 'var e=function(fn){var done=false,exp;return function(){if(!done){var m={exports:{}};fn(m.exports,m,m.exports);exp=m.exports;done=true;}return exp;};};';
const src = helper + s;

const session = await createVirtual({
  browser: "chrome-desktop",
  profile: "stealth",
  origin: "https://example.com",
  defaultNetworkMode: "block",
  seed: 42,
  clockStartMs: 1760000000000,
  bridgeBinaryPath: "/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge",
});
try {
  await session.loadHtml("<!doctype html><html><head></head><body><div id=root></div></body></html>", "https://example.com/i/flow/login");
  try {
    await session.loadScript(src, "https://example.com/castle-debug.js", false);
    console.log("loaded ok");
  } catch (e: any) {
    console.log("load error", String(e?.message ?? e).slice(0,500));
  }
  const info = await session.fn(() => {
    const w = window as any;
    const d = w.__castleDbg;
    if (!d) return { hasDbg: false, sdk: typeof w.__castleSdk };
    const out: any = {};
    out.hasDbg = true;
    out.sdkType = typeof w.__castleSdk;
    try {
      out.tz1Type = Array.isArray(d.TZ?.[0]?.[1]) ? "array" : typeof d.TZ?.[0]?.[1];
      out.tz1Len = d.TZ?.[0]?.[1]?.length;
      out.tz0Keys = d.TZ?.[0] ? Object.keys(d.TZ[0]) : null;
      out.ji = (() => { const v = d.Ji(); return { type: Object.prototype.toString.call(v), len: v?.length, json: JSON.stringify(v)?.slice(0,200) }; })();
      out.qiJi = (() => { try { return String(d.qi(d.Ji())); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.qiEmpty = (() => { try { return String(d.qi([])); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.gb = (() => { try { return String(d.gB()); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.hb = (() => { try { return String(d.hB()); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.b = (() => { try { return String(d._B()); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
      out.a$ = (() => { try { return JSON.stringify(d.a$); } catch (e: any) { return "ERR:" + String(e?.message ?? e); } })();
    } catch (e: any) { out.err = String(e?.message ?? e); }
    return out;
  });
  console.log("PRE", JSON.stringify(info, null, 2));
  const cfg = await session.fn(() => {
    const w = window as any;
    try { w.__castleSdk.configure({ pk: "pk_local_probe" }); return "configured"; }
    catch (e: any) { return "cfgErr:" + String(e?.message ?? e).slice(0,200); }
  });
  console.log("CFG", cfg);
  await session.clock.advance(1000);
  const tokenInfo = await session.fnAsync(async () => {
    const w = window as any;
    const out: any = {};
    try {
      const t = await w.__castleSdk.createRequestToken();
      out.tokenType = typeof t;
      out.tokenLen = typeof t === "string" ? t.length : null;
    } catch (e: any) { out.tokenErr = String(e?.message ?? e).slice(0, 300); }
    try {
      const a = w.__castleDbg.arr17;
      out.arr17len = a?.length;
      const vals: any[] = [];
      for (let i = 0; i < (a?.length || 0); i++) {
        let v = a[i];
        if (typeof v === "string" && v.length > 200) v = v.slice(0, 200) + "...<len=" + v.length + ">";
        if (v && typeof v === "object") { try { v = Object.prototype.toString.call(v) + ":" + JSON.stringify(v).slice(0, 160); } catch { v = "object"; } }
        vals.push([i, v]);
      }
      out.arr17 = vals;
    } catch (e: any) { out.arrErr = String(e?.message ?? e).slice(0, 300); }
    try { out.tz1len = w.__castleDbg.TZ?.[0]?.[1]?.length; out.gb2 = String(w.__castleDbg.gB()); } catch {}
    return out;
  }, [], { maxWaitMs: 60000 });
  console.log("TOKENINFO", JSON.stringify(tokenInfo, null, 2));
} finally {
  await session.close();
}
