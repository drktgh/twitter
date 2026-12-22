import { createVirtual } from "@drktgh/virtual";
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
  const out = await session.fnAsync(async () => {
    const win = window as any;
    const res: any = {};
    // MQ engine discriminator
    try {
      Array(-1 as any);
      res.mqErr = 0;
    } catch (err: any) {
      res.mqErrMessage = err?.message;
      res.mqErrMessageLength = err?.message?.length;
      res.functionToString = Function.toString();
      res.functionToStringLength = Function.toString().length;
      res.mqE = (err?.message?.length ?? 0) + Function.toString().length;
    }
    // Extra anti-bot / CSS / DOM probes
    const style = document.createElement("div");
    style.style.cssText = "position:absolute;left:-99999px;visibility:hidden;pointer-events:none;";
    document.body.appendChild(style);
    const cs = getComputedStyle(style);
    res.cssProbe = {
      zIndex: cs.zIndex,
      minHeight: cs.minHeight,
      zIndexMinHeightMatch: cs.zIndex === "2147483647" && cs.minHeight === "32px",
    };
    style.remove();
    try {
      res.openDatabase = typeof win.openDatabase;
      let openDbThrows = false;
      try { win.openDatabase(null, null, null, null); } catch { openDbThrows = true; }
      res.openDbThrows = openDbThrows;
    } catch (err: any) { res.openDbError = String(err); }
    res.cssSupportsAppearance = !!(win.CSS && typeof win.CSS.supports === "function" && win.CSS.supports("appearance: initial"));
    res.contentIndexInWindow = "ContentIndex" in win;
    res.oprInWindow = "opr" in win;
    res.operaInWindow = "opera" in win;
    res.setAppBadgeInNav = "setAppBadge" in navigator;
    res.oscpu = (navigator as any).oscpu;
    res.onhelp = typeof win.onhelp;
    res.windowOuterMinusInner = {
      outerHeight: win.outerHeight,
      innerHeight: win.innerHeight,
      diff: win.outerHeight - win.innerHeight,
    };
    let undefErr = "";
    try { (undefined as any).b; } catch (err: any) { undefErr = err?.message; }
    res.undefinedBMessage = undefErr;
    res.undefinedBMessageBase64 = btoa(undefErr);
    let canvasErr = "";
    try { (CanvasRenderingContext2D.prototype as any).getImageData.apply(undefined, [0,0,1,1]); } catch (err: any) { canvasErr = err?.message; }
    res.getImageDataUndefinedMessage = canvasErr;
    res.chromeRuntime = !!win.chrome?.runtime;
    res.chromeRuntimeKeys = win.chrome?.runtime ? Object.keys(win.chrome.runtime) : null;
    res.pluginsLength = navigator.plugins?.length;
    res.screenAvailWidth = win.screen?.availWidth;
    res.dpr = win.devicePixelRatio;
    res.visualViewportKeys = win.visualViewport ? Object.keys(win.visualViewport) : null;
    res.documentHidden = document.hidden;
    res.hasVideoPlaybackQuality = typeof win.HTMLVideoElement !== "undefined" && !!(win.HTMLVideoElement?.prototype && "getVideoPlaybackQuality" in win.HTMLVideoElement.prototype);
    // Text canvas anti-font probe exact shape
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    canvas.width = 800;
    canvas.height = 15;
    const randomStr = "abcXYZ019"; // probe minimal, exact Da is random 62 chars
    ctx.fillText(randomStr, 20, 10);
    const width = Math.ceil(ctx.measureText(randomStr).width);
    let textDiff: any = null;
    try {
      const d1 = ctx.getImageData(0, 0, width, 15).data;
      const c2 = document.createElement("canvas");
      const ctx2 = c2.getContext("2d")!;
      c2.width = 800; c2.height = 15;
      ctx2.fillText(randomStr + " " + randomStr, 20, 10);
      const d2 = ctx2.getImageData(0, 0, width, 15).data;
      let sum = 0;
      for (let i = 0; i < d1.length; i++) sum += Math.abs(d1[i] - d2[i]);
      textDiff = { width, sum };
    } catch (err: any) { textDiff = { error: String(err?.message ?? err) }; }
    res.textDiff = textDiff;
    return res;
  });
  console.log(JSON.stringify(out, null, 2));
} finally {
  await session.close();
}
