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
  "K$", "ume", "arr24", "arr25", "arr29", "arr20", "arr22", "arr23", "arr27",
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
const mode = process.env.TELEMETRY_MODE ?? "castle";
const outPath = process.env.OUT_PATH ?? "/home/drktgh/github/drktgh/twitter/tmp/telemetry-probe.json";

const session = await createVirtual({
  browser: "chrome-desktop",
  profile: "stealth",
  origin,
  defaultNetworkMode: "block",
  seed: 42,
  clockStartMs: 1760000000000,
  bridgeBinaryPath: "/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge",
  profileOverrides: {
    timezone: "UTC",
    timezoneOffsetMinutes: 0,
    language: "en-US",
    languages: ["en-US", "en-US", "en"],
    webglVendor: "Google Inc. (Intel)",
    webglRenderer:
      "ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A9) Direct3D11 vs_5_0 ps_5_0, D3D11)",
  },
});

try {
  await session.loadHtml(
    "<!doctype html><html><head><title>Login</title></head><body><div id=root></div></body></html>",
    `${origin}/i/flow/login`,
  );
  await session.loadScript(sdkSrc, sdkUrl, false);
  await session.fn(() => {
    const w = window as any;
    w.__eventLog = [];
    const types = ["focus", "focusin", "keydown", "keyup", "input", "mousemove", "pointermove", "pointerdown", "click"];
    for (const type of types) {
      document.addEventListener(type, (ev: any) => {
        w.__eventLog.push({
          type,
          trusted: ev.isTrusted,
          key: ev.key ?? null,
          code: ev.code ?? null,
          target: ev.target?.tagName ?? null,
        });
      });
    }
  });
  await session.fn(() => {
    (window as any).__castleSdk.configure({ pk: "pk_local_probe" });
  });

  if (mode !== "none") {
    await session.input.moveMouse({ to: [420, 310], organic: true });
    await session.clock.advance(420);
    await session.input.moveMouse({ to: [540, 410], organic: true });
    await session.clock.advance(280);
    if (mode === "castle") {
      await session.eval(
        `(() => {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.name = "username_or_email";
          document.body?.appendChild(inp);
          inp.focus?.();
          inp.dispatchEvent(new Event("focus", { bubbles: false }));
          inp.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
          inp.dispatchEvent(new KeyboardEvent("keyup", { key: "a", bubbles: true }));
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        })()`,
      );
    } else if (mode === "native-focus") {
      await session.eval(
        `(() => {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.name = "username_or_email";
          document.body?.appendChild(inp);
          inp.focus?.();
        })()`,
      );
    } else if (mode === "type") {
      await session.eval(
        `(() => {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.name = "username_or_email";
          inp.id = "telemetry-input";
          document.body?.appendChild(inp);
          inp.focus?.();
        })()`,
      );
      await session.input.type("#telemetry-input", "a", { organic: true });
    } else if (mode === "trusted-direct") {
      await session.eval(
        `(() => {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.name = "username_or_email";
          inp.id = "telemetry-input";
          document.body?.appendChild(inp);
          inp.focus?.();
          inp.dispatchEvent(new KeyboardEvent("keydown", {
            key: "a", code: "KeyA", keyCode: 65, charCode: 0,
            bubbles: true, cancelable: true, _trusted: true,
          }));
          inp.setAttribute("value", (inp.getAttribute("value") || "") + "a");
          inp.dispatchEvent(new InputEvent("input", {
            data: "a", inputType: "insertText", bubbles: true, _trusted: true,
          }));
          inp.dispatchEvent(new KeyboardEvent("keyup", {
            key: "a", code: "KeyA", keyCode: 65, charCode: 0,
            bubbles: true, _trusted: true,
          }));
        })()`,
      );
    }
    await session.clock.advance(650);
    await session.input.moveMouse({ to: [560, 470], organic: true });
    await session.clock.advance(180);
  }

  if (mode === "mint") {
    await session.evalAsync(
      `async () => {
        if (document.hidden || typeof requestAnimationFrame !== "function") return;
        await new Promise((resolve) => {
          let rafId = null;
          let timerId = null;
          const done = () => {
            if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
            if (timerId !== null) { clearTimeout(timerId); timerId = null; }
            clearTimeout(fallback);
            resolve(undefined);
          };
          const fallback = setTimeout(done, 100);
          rafId = requestAnimationFrame(() => {
            rafId = null;
            timerId = setTimeout(done, 0);
          });
        });
      }`,
      [],
      { maxWaitMs: 5000 },
    );
  }

  const info = await session.fnAsync(async () => {
    const w = window as any;
    const d = w.__castleDbg;
    const out: any = {};
    const pickArr24 = () => {
      try {
        const n = d.arr24[1][3][2];
        const read = (a: any) => ({ total: a?.[1]?.[1] ?? null, trusted: a?.[0]?.[2]?.[7] ?? null });
        return {
          move: read(n?.[2]?.[5]),
          down: read(n?.[1]?.[10]),
          up: read(n?.[0]?.[0]),
          click: read(n?.[0]?.[14]),
          handlerCount: d.arr24?.[30]?.[7] ?? null,
        };
      } catch (e: any) {
        return { err: String(e?.message ?? e) };
      }
    };
    const pickUme = () => {
      try {
        const u = d.ume;
        return {
          totalInputEvents: u?.[2]?.[14]?.[3] ?? null,
          invalidKeyCount: u?.[1]?.[6]?.[1]?.[3]?.[0]?.[6]?.[6]?.[4] ?? null,
          seqSize: u?.[1]?.[6]?.[1]?.[3]?.[2]?.[2]?.size ?? null,
          invalidSeqCount: u?.[1]?.[6]?.[1]?.[3]?.[1]?.[0]?.[7]?.[4] ?? null,
          keyCounts: JSON.parse(JSON.stringify(u?.[0]?.[8]?.[7]?.[4] ?? null)),
          keyTotals: JSON.parse(JSON.stringify(u?.[2]?.[15] ?? null)),
          inputStats: JSON.parse(JSON.stringify(u?.[0]?.[16]?.[5]?.[2]?.[0]?.[1] ?? null)),
        };
      } catch (e: any) {
        return { err: String(e?.message ?? e) };
      }
    };
    const pickK = () => {
      try {
        return {
          orientationCount: d.K$?.[0]?.[0]?.[0]?.[7] ?? null,
          absoluteOrientationCount: d.K$?.[0]?.[54] ?? null,
          orientationErrorCount: d.K$?.[0]?.[12] ?? null,
          orientationLastTs: d.K$?.[2]?.[6]?.[1] ?? null,
          absoluteLastTs: d.K$?.[2]?.[14]?.[3]?.[3] ?? null,
          finiteOrientationSeen: d.K$?.[1]?.[40]?.[0] ?? null,
          absoluteFiniteSeen: d.K$?.[1]?.[21]?.[6]?.[2] ?? null,
          noQuaternionCount: d.K$?.[0]?.[32]?.[1]?.[1] ?? null,
          trustedOrientationCount: d.K$?.[0]?.[17]?.[2]?.[3] ?? null,
          compassSeen: d.K$?.[2]?.[38]?.[5] ?? null,
        };
      } catch (e: any) {
        return { err: String(e?.message ?? e) };
      }
    };
    try {
      const token = await w.__castleSdk.createRequestToken();
      out.tokenLen = typeof token === "string" ? token.length : null;
    } catch (e: any) {
      out.tokenErr = String(e?.message ?? e).slice(0, 300);
    }
    try { out.arr17 = Array.from(d.arr17 as any[]); } catch (e: any) { out.arr17Err = String(e?.message ?? e); }
    out.events = w.__eventLog;
    out.trusted = pickArr24();
    out.ume = pickUme();
    out.K = pickK();
    return out;
  }, [], { maxWaitMs: 30000 });
  const result = { mode, info };
  writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    mode,
    outPath,
    tokenLen: info.tokenLen,
    tokenErr: info.tokenErr,
    trusted: info.trusted,
    ume: info.ume,
    K: info.K,
    events: info.events?.slice(0, 40),
    slots: info.arr17 ? Object.fromEntries([54, 96, 106, 118, 119, 188, 221, 239, 257, 487, 509, 591, 694, 695, 696, 697, 698, 760].map((i) => [i, info.arr17[i]])) : null,
  }, null, 2));
} finally {
  await session.close();
}
