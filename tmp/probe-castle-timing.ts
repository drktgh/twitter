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
  const timing = await session.fn(() => {
    const perf: number[] = [];
    const date: number[] = [];
    for (let i = 0; i < 12; i++) perf.push(performance.now());
    for (let i = 0; i < 6; i++) date.push(Date.now());
    const t0 = performance.now();
    let x = 0;
    for (let i = 0; i < 1_000_000; i++) x += Math.imul(i, 7);
    const t1 = performance.now();
    const d0 = Date.now();
    let y = 0;
    for (let i = 0; i < 1_000_000; i++) y += i;
    const d1 = Date.now();
    // property read timings similar to Castle's now-delta measurements
    const nav = navigator as any;
    const a = performance.now();
    void nav.userAgent;
    void nav.platform;
    void nav.hardwareConcurrency;
    const b = performance.now();
    const c = performance.now();
    void (window as any).matchMedia("(min-width: 100px)");
    const d = performance.now();
    return {
      perf,
      perfDeltas: perf.slice(1).map((v, i) => Number((v - perf[i]!).toFixed(4))),
      date,
      dateDeltas: date.slice(1).map((v, i) => v - date[i]!),
      loop1mPerfMs: Number((t1 - t0).toFixed(4)),
      loop1mDateMs: d1 - d0,
      nativeReadMs: Number((b - a).toFixed(4)),
      matchMediaMs: Number((d - c).toFixed(4)),
      timeOrigin: performance.timeOrigin,
      dateNow: Date.now(),
      x: x > 0,
      y: y > 0,
    };
  });
  console.log("TIMING", JSON.stringify(timing, null, 2));

  await session.fn(() => {
    const win = window as any;
    const btn = document.createElement("button");
    btn.id = "probe-btn";
    btn.textContent = "probe";
    document.body.appendChild(btn);
    win.__ev2 = [];
    const types = [
      "pointerover",
      "pointerenter",
      "pointerdown",
      "pointerup",
      "pointermove",
      "mouseover",
      "mouseenter",
      "mousedown",
      "mouseup",
      "click",
    ];
    for (const t of types) {
      document.addEventListener(
        t,
        (e: any) => {
          win.__ev2.push({
            t: e.type,
            trusted: e.isTrusted,
            ctor: e.constructor?.name,
            pointerType: e.pointerType,
            pointerId: e.pointerId,
            isPrimary: e.isPrimary,
            button: e.button,
            buttons: e.buttons,
            hasCoalesced: typeof e.getCoalescedEvents === "function",
          });
        },
        true,
      );
    }
  });
  await session.input.click("#probe-btn");
  const events = await session.fn(() => (window as any).__ev2);
  console.log("CLICK_EVENTS", JSON.stringify(events, null, 2));
} finally {
  await session.close();
}
