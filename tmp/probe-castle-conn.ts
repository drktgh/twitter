import { createVirtual } from "@drktgh/virtual";
const session = await createVirtual({ browser:"chrome-desktop", profile:"stealth", origin:"https://example.com", defaultNetworkMode:"block", seed:42, clockStartMs:1760000000000, bridgeBinaryPath:"/home/drktgh/github/drktgh/virtual/target/release/virtual_bridge" });
try {
  const out = await session.fnAsync(async () => {
    const win = window as any, nav = navigator as any;
    const r: any = {};
    r.conn = { present: !!nav.connection, type: nav.connection?.type, typeType: typeof nav.connection?.type, keys: nav.connection ? Object.keys(nav.connection) : null, proto: nav.connection ? Object.getPrototypeOf(nav.connection)?.constructor?.name : null, downlinkMaxIn: nav.connection ? "downlinkMax" in nav.connection : null, effectiveType: nav.connection?.effectiveType, rtt: nav.connection?.rtt, downlink: nav.connection?.downlink, saveData: nav.connection?.saveData };
    r.touch = { ontouchstartInWindow: "ontouchstart" in win, maxTouchPoints: nav.maxTouchPoints, msMaxTouchPoints: nav.msMaxTouchPoints };
    r.no = typeof nav.connection?.type === "string";
    r.location = { href: location.href, port: location.port, portType: typeof location.port, src: document.currentScript?.src ?? null };
    r.networkInfoProto = win.NetworkInformation ? Object.getOwnPropertyNames(win.NetworkInformation.prototype || {}) : null;
    r.vv = { width: win.visualViewport?.width, height: win.visualViewport?.height, screenWidth: win.screen?.width, screenHeight: win.screen?.height, innerWidth: win.innerWidth, innerHeight: win.innerHeight, outerWidth: win.outerWidth, outerHeight: win.outerHeight };
    return r;
  });
  console.log(JSON.stringify(out, null, 2));
} finally { await session.close(); }
