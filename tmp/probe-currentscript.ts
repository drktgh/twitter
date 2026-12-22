import { createVirtual } from "@drktgh/virtual";
const session = await createVirtual({ browser:"chrome-desktop", profile:"stealth", origin:"https://example.com", defaultNetworkMode:"block", seed:42, clockStartMs:1760000000000, bridgeBinaryPath:"/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge" });
try {
  const snap = `window.__snap = document.currentScript ? {
    tag: document.currentScript.tagName,
    srcAttr: document.currentScript.getAttribute?.("src"),
    srcProp: document.currentScript.src,
    async: document.currentScript.async,
    defer: document.currentScript.defer,
    textLen: (document.currentScript.textContent || "").length
  } : null;`;
  await session.loadScript(snap, "classic-probe.js", false);
  const classic = await session.eval("window.__snap");
  await session.loadScript(snap, "module-probe.js", true);
  const mod = await session.eval("window.__snap");
  const evalCs = await session.eval("(() => { window.__snap = document.currentScript ? {tag:document.currentScript.tagName} : null; return window.__snap; })()");
  console.log(JSON.stringify({ classic, module: mod, evalCs }, null, 2));
} finally { await session.close(); }
