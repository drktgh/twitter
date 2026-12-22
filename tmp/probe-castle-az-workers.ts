import { createVirtual } from "@drktgh/virtual";

const scripts = JSON.parse(
  await Bun.file("/tmp/opencode/castle-workers.json").text(),
) as Record<string, string>;

const session = await createVirtual({
  browser: "chrome-desktop",
  profile: "stealth",
  origin: "https://example.com",
  defaultNetworkMode: "block",
  seed: 42,
  clockStartMs: 1760000000000,
  timezone: "UTC",
  language: "en-GB",
  languages: ["en-GB", "en-US", "en"],
  bridgeBinaryPath: "/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge",
});

try {
  await session.eval(
    `(() => { window.__castleScripts = ${JSON.stringify(scripts)}; return true; })()`,
  );

  const canvas = await session.fnAsync(async () => {
    const out: any = {};
    // Exact Castle az() RGB sum roundtrip.
    try {
      const c = document.createElement("canvas");
      c.width = 10;
      c.height = 10;
      const ctx = c.getContext("2d")!;
      const img = ctx.createImageData(c.width, c.height);
      let originalSum = 0;
      for (let i = 0; i < img.data.length; i += 4) {
        const r = (Math.random() * 256) | 0;
        const g = (Math.random() * 256) | 0;
        const b = (Math.random() * 256) | 0;
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
        originalSum += r + g + b;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const dataUrl = c.toDataURL();
      const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("image error"));
        image.src = dataUrl;
      });
      ctx.drawImage(loaded, 0, 0);
      const after = ctx.getImageData(0, 0, c.width, c.height);
      let decodedSum = 0;
      for (let i = 0; i < after.data.length; i += 4) {
        decodedSum += after.data[i] + after.data[i + 1] + after.data[i + 2];
      }
      out.az = {
        outcome: "load",
        dataUrlPrefix: dataUrl.slice(0, 22),
        dataUrlLength: dataUrl.length,
        naturalWidth: loaded.naturalWidth,
        naturalHeight: loaded.naturalHeight,
        originalSum,
        decodedSum,
        diff: Math.abs(decodedSum - originalSum),
      };
    } catch (err: any) {
      out.az = { outcome: "error", message: String(err?.message ?? err) };
    }
    return out;
  });

  const workers = await session.fnAsync(async () => {
    const win = window as any;
    const out: any = {};
    const scripts = win.__castleScripts as Record<string, string>;

    // Exact Castle debugWorkerUrl script (line 13328, 314 chars).
    try {
      const url = URL.createObjectURL(
        new Blob([scripts.debugWorker], { type: "application/javascript" }),
      );
      const w = new win.Worker(url);
      out.debugWorker = await new Promise((resolve) => {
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
        const t = setTimeout(() => finish({ outcome: "timeout" }), 2200);
        w.onmessage = (ev: any) => finish({ outcome: "message", data: ev.data });
        w.onerror = (ev: any) =>
          finish({ outcome: "error", message: String(ev?.message ?? "") });
        w.postMessage("");
      });
    } catch (err: any) {
      out.debugWorker = { error: String(err?.message ?? err) };
    }

    // Exact Castle collectorSharedWorkerUrl inline script (line 14411, 920 chars).
    try {
      const url = URL.createObjectURL(
        new Blob([scripts.sharedWorker], { type: "application/javascript" }),
      );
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
        const t = setTimeout(() => finish({ outcome: "timeout" }), 2200);
        port.onmessage = (ev: any) => finish({ outcome: "message", data: ev.data });
        sw.onerror = (ev: any) =>
          finish({ outcome: "error", message: String(ev?.message ?? "") });
        port.start();
        port.postMessage("start");
      });
    } catch (err: any) {
      out.sharedWorker = { error: String(err?.message ?? err) };
    }

    // Exact Castle collectorWorkerUrl script (line 22830, 1030 chars).
    try {
      const url = URL.createObjectURL(
        new Blob([scripts.collectorWorker], { type: "application/javascript" }),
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
        const t = setTimeout(() => finish({ outcome: "timeout", messages }), 2500);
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

    return out;
  });

  // Battery helper outcomes on the virtual getBattery() shape.
  const battery = await session.fnAsync(async () => {
    const b: any = await (navigator as any).getBattery();
    const level = Math.round(b.level * 1e3) / 1e3;
    const levelHash =
      (Math.imul(level * 1000 ^ 0xd8896657, 0x516edbb) + 0x8935c9c1) >>> 0;
    return {
      charging: b.charging,
      chargingTime: b.chargingTime,
      dischargingTime: String(b.dischargingTime),
      chargingFinite: Number.isFinite(b.chargingTime),
      dischargingFinite: Number.isFinite(b.dischargingTime),
      level,
      levelHash,
    };
  });

  console.log("CASTLE_EXACT", JSON.stringify({ canvas, workers, battery }, null, 2));
} finally {
  await session.close();
}
