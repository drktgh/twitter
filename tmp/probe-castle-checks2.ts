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
    const nav = navigator as any;
    const res: any = {};
    res.webdriver = {
      inNav: "webdriver" in nav,
      typeofVal: typeof nav.webdriver,
      value: nav.webdriver,
      ownKeysHas: Object.keys(nav).includes("webdriver"),
      ownNamesHas: Object.getOwnPropertyNames(nav).includes("webdriver"),
      descriptor: (() => { let d: any = null; try { d = Object.getOwnPropertyDescriptor(nav, "webdriver"); } catch (e: any) { d = String(e?.message ?? e); } return d ? { hasGet: typeof d.get, hasValue: "value" in d, value: d.value, enumerable: d.enumerable, configurable: d.configurable } : null; })(),
      protoDesc: (() => { let d: any = null; try { d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nav), "webdriver"); } catch (e: any) { d = String(e?.message ?? e); } return d ? { hasGet: typeof d.get, hasValue: "value" in d, value: d.value, enumerable: d.enumerable, configurable: d.configurable } : null; })(),
    };
    res.pdfViewer = {
      inNav: "pdfViewerEnabled" in nav,
      typeofVal: typeof nav.pdfViewerEnabled,
      value: nav.pdfViewerEnabled,
      ownNamesHas: Object.getOwnPropertyNames(nav).includes("pdfViewerEnabled"),
      protoNamesHas: Object.getOwnPropertyNames(Object.getPrototypeOf(nav)).includes("pdfViewerEnabled"),
      descriptor: (() => { let d: any = null; try { d = Object.getOwnPropertyDescriptor(nav, "pdfViewerEnabled") || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nav), "pdfViewerEnabled"); } catch {} return d ? { hasGet: typeof d.get, hasValue: "value" in d, value: d.value, enumerable: d.enumerable, configurable: d.configurable } : null; })(),
    };
    res.notification = {
      inWindow: "Notification" in win,
      typeofVal: typeof win.Notification,
      permission: win.Notification?.permission,
      permissionDesc: (() => { let d: any = null; try { d = Object.getOwnPropertyDescriptor(win.Notification, "permission"); } catch {} return d ? { hasGet: typeof d.get, hasValue: "value" in d, value: d.value } : null; })(),
      perms: (() => { try { return { requestPermissionType: typeof win.Notification?.requestPermission, maxActions: win.Notification?.maxActions }; } catch (e: any) { return String(e?.message ?? e); } })(),
    };
    res.performance = {
      inWindow: "performance" in win,
      typeofVal: typeof win.performance,
      getEntriesByTypeType: typeof win.performance?.getEntriesByType,
      navEntries: (() => { try { return win.performance.getEntriesByType("navigation").map((e: any) => ({ entryType: e.entryType, duration: e.duration, name: e.name, startTime: e.startTime })); } catch (e: any) { return { error: String(e?.message ?? e) }; } })(),
      resourceEntries: (() => { try { return win.performance.getEntriesByType("resource").length; } catch (e: any) { return { error: String(e?.message ?? e) }; } })(),
      getEntriesProp: typeof win.performance?.getEntries,
    };
    res.screen = {
      width: win.screen?.width, height: win.screen?.height,
      availWidth: win.screen?.availWidth, availHeight: win.screen?.availHeight,
      innerWidth: win.innerWidth, innerHeight: win.innerHeight,
      outerWidth: win.outerWidth, outerHeight: win.outerHeight,
      vv: win.visualViewport ? { width: win.visualViewport.width, height: win.visualViewport.height } : null,
      vvProto: win.visualViewport ? Object.getPrototypeOf(win.visualViewport)?.constructor?.name : null,
      vvOwnNames: win.visualViewport ? Object.getOwnPropertyNames(Object.getPrototypeOf(win.visualViewport)) : null,
      screenOwnNames: win.screen ? Object.getOwnPropertyNames(Object.getPrototypeOf(win.screen)) : null,
    };
    res.net = {
      ontouchstartInWindow: "ontouchstart" in win,
      maxTouchPoints: nav.maxTouchPoints,
      contentIndexInWindow: "ContentIndex" in win,
      networkInfoInWindow: "NetworkInformation" in win,
      networkInfoType: typeof win.NetworkInformation,
      downlinkMaxInProto: !!(win.NetworkInformation && "downlinkMax" in (win.NetworkInformation.prototype || {})),
      connection: !!nav.connection,
      connectionDownlinkMax: nav.connection ? ("downlinkMax" in nav.connection) : null,
      isolated: !!win.crossOriginIsolated,
      sharedArrayBuffer: typeof win.SharedArrayBuffer,
      webdriverFlagInWindow: "webdriver" in win,
      notificationPermission: (() => { try { return win.Notification?.permission; } catch { return "err"; } })(),
      cssSupportsAppearance: win.CSS?.supports?.("appearance: initial"),
    };
    res.tz = (() => {
      const date = new Date(); date.setDate(1); date.setMonth(0);
      const r = date.getTimezoneOffset(); date.setMonth(6); const i = date.getTimezoneOffset();
      return { jan: r, jul: i, diff: Math.abs(r - i), dateNow: Date.now(), perfNow: win.performance?.now() };
    })();
    res.url = { currentScript: document.currentScript === null ? null : { src: document.currentScript?.src, async: document.currentScript?.async, defer: document.currentScript?.defer }, location: location.href };
    return res;
  });
  console.log(JSON.stringify(out, null, 2));
} finally { await session.close(); }
