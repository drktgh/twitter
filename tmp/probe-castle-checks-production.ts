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
  const checks = await session.fnAsync(async () => {
    const nav = navigator as any;
    const win = window as any;
    const out: any = {};

    out.types = {
      Worker: typeof win.Worker,
      SharedWorker: typeof win.SharedWorker,
      RTCPeerConnection: typeof win.RTCPeerConnection,
      AudioContext: typeof win.AudioContext,
      OfflineAudioContext: typeof win.OfflineAudioContext,
      CompressionStream: typeof win.CompressionStream,
      DecompressionStream: typeof win.DecompressionStream,
      Notification: typeof win.Notification,
      Image: typeof win.Image,
      MutationObserver: typeof win.MutationObserver,
      gpu: typeof nav.gpu,
      permissions: typeof nav.permissions?.query,
      mediaDevices: typeof nav.mediaDevices?.enumerateDevices,
      getBattery: typeof nav.getBattery,
      webkitTemporaryStorage: !!nav.webkitTemporaryStorage,
    };

    // Castle mi() anti-debug check.
    try {
      let message = "";
      try {
        (-1).toFixed(-1);
      } catch (err: any) {
        message = String(err?.message ?? "");
      }
      out.antiDebug = {
        messageLength: message.length,
        miValue: message.length + 29,
        messageHead: message.slice(0, 40),
      };
    } catch (err: any) {
      out.antiDebug = { error: String(err) };
    }

    // Castle dz() gzip OS-byte probe.
    try {
      const blob = new Blob([""]);
      const stream = blob.stream().pipeThrough(new CompressionStream("gzip"));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      out.gzipEmpty = {
        length: bytes.length,
        bytes9: bytes[9],
        hexHead: Array.from(bytes.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join(""),
      };
    } catch (err: any) {
      out.gzipEmpty = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    // Castle yz() userAgentData high-entropy probe.
    try {
      const uad = nav.userAgentData;
      const empty = await uad.getHighEntropyValues([]);
      const full = await uad.getHighEntropyValues([
        "architecture",
        "bitness",
        "model",
        "platformVersion",
        "fullVersionList",
        "wow64",
        "uaFullVersion",
      ]);
      out.highEntropy = {
        hasUAD: !!uad,
        emptyKeys: Object.keys(empty),
        empty: {
          brands: empty.brands,
          mobile: empty.mobile,
          platform: empty.platform,
        },
        full: {
          architecture: full.architecture,
          bitness: full.bitness,
          model: full.model,
          platformVersion: full.platformVersion,
          uaFullVersion: full.uaFullVersion,
          wow64: full.wow64,
          fullVersionList: full.fullVersionList,
        },
      };
    } catch (err: any) {
      out.highEntropy = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    // Castle _z() permissions sweep.
    const lfe = [
      "geolocation",
      "midi",
      "camera",
      "microphone",
      "background-fetch",
      "background-sync",
      "persistent-storage",
      "accelerometer",
      "gyroscope",
      "magnetometer",
      "screen-wake-lock",
      "display-capture",
      "clipboard-read",
      "clipboard-write",
      "payment-handler",
      "idle-detection",
      "periodic-background-sync",
      "storage-access",
      "window-management",
      "local-fonts",
      "keyboard-lock",
      "pointer-lock",
    ];
    const permStates: Record<string, string> = {};
    for (const name of lfe) {
      try {
        const st = await nav.permissions.query({ name });
        permStates[name] = `${st.state}:${st.name}`;
      } catch (err: any) {
        permStates[name] = `ERROR:${err?.name ?? "?"}:${String(err?.message ?? "").slice(0, 80)}`;
      }
    }
    out.permissions = permStates;

    // Castle oz() notification check.
    try {
      const q = await nav.permissions.query({ name: "notifications" });
      out.notification = {
        ctor: typeof win.Notification,
        permission: win.Notification?.permission,
        queryState: q.state,
        queryName: q.name,
      };
    } catch (err: any) {
      out.notification = { error: String(err?.message ?? err) };
    }

    // Castle hz() enumerateDevices.
    try {
      const devices = await nav.mediaDevices.enumerateDevices();
      out.mediaDevices = {
        count: devices.length,
        kinds: devices.map((d: any) => String(d.kind)),
        ownKeys: devices[0] ? Object.keys(devices[0]) : [],
      };
    } catch (err: any) {
      out.mediaDevices = { error: String(err?.message ?? err) };
    }

    // Castle extractError2() WebGPU adapter probe.
    try {
      const adapter = await nav.gpu.requestAdapter();
      const info = adapter.info;
      const infoOut = info
        ? {
            vendor: info.vendor,
            architecture: info.architecture,
            device: info.device,
            description: info.description,
            subgroupMinSize: info.subgroupMinSize,
            subgroupMaxSize: info.subgroupMaxSize,
          }
        : null;
      const limProto = Object.getPrototypeOf(adapter.limits);
      const keys = Object.keys(limProto || {}).filter(
        (k) => k !== "maxInterStageShaderComponents",
      );
      let hash = 0;
      const pieces: string[] = [];
      for (const k of keys) {
        try {
          pieces.push(String(k) + String(adapter.limits[k]));
        } catch {}
      }
      const str = pieces.join(",");
      for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
      }
      out.gpu = {
        adapter: !!adapter,
        featuresSize: adapter.features?.size ?? null,
        isFallback: !!adapter.isFallbackAdapter,
        info: infoOut,
        limitProtoKeyCount: keys.length,
        limitsHash: hash,
        wgslFeatureCount: nav.gpu.wgslLanguageFeatures?.size ?? null,
      };
    } catch (err: any) {
      out.gpu = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    // Castle mz() webkitTemporaryStorage usage/quota callback.
    try {
      out.webkitTemporaryStorage = await new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => {
          if (!done) {
            done = true;
            resolve("timeout");
          }
        }, 1200);
        try {
          nav.webkitTemporaryStorage.queryUsageAndQuota(
            (usage: number, quota: number) => {
              if (done) return;
              done = true;
              clearTimeout(t);
              resolve({
                usage,
                quota,
                quotaMB: Math.round(quota / 1048576),
              });
            },
            () => {
              if (done) return;
              done = true;
              clearTimeout(t);
              resolve("error");
            },
          );
        } catch (err: any) {
          if (!done) {
            done = true;
            clearTimeout(t);
            resolve(`throw:${String(err?.message ?? err)}`);
          }
        }
      });
    } catch (err: any) {
      out.webkitTemporaryStorage = { error: String(err?.message ?? err) };
    }

    // Castle fz() battery probe.
    try {
      const b = await nav.getBattery();
      out.battery = {
        charging: b.charging,
        chargingTime: b.chargingTime,
        dischargingTime: String(b.dischargingTime),
        level: b.level,
        ctor: b?.constructor?.name,
        protoIsObject: Object.getPrototypeOf(b) === Object.prototype,
      };
    } catch (err: any) {
      out.battery = { error: String(err?.message ?? err) };
    }

    // Castle sz() adblock hidden-element probe (one visible hidden-style element).
    try {
      const div = document.createElement("div");
      div.style.setProperty("visibility", "hidden", "important");
      div.style.setProperty("display", "block", "important");
      const leaf = document.createElement("div");
      leaf.setAttribute("id", "Box-Banner-ads");
      const wrapper = document.createElement("div");
      wrapper.style.setProperty("visibility", "hidden", "important");
      wrapper.style.setProperty("display", "block", "important");
      wrapper.appendChild(leaf);
      div.appendChild(wrapper);
      document.body.appendChild(div);
      const snapshot = await new Promise((resolve) => {
        setTimeout(() => {
          const rect = leaf.getBoundingClientRect();
          resolve({
            connected: document.documentElement.contains(div),
            leafOffsetParentNull: leaf.offsetParent === null,
            offsetParentTag: leaf.offsetParent?.tagName ?? null,
            leafOffsetWidth: leaf.offsetWidth,
            leafOffsetHeight: leaf.offsetHeight,
            rect: {
              width: rect.width,
              height: rect.height,
              top: rect.top,
              left: rect.left,
            },
          });
          div.remove();
        }, 0);
      });
      out.adblockProbe = snapshot;
    } catch (err: any) {
      out.adblockProbe = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    // Castle cz() sandboxed iframe navigator access probe.
    try {
      const iframe = document.createElement("iframe");
      iframe.setAttribute("style", "display:none");
      iframe.setAttribute("sandbox", "allow-scripts");
      document.body.appendChild(iframe);
      let sandboxAccess: any;
      try {
        const cw = iframe.contentWindow as any;
        sandboxAccess = {
          hasCw: !!cw,
          navigatorType: typeof cw?.navigator,
          uaReadable: typeof cw?.navigator?.userAgent === "string",
        };
      } catch (err: any) {
        sandboxAccess = { threw: true, name: err?.name, message: String(err?.message ?? "").slice(0, 120) };
      }
      iframe.remove();

      const normal = document.createElement("iframe");
      normal.setAttribute("style", "display:none");
      document.body.appendChild(normal);
      let normalAccess: any;
      try {
        const cw = normal.contentWindow as any;
        normalAccess = {
          hasCw: !!cw,
          navigatorType: typeof cw?.navigator,
          uaReadable: typeof cw?.navigator?.userAgent === "string",
        };
      } catch (err: any) {
        normalAccess = { threw: true, name: err?.name, message: String(err?.message ?? "").slice(0, 120) };
      }
      normal.remove();
      out.iframeSandbox = { sandbox: sandboxAccess, normal: normalAccess };
    } catch (err: any) {
      out.iframeSandbox = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    // Castle lz() localStorage write/read probe.
    try {
      const key = `__probe_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const value = "x".repeat(153);
      localStorage.setItem(key, value);
      const readBack = localStorage.getItem(key) === value;
      localStorage.removeItem(key);
      out.localStorage = { available: true, readBack };
    } catch (err: any) {
      out.localStorage = { available: false, error: String(err?.message ?? err) };
    }

    out.misc = {
      performanceMemory: win.performance.memory
        ? {
            jsHeapSizeLimit: win.performance.memory.jsHeapSizeLimit,
            totalJSHeapSize: win.performance.memory.totalJSHeapSize,
            usedJSHeapSize: win.performance.memory.usedJSHeapSize,
          }
        : null,
      pluginCount: nav.plugins?.length ?? null,
      mimeTypeCount: nav.mimeTypes?.length ?? null,
      languages: nav.languages,
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      vendor: nav.vendor,
      platform: nav.platform,
      product: nav.product,
      appVersion: nav.appVersion,
    };

    return out;
  });
  console.log("CHECKS", JSON.stringify(checks, null, 2));

  const rtc = await session.fnAsync(async () => {
    const win = window as any;
    const offer = await (async () => {
      try {
        const pc = new win.RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        const log: any = {
          initial: {
            iceGatheringState: pc.iceGatheringState,
            iceConnectionState: pc.iceConnectionState,
            signalingState: pc.signalingState,
            createDataChannel: typeof pc.createDataChannel,
            createOffer: typeof pc.createOffer,
            setLocalDescription: typeof pc.setLocalDescription,
          },
          candidates: [] as any[],
          gatheringStates: [] as any[],
          signalingStates: [] as any[],
        };
        const done = new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 2200);
          const finish = () => {
            clearTimeout(t);
            resolve();
          };
          pc.onicecandidate = (ev: any) => {
            const c = ev?.candidate;
            if (!c) {
              log.candidates.push({ end: true, completeState: pc.iceGatheringState });
              return;
            }
            log.candidates.push({
              type: c.type,
              protocol: c.protocol,
              address: c.address,
              relatedAddress: c.relatedAddress,
              port: c.port,
              hasToJSON: typeof c.toJSON === "function",
            });
            if (c.type === "srflx") {
              // Castle stops when a server-reflexive candidate arrives or states complete.
              // Keep collecting briefly; later icegatheringstatechange completes.
            }
          };
          pc.onicegatheringstatechange = () => {
            log.gatheringStates.push(pc.iceGatheringState);
            if (pc.iceGatheringState === "complete") finish();
          };
          pc.oniceconnectionstatechange = () => {
            log.iceConnectionStates = log.iceConnectionStates || [];
            log.iceConnectionStates.push(pc.iceConnectionState);
          };
          pc.onsignalingstatechange = () => {
            log.signalingStates.push(pc.signalingState);
          };
        });
        const o = await pc.createOffer();
        await pc.setLocalDescription(o);
        await done;
        log.final = {
          iceGatheringState: pc.iceGatheringState,
          iceConnectionState: pc.iceConnectionState,
          signalingState: pc.signalingState,
          hasLocalDescription: !!pc.localDescription,
          localDescriptionType: pc.localDescription?.type ?? null,
          sdpHasUdp: /\bUDP\b/.test(String(o.sdp)),
          sdpHasDtlsSctp: /DTLS\/SCTP/.test(String(o.sdp)),
        };
        try {
          pc.close();
        } catch {}
        return log;
      } catch (err: any) {
        return { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
      }
    })();
    return offer;
  });
  console.log("RTC", JSON.stringify(rtc, null, 2));

  const canvas = await session.fnAsync(async () => {
    const win = window as any;
    const out: any = {};

    // Castle az() random-canvas dataURL -> Image roundtrip.
    try {
      const c = document.createElement("canvas");
      const ctx = c.getContext("2d") as any;
      const c2 = document.createElement("canvas");
      if (!c || !ctx) {
        out.az = { error: "no-canvas-or-ctx" };
      } else {
        c.width = 10;
        c.height = 10;
        const img = ctx.createImageData(c.width, c.height);
        for (let i = 0; i < img.data.length; i += 4) {
          img.data[i] = Math.random() * 256;
          img.data[i + 1] = Math.random() * 256;
          img.data[i + 2] = Math.random() * 256;
          img.data[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        const url = c.toDataURL();
        const img2 = new win.Image();
        out.az = await new Promise((resolve) => {
          let settled = false;
          const t = setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve({ outcome: "timeout", dataUrlPrefix: url.slice(0, 22), dataUrlLength: url.length });
            }
          }, 1300);
          img2.onload = () => {
            if (!settled) {
              settled = true;
              clearTimeout(t);
              resolve({
                outcome: "load",
                naturalWidth: img2.naturalWidth,
                naturalHeight: img2.naturalHeight,
                dataUrlPrefix: url.slice(0, 22),
                dataUrlLength: url.length,
              });
            }
          };
          img2.onerror = () => {
            if (!settled) {
              settled = true;
              clearTimeout(t);
              resolve({ outcome: "error", dataUrlPrefix: url.slice(0, 22), dataUrlLength: url.length });
            }
          };
          img2.src = url;
        });
      }
    } catch (err: any) {
      out.az = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    // Castle uz() 200x200 drawing + PNG roundtrip pixel diff.
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d") as any;
      if (!canvas || !ctx) {
        out.uz = { error: "no-canvas-or-ctx" };
      } else {
        canvas.width = 200;
        canvas.height = 200;
        ctx.fillStyle = "#f60";
        ctx.fillRect(10, 10, 50, 50);
        ctx.fillStyle = "#00FF00";
        ctx.fillRect(70, 10, 50, 50);
        ctx.fillStyle = "#0000FF";
        ctx.fillRect(130, 10, 50, 50);
        ctx.fillStyle = "#FFFF00";
        ctx.fillRect(40, 70, 50, 50);
        ctx.fillStyle = "#FF00FF";
        ctx.fillRect(100, 70, 50, 50);
        ctx.font = "16px sans-serif";
        ctx.fillStyle = "#444444";
        ctx.fillText("Testing", 100, 150);
        ctx.beginPath();
        ctx.strokeStyle = "#008000";
        ctx.moveTo(20, 180);
        ctx.bezierCurveTo(20, 100, 100, 100, 100, 180);
        ctx.stroke();
        let before: Uint8ClampedArray | null = null;
        try {
          before = ctx.getImageData(0, 0, canvas.width, canvas.height)?.data ?? null;
        } catch {}
        const canvas2 = document.createElement("canvas");
        const ctx2 = canvas2.getContext("2d") as any;
        canvas2.width = canvas.width;
        canvas2.height = canvas.height;
        const img = new win.Image();
        const url = canvas.toDataURL();
        out.uz = await new Promise((resolve) => {
          let settled = false;
          const finish = (v: any) => {
            if (settled) return;
            settled = true;
            clearTimeout(t);
            resolve(v);
          };
          const t = setTimeout(() => finish({ outcome: "timeout" }), 1300);
          img.onerror = () => finish({ outcome: "error" });
          img.onload = () => {
            try {
              ctx2.drawImage(img, 0, 0);
              const after = ctx2.getImageData(0, 0, canvas2.width, canvas2.height)?.data ?? null;
              if (!before || !after) return finish({ outcome: "no-pixels" });
              if (before.length !== after.length)
                return finish({ outcome: "length-mismatch", before: before.length, after: after.length });
              let diff = 0;
              for (let a = 0; a < before.length; a++) {
                if (before[a] !== after[a]) diff += Math.abs(before[a] - after[a]);
              }
              finish({
                outcome: "load",
                naturalWidth: img.naturalWidth,
                naturalHeight: img.naturalHeight,
                diff,
                pixelBytes: before.length,
              });
            } catch (err: any) {
              finish({ outcome: "throw", message: String(err?.message ?? err) });
            }
          };
          img.src = url;
        });
      }
    } catch (err: any) {
      out.uz = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    return out;
  });
  console.log("CANVAS", JSON.stringify(canvas, null, 2));

  const worker = await session.fnAsync(async () => {
    const win = window as any;
    const out: any = {};

    // Castle iz() inline blob Worker probe.
    try {
      const source =
        'self.onmessage=function(){try{var n=performance.now();debugger;var r=performance.now(),o=new Array(3);o[0]=4;o[1]=false;o[2]=r-n;self.postMessage(o)}catch(e){var a=new Array(3);a[0]=5;a[1]=false;a[2]=String(e);self.postMessage(a)}}';
      const url = URL.createObjectURL(new Blob([source], { type: "application/javascript" }));
      const w = new win.Worker(url);
      out.inlineWorker = await new Promise((resolve) => {
        let settled = false;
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
        const t = setTimeout(() => finish({ outcome: "timeout" }), 1800);
        w.onmessage = (ev: any) => finish({ outcome: "message", data: ev.data });
        w.onerror = (ev: any) => finish({ outcome: "error", message: String(ev?.message ?? "") });
        try {
          w.postMessage("");
        } catch (err: any) {
          finish({ outcome: "post-throw", message: String(err?.message ?? err) });
        }
      });
    } catch (err: any) {
      out.inlineWorker = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    // Castle gz() inline blob SharedWorker probe.
    try {
      const source =
        'self.onconnect=async t=>{const n=t.ports[0];n.onmessage=async t=>{if("start"===t.data){n.postMessage([2,false,{ua:navigator.userAgent,ok:true}])}}}';
      const url = URL.createObjectURL(new Blob([source], { type: "application/javascript" }));
      const sw = new win.SharedWorker(url);
      const port = sw.port;
      out.sharedWorker = await new Promise((resolve) => {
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
        const t = setTimeout(() => finish({ outcome: "timeout" }), 1800);
        port.onmessage = (ev: any) => finish({ outcome: "message", data: ev.data });
        sw.onerror = (ev: any) => finish({ outcome: "error", message: String(ev?.message ?? "") });
        try {
          port.start();
          port.postMessage("start");
        } catch (err: any) {
          finish({ outcome: "post-throw", message: String(err?.message ?? err) });
        }
      });
    } catch (err: any) {
      out.sharedWorker = { error: String(err?.name ?? "Error"), message: String(err?.message ?? "") };
    }

    return out;
  });
  console.log("WORKERS", JSON.stringify(worker, null, 2));
} finally {
  await session.close();
}
