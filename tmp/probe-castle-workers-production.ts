import { createVirtual } from "@drktgh/virtual";

const session = await createVirtual({
  browser: "chrome-desktop",
  profile: "stealth",
  origin: "https://example.com",
  profileOverrides: {
    timezone: "UTC",
    timezoneOffsetMinutes: 0,
    language: "en-GB",
    languages: ["en-GB", "en-US", "en"],
    webglVendor: "Google Inc. (Intel)",
    webglRenderer:
      "ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A9) Direct3D11 vs_5_0 ps_5_0, D3D11)",
  },
  defaultNetworkMode: "block",
  seed: 42,
  clockStartMs: 1760000000000,
  bridgeBinaryPath: "/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge",
});

try {
  const webgl = await session.fnAsync(async () => {
    const win = window as any;
    const out: any = {};
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl") as any;
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      out.mainWebgl = {
        hasGl: !!gl,
        version: gl ? gl.getParameter(gl.VERSION) : null,
        shading: gl ? gl.getParameter(gl.SHADING_LANGUAGE_VERSION) : null,
        vendor: gl ? gl.getParameter(gl.VENDOR) : null,
        renderer: gl ? gl.getParameter(gl.RENDERER) : null,
        unmaskedVendor:
          gl && ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null,
        unmaskedRenderer:
          gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
        extNames: gl ? gl.getSupportedExtensions()?.slice(0, 40) : null,
      };
    } catch (err: any) {
      out.mainWebgl = { error: String(err?.message ?? err) };
    }
    try {
      const oc = new win.OffscreenCanvas(256, 256);
      const gl = oc.getContext("webgl") as any;
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      out.mainOffscreen = {
        hasGl: !!gl,
        vendor: gl && ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null,
        renderer: gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
      };
    } catch (err: any) {
      out.mainOffscreen = { error: String(err?.message ?? err) };
    }
    return out;
  });
  console.log("WEBGL", JSON.stringify(webgl, null, 2));

  const worker = await session.fnAsync(async () => {
    const win = window as any;
    const out: any = {};

    const workerSource = `
      self.onmessage = async () => {
        const e = navigator;
        const arr = new Array(10);
        arr[0] = 1;
        arr[1] = true;
        arr[2] = e.userAgent;
        arr[3] = e.platform;
        arr[4] = e.deviceMemory || undefined;
        arr[5] = e.hardwareConcurrency || undefined;
        arr[6] = e.language || e.userLanguage || e.browserLanguage || e.systemLanguage;
        arr[7] = e.languages || [];
        try {
          const c = new OffscreenCanvas(256, 256).getContext("webgl");
          if (c) {
            const ext = c.getExtension("WEBGL_debug_renderer_info");
            arr[8] = ext ? c.getParameter(ext.UNMASKED_VENDOR_WEBGL) : "NO_EXT";
            arr[9] = ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "NO_EXT";
          } else {
            arr[8] = "NO_CTX";
            arr[9] = "NO_CTX";
          }
        } catch (err) {
          arr[8] = "ERR:" + String(err);
          arr[9] = "ERR:" + String(err);
        }
        postMessage(arr);
        try {
          const uad = e.userAgentData;
          if (!uad) {
            postMessage([3, false, null]);
          } else if ("getHighEntropyValues" in uad) {
            const hes = await uad.getHighEntropyValues([
              "architecture",
              "bitness",
              "model",
              "platformVersion",
              "wow64",
              "uaFullVersion",
            ]);
            postMessage([3, false, hes]);
          } else {
            postMessage([3, false, { noGetHighEntropy: true }]);
          }
        } catch (err) {
          postMessage([5, false, String(err)]);
        }
      };
    `;

    try {
      const url = URL.createObjectURL(
        new Blob([workerSource], { type: "application/javascript" }),
      );
      const w = new win.Worker(url);
      out.collectorWorker = await new Promise((resolve) => {
        let settled = false;
        const messages: any[] = [];
        const finish = (v: any) => {
          if (settled) return;
          settled = true;
          clearTimeout(t);
          try {
            w.terminate();
          } catch {}
          try {
            URL.revokeObjectURL(url);
          } catch {}
          resolve(v);
        };
        const t = setTimeout(() => finish({ outcome: "timeout", messages }), 2200);
        w.onmessage = (ev: any) => {
          messages.push(ev.data);
          if (messages.length >= 2) finish({ outcome: "two-messages", messages });
        };
        w.onerror = (ev: any) =>
          finish({ outcome: "error", message: String(ev?.message ?? ""), messages });
        w.postMessage("");
      });
    } catch (err: any) {
      out.collectorWorker = { error: String(err?.message ?? err) };
    }

    const sharedSource = `
      self.onconnect = async (t) => {
        const n = t.ports[0];
        n.onmessage = async (ev) => {
          try {
            if ("start" !== ev.data) return;
            const r = new Array(13);
            r[0] = 2;
            r[1] = false;
            r[2] = navigator.userAgent;
            const s = navigator.userAgentData;
            if (s) {
              r[3] = s.brands ? JSON.stringify(s.brands) : "NA";
              r[4] = s.mobile;
              r[5] = s.platform;
              try {
                if ("getHighEntropyValues" in s) {
                  const h = await s.getHighEntropyValues([
                    "architecture",
                    "bitness",
                    "model",
                    "platformVersion",
                    "uaFullVersion",
                    "fullVersionList",
                  ]);
                  if (h) {
                    r[6] = h.architecture || "NA";
                    r[7] = h.bitness || "NA";
                    r[8] = h.model || "NA";
                    r[9] = h.platformVersion || "NA";
                    r[10] = h.uaFullVersion || "NA";
                    r[11] = h.fullVersionList ? JSON.stringify(h.fullVersionList) : "NA";
                  } else {
                    r[6] = r[7] = r[8] = r[9] = r[10] = r[11] = "NA";
                  }
                } else {
                  r[6] = r[7] = r[8] = r[9] = r[10] = r[11] = "ERR";
                }
              } catch {
                r[6] = r[7] = r[8] = r[9] = r[10] = r[11] = "ERR";
              }
            } else {
              r[12] = "NA";
            }
            n.postMessage(r);
          } catch (err) {
            n.postMessage([3, false, String(err)]);
          }
        };
        n.start();
      };
    `;

    try {
      const url = URL.createObjectURL(
        new Blob([sharedSource], { type: "application/javascript" }),
      );
      const sw = new win.SharedWorker(url);
      const port = sw.port;
      out.sharedFingerprint = await new Promise((resolve) => {
        let settled = false;
        const finish = (v: any) => {
          if (settled) return;
          settled = true;
          clearTimeout(t);
          try {
            port.close();
          } catch {}
          try {
            URL.revokeObjectURL(url);
          } catch {}
          resolve(v);
        };
        const t = setTimeout(() => finish({ outcome: "timeout" }), 2200);
        port.onmessage = (ev: any) => finish({ outcome: "message", data: ev.data });
        sw.onerror = (ev: any) =>
          finish({ outcome: "error", message: String(ev?.message ?? "") });
        port.start();
        port.postMessage("start");
      });
    } catch (err: any) {
      out.sharedFingerprint = { error: String(err?.message ?? err) };
    }

    return out;
  });
  console.log("WORKER_PROBES", JSON.stringify(worker, null, 2));
} finally {
  await session.close();
}
