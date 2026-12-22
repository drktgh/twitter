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
  const surface = await session.fn(() => {
    const nav = navigator as any;
    const win = window as any;
    const out: any = {};
    out.webdriver = nav.webdriver;
    out.cpuPerformancePresent = "cpuPerformance" in nav;
    out.cpuPerformance = nav.cpuPerformance;
    out.bravePresent = "brave" in nav;
    out.gensparkPresent = "genspark" in nav;
    out.deviceMemory = nav.deviceMemory;
    out.hardwareConcurrency = nav.hardwareConcurrency;
    out.pdfViewerEnabled = nav.pdfViewerEnabled;
    out.cookieEnabled = nav.cookieEnabled;
    out.javaEnabled = typeof nav.javaEnabled === "function" ? nav.javaEnabled() : null;
    out.platform = nav.platform;
    out.vendor = nav.vendor;
    out.ua = nav.userAgent;
    out.userAgentData = nav.userAgentData
      ? {
          brands: nav.userAgentData.brands,
          mobile: nav.userAgentData.mobile,
          platform: nav.userAgentData.platform,
        }
      : null;
    out.hasUADGetHighEntropy = typeof nav.userAgentData?.getHighEntropyValues === "function";
    out.windowChromePresent = "chrome" in win;
    out.windowStyleMedia = win.styleMedia
      ? {
          type: win.styleMedia.type,
          ctor: win.styleMedia.constructor?.name,
          matchMedium: typeof win.styleMedia.matchMedium,
        }
      : null;
    out.documentStyleMedia = (document as any).styleMedia
      ? { type: (document as any).styleMedia.type }
      : null;
    out.wasDiscarded = (document as any).wasDiscarded;
    out.spawn = typeof win.spawn;
    out.emit = typeof win.emit;
    out.nightmare = typeof win.__nightmare;
    out.domAutomation = typeof win.domAutomation;
    out.Buffer = typeof win.Buffer;
    out.process = typeof win.process;
    out.openDatabase = typeof win.openDatabase;
    out.ActiveXObject = typeof win.ActiveXObject;
    out.setImmediate = typeof (globalThis as any).setImmediate;
    out.dirname = typeof (globalThis as any).__dirname;
    out.visualViewport = {
      scale: win.visualViewport?.scale,
      ctor: win.visualViewport?.constructor?.name,
      hasAddEventListener: typeof win.visualViewport?.addEventListener,
    };
    out.safariPresent = "safari" in win;
    out.screen = {
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
      colorDepth: screen.colorDepth,
    };
    out.inner = { w: innerWidth, h: innerHeight, dpr: devicePixelRatio };
    out.outer = { w: outerWidth, h: outerHeight };
    out.getBatteryType = typeof nav.getBattery;
    out.matchMediaType = typeof win.matchMedia;

    const t0 = performance.now();
    let x = 0;
    for (let i = 0; i < 100000; i++) x += Math.imul(i, 3);
    const t1 = performance.now();
    const d1 = performance.now();
    const d2 = performance.now();
    out.timing = {
      loop100k: t1 - t0,
      consecutiveNowDelta: d2 - d1,
      sample: [performance.now(), performance.now(), performance.now()],
      x,
    };

    const iframe = document.createElement("iframe");
    document.body.appendChild(iframe);
    const cw = iframe.contentWindow as any;
    out.iframe = {
      hasCw: !!cw,
      sameTzOffset: new Date().getTimezoneOffset() === new cw.Date().getTimezoneOffset(),
      topTz: new Date().getTimezoneOffset(),
      iframeTz: cw ? new cw.Date().getTimezoneOffset() : null,
      cwWebdriver: cw?.navigator?.webdriver,
      platformEqual: nav.platform === cw?.navigator?.platform,
      vendorEqual: nav.vendor === cw?.navigator?.vendor,
      uaEqual: nav.userAgent === cw?.navigator?.userAgent,
      nameTypeBefore: typeof cw?.name,
    };
    if (cw) cw.name = 1;
    out.iframe.nameAfterSet = cw ? { value: cw.name, type: typeof cw.name } : null;
    iframe.remove();
    return out;
  });
  console.log("SURFACE", JSON.stringify(surface, null, 2));

  const battery = await session.fnAsync(async () => {
    const b = await (navigator as any).getBattery();
    const proto = Object.getPrototypeOf(b);
    return {
      charging: b.charging,
      chargingTime: b.chargingTime,
      dischargingTime: String(b.dischargingTime),
      level: b.level,
      protoName: proto?.constructor?.name,
      protoIsObjectProto: proto === Object.prototype,
      hasAddEventListener: typeof (b as any).addEventListener,
      ownKeys: Object.keys(b),
    };
  });
  console.log("BATTERY", JSON.stringify(battery, null, 2));

  await session.fn(() => {
    const win = window as any;
    win.__ev = [];
    const types = [
      "pointermove",
      "pointerdown",
      "pointerup",
      "mousemove",
      "mousedown",
      "mouseup",
      "click",
    ];
    for (const t of types) {
      document.addEventListener(
        t,
        (e: any) => {
          win.__ev.push({
            t: e.type,
            trusted: e.isTrusted,
            ctor: e.constructor?.name,
            pointerType: e.pointerType,
            pointerId: e.pointerId,
            isPrimary: e.isPrimary,
            buttons: e.buttons,
            clientX: e.clientX,
            clientY: e.clientY,
            coalesced:
              typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents().length : null,
          });
        },
        true,
      );
    }
  });
  await session.input.moveMouse({ to: [300, 300], organic: true });
  await session.input.moveMouse({ to: [320, 320], organic: true });
  const events = await session.fn(() => (window as any).__ev);
  console.log("INPUT_EVENTS", JSON.stringify(events, null, 2));
} finally {
  await session.close();
}
