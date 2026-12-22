# Castle SDK discoveries

Rolling notes while reverse-engineering the provided Castle JS SDK bundles and
checking them against `@drktgh/virtual` in the Twitter/Arena context.
Last updated: 2026-12-22.

## Sources / artifacts

- Original bundle: `/mnt/c/Users/Faiq Ahmad Nashshar/Downloads/castle-sdk-db7df1b73-cddbb1d2f3f75.js`
- First pass deobfuscation: `/mnt/c/Users/Faiq Ahmad Nashshar/Downloads/castle_sdk_unveiled.js`
  (1,566,633 bytes, 39,648 lines)
- Best deobfuscation so far: `/mnt/c/Users/Faiq Ahmad Nashshar/Downloads/castle_sdk_unveiled_1.js`
  (1,035,649 bytes, 27,020 lines; 633 named function declarations restored)
- Imported helper chunk: `/home/drktgh/github/drktgh/twitter/.cache/api-bundles/assets/c9f20275f3069.js`
  (rolldown runtime glue, not Castle transport)
- Framework under evaluation (read-only): `/home/drktgh/github/drktgh/virtual/`
- Consumer / login integration: `/home/drktgh/github/drktgh/twitter/`
- Experiment notes/logs (no secrets): `/home/drktgh/github/drktgh/twitter/tmp/`

## Public API / lifecycle

- Bundle is an IIFE that assigns `globalThis["@castleio/castle-js"]`.
- Only two public functions are exported:
  - `configure(options)` -> `Mf` (`castle_sdk_unveiled_1.js:12077`)
  - `createRequestToken()` -> `$$` (`castle_sdk_unveiled_1.js:25013`), which
    refreshes internal state (`hf()`, `Ti()`) and returns `jf()`.
- `jf()` (`castle_sdk_unveiled_1.js:9516`) is the fingerprint/token engine:
  - starts with `WB = 1; fr(); let now = performance.now()`
  - fills sparse fingerprint array `arr21` through many collectors/promises
  - finishes in the nested `.then` at ~11932–12072 with the token envelope.
- `configure` has real, readable names for some options and masked names for
  others:
  - readable: `onError`, `worker`, `css`, `pk`
  - masked storage-shaped key `"U{\tÛí»I"` -> assigns `Q$[0][3]`
  - masked cookie-domain key `"\n\x04\x16$2DVdz®"` -> assigns `Q$[0][13]`
  - `onError` -> `Q$[0][19]`, `worker` -> `Q$[0][8]`, `css` -> `Q$[0][10]`,
    `pk` -> `Q$[0][21]`
  - throws if `window` is undefined
  - defaults include a masked storage/cookie name and `expireIn = 34560000`
    (400 days if seconds; unit not confirmed)
  - missing `pk` throws `Castle: missing or wrong pk`
- `createRequestToken()` returns a Promise resolving to a large string token
  (observed ~7,065–7,113 chars on Twitter), not an object.

## Fingerprint array (`arr21`) and serializer

- `arr21` is a sparse array populated at indexes from 0 up to ~778. Values are
  numbers, booleans, strings, base64 strings, hashes, timing deltas, and object
  snapshots collected by dozens of async checks.
- Serializer is `hashString32_5` + `r`/`n` helpers defined inline at
  `castle_sdk_unveiled_1.js:11887–11968`. Despite the name it is a typed binary
  encoder, not a hash:
  - array prefix: varint element count, then each slot encoded recursively
  - tag `0`: `null`/`undefined` (also non-finite numbers)
  - tag `1`: string with any charCode > 255 -> varint length + UTF-16LE code
    units
  - tag `2`: canonical base64 string (strict round-trip check via `atob`/`btoa`)
    -> varint decoded length + raw decoded bytes
  - tag `3`: integer in 2^31..2^32-1 range -> 4-byte little-endian uint32
  - tag `4`: other finite number (negative or non-integer) -> 8-byte big-endian
    IEEE-754 float64
  - tag `5`/`6`: `false`/`true`
  - tag `7`: array -> varint length + recursive items
  - tag `8`: object -> `JSON.stringify` then varint length + UTF-16LE chars
  - tag `9`: Latin-1-only string (all charCodes <= 255) -> varint length + raw
    bytes
  - tag `10`: signed 32-bit integer in `[-2147483648, 2147483647]` -> zigzag
    varint (`(e << 1 ^ e >> 31) >>> 0`)
- `arr21[760]` is explicitly the base64-encoded elapsed time of collection:
  `encodeBase64_2(performance.now() - now)`.
- Values are produced through helpers `vr`, `_r`, `encodeBase64`,
  `encodeBase64_1`, `encodeBase64_2`, `hashString32*`, `Af`, `Si`, etc. Many
  values are mixed with constants via `Math.imul`, XOR, and rounding.

## Compression and token envelope

- Serialized `arr21` bytes are passed to `qB` at line 11846; `qB` is defined at
  `castle_sdk_unveiled_1.js:21448`.
  - `qB` is a custom JS DEFLATE-style/LZ77 compressor (length/distance tables,
    fixed Huffman-style code tables, bit writer) returning a Promise of a
    compressed `Uint8Array`.
- Final envelope built at `castle_sdk_unveiled_1.js:11932–12072`:
  1. Time-derived value: `now3 = Date.now()`, then method index computed from
     the obfuscated table resolves exactly to `"toString"` (`t_7=2490922848`,
     `t_8=9`, `t_12=0`, index 9) -> `t_18 = now3.toString()` (decimal
     millisecond timestamp string).
  2. `t_19 = encodeBase64(t_18)`; `t_20 = new TextEncoder().encode(t_19)`
     (ASCII bytes of base64-encoded timestamp value).
  3. `t_21 = obfuscate(compressed, t_18)`:
     - allocates `compressed.length + 24` bytes
     - bytes `0..3`: big-endian uint32 `n_12 = n - floor(n/2) = ceil(n/2)`
     - bytes `4..7`: big-endian uint32 `n_8 = floor(n/2)`
     - bytes `8..23`: four obfuscated 32-bit header/state words derived from an
       FNV-1a-style hash of `t_18` and the compressed bytes, mixed with
       `Math.imul`/xor-shift constants
     - bytes `24..`: compressed payload XORed with a rolling position-dependent
       keystream (`Math.imul`, xor-shift PRNG, byte index and state mixing) —
       obfuscation/checksum binding to timestamp, not real cryptography
  4. Outer binary: `u16le(len(t_20)) || t_20 || t_21` (if `t_20.length > 65535`
     returns empty bytes).
  5. Token string: `"zJANVSRR|" + base64(outer bytes)` (standard `btoa` over
     Latin-1 string conversion).
- No plaintext network endpoint, `fetch`, `XMLHttpRequest`, `sendBeacon`, or URL
  was found in the latest bundle; the token is returned to the host page/script,
  which is responsible for sending it to Castle/Twitter. Transport semantics on
  Castle's server side are still unknown.

## Environment / browser checks

### Cross-window iframe consistency (`li()`, ~lines 1040–1115)

- Creates hidden same-origin `<iframe>`, appends to `document.body`, reads
  `iframe.contentWindow`, then compares:
  - `new Date().getTimezoneOffset()` vs `new contentWindow.Date().getTimezoneOffset()`
  - `contentWindow.name = 1` and `typeof contentWindow.name`
  - `!!contentWindow.navigator.webdriver`
  - `navigator.platform` vs `contentWindow.navigator.platform`
  - `navigator.vendor` vs `contentWindow.navigator.vendor`
  - `navigator.userAgent` vs `contentWindow.navigator.userAgent`
- Removes the iframe in `finally`.

### Navigator / window / document probes

- Navigator:
  - `navigator.webdriver` (expected false)
  - `navigator.brave` incl. `isBrave.toString()` checks (~2840–2850, 16935–16938)
  - `navigator.platform`, `navigator.vendor`, `navigator.userAgent`,
    `navigator.languages`, `navigator.language`
  - `navigator.hardwareConcurrency` (15261, 16130)
  - `navigator.deviceMemory` (16330, 17586)
  - `navigator.credentials` (17511)
  - `navigator.permissions` (19503), `Notification.permission` (21356)
  - `navigator.pdfViewerEnabled` (21332)
  - `navigator.javaEnabled()` / `window.javaEnabled` (18348)
  - `navigator.plugins` / mime types (loop at ~23080)
  - `navigator.getBattery()` fields: `charging`, `chargingTime`,
    `dischargingTime`, `level` (17328, 19577)
  - `navigator.cpuPerformance` presence probe (25132)
  - `navigator.genspark` value probe (25200–25216)
  - `navigator.userAgentData` / `getHighEntropyValues` surface
  - read-only property accessor behavior and `Nf(...)` wrappers that detect
    getter throws/undefined/types
- Window / document / screen:
  - `window.innerWidth` vs `window.outerWidth` delta (15908)
  - `screen.width/height/availWidth/availHeight/availLeft/availTop/orientation`
    and consistency relations (15253, 15784, 17236, 17636, 20048, 20411, 20754)
  - `window.devicePixelRatio` (16315, 19385)
  - `window.visualViewport` and `visualViewport.scale` (19397–19405)
  - `window.matchMedia` (17478, 20233)
  - `window.fullscreenElement` (18177)
  - `window.outerWidth`/`outerHeight` ratios to screen/inner
  - `window.name` / `document.documentElement`
  - `document.wasDiscarded === true` probe (25302)
  - `window.styleMedia?.type` probe (25178)
  - `window.safari?.pushNotification` + `toString()` equals
    `"[object SafariRemoteNotification]"` check (25078+)
  - `window.chrome` presence check combined with smart-TV UA regex
    `/smart([-\s])?tv|netcast|SmartCast/i`
  - `window.javaEnabled`, `window.eval`, `attachShadow`, `openDatabase(null,...)`
  - automation/bot markers: `window.spawn`, `window.emit`,
    `window.__nightmare`, `window.Buffer`, `window.domAutomation`,
    `window.ActiveXObject`, `globalThis.process`, `node|io.js`,
    `typeof setImmediate === "function" && setImmediate.length === 4`,
    `typeof __dirname === "string"`
  - `Intl` integrity: `Object.setPrototypeOf(window.Intl, window.Intl)` test
  - native-function integrity probes for `Object.defineProperty.toString`,
    `Function.prototype.toString`, `Math` methods (`log`, `log1p`, `imul`,
    `max`, `min`, `abs`), `Date`, `JSON.stringify`, array
    `sort`/`map`/`join`, `Object.keys`/`getOwnPropertyNames`, `Number`
  - `performance.getEntriesByType` / navigation timing fields
    (`domainLookupEnd`, `connectEnd`, `responseEnd`, `secureConnectionStart`,
    `redirectCount`, `timeOrigin`)
  - storage tests: `localStorage`, full/quota behavior (16602, 17645)
- Feature/device surfaces also probed: canvas, WebGL, fonts, audio,
  media/streams, WebRTC-ish surfaces, service worker/cache, screen orientation,
  deviceorientation events.

### Events / telemetry listeners

- `document.addEventListener("DOMContentLoaded", ...)` (~3783),
  `window.addEventListener("load", ...)` (~3806, 670).
- Event listeners installed around `castle_sdk_unveiled_1.js:25868+` for:
  - `animationstart`, `input`, `copy`, `cut`, `paste`, `compositionend`,
    `fullscreenchange`, `select`, `play`, `seeked`, `volumechange`, `click`,
    pointer/mouse/key/touch events, `deviceorientation`,
    `deviceorientationabsolute`, and more (DOM input/lifecycle telemetry).
- Telemetry inspects event properties including `isTrusted`, `pointerType`,
  `getCoalescedEvents()`, pointer/mouse/key/touch fields.
- Input/autofill telemetry (`HX` table, ~22600+): flags on `input` events whose
  target is an editable `input` with type in
  `email|hidden|password|tel|text`, checks `inputType`/`data`/`animationName`
  (`onautofillstart`, `insertReplacementText`).
- Clipboard telemetry (`HX[3]`, ~22648): reads `event.clipboardData.getData(...)`
  and tests for email, phone, SSN, and credit-card patterns; sets flags
  `4096` (email), `8192` (phone), `32768` (SSN), `16384` (credit card).
- Clipboard permission names (`clipboard-read`, `clipboard-write`) and
  `microphone` permission are checked around 18442, 21165, 23049–23059.

### Canvas / fingerprint probes

- `YQ(canvas, ctx)` (`castle_sdk_unveiled_1.js:23121`):
  - sets canvas 400x200, `globalCompositeOperation = "multiply"`, draws three
    colored arcs (`#f0f`, `#0ff`, `#f70`) with multiply, then `#70f` arc twice
    with `fill("evenodd")`.
  - result is hashed via `qQ(e)` (canvas `toDataURL()` hash, with
    `__canvas_error__:data_url_failed` fallback and base64/`toString(16)` output).
- Also uses text rendering probe (`fillText("Yxskaftbud, ge vår WC-zonmö IQ-hjälp. 😄")`)
  and likely WebGL/font probes elsewhere.

### Timing / anti-debug

- `performance.now()` is captured around almost every check block and the
  elapsed deltas are mixed into `arr21`/state; `arr21[760]` is the total
  collection duration (base64).
- Event-handler entries and `.then` callbacks also capture `performance.now()`
  deltas (e.g. `VI`, `rz`, `tz` state bits).
- Native-code / prototype / getter checks are spread across the bundle to
  detect monkey-patching or proxy-backed globals.

### Sentinels / explicit automation traps

- `document.addEventListener("__playwright_mark_target__", ...)` at line 22512:
  removes itself and sets flag `TX = true`.
- WebSocket marker check: `"__pwWebSocketDispatch" in window` at line 15465.
- Other explicit probes listed above: `__nightmare`, `domAutomation`,
  `__dirname`, `setImmediate.length`, `webdriver`, `Buffer`, `process`,
  `window.spawn`, `window.emit`, `ActiveXObject`, smart-TV UA, `genspark`,
  `cpuPerformance`, `safari.pushNotification`.

## Framework comparison against `@drktgh/virtual`

Twitter creates the session via `createVirtual(...)` in `src/runtime/session.ts`
with `profile: "stealth"`, configurable browser preset (default
`chrome-desktop` from identities), `seed` (now fixed at `42` in working tree),
and `profileOverrides` for timezone/locale. Verified coverage in the framework
(`packages/bootstrap/src/browser/*` and `crates/virtual/src/ops/bootstrap.js`):

- Navigator/native surface:
  - `webdriver` false, `cookieEnabled` true, `pdfViewerEnabled` true,
    `javaEnabled()` false, `vendor`/`platform`/`language(s)` from profile.
  - `deviceMemory`, `hardwareConcurrency`, `userAgentData` with
    `getHighEntropyValues` implemented and probe-logged; client hints/UA brands
    from profile (`crates/virtual/src/config.rs`, `navigator.rs`).
  - `connection` (NetInfo object) when `expose_connection` (true for Chromium
    presets); `performance.memory` when `expose_performance_memory` (true).
  - `getBattery()` implemented as `Promise.resolve({charging:true,
    chargingTime:0, dischargingTime:Infinity, level:1})`.
  - `navigator.brave` only when `expose_navigator_brave` (BraveDesktop preset);
    absent on ChromeDesktop (matches Chrome).
  - `navigator.gpu` mocked when `expose_window_chrome` (Chromium presets);
    `window.chrome` exposed when `expose_window_chrome` true.
  - permissions, credentials, mediaDevices, storage, locks, clipboard,
    service worker, notification etc. APIs exist in bootstrap.
  - `navigator.cpuPerformance` is defined on all Chromium presets via
    `installBadgingAndCpu` (`chrome-apis.ts:324`, `bootstrap.js:5583`) returning
    `profile.cpu_performance ?? 3`, because `expose_window_chrome` defaults true.
- Window/screen/viewport:
  - coherent profile values: inner/outer/screen/avail/dpr/colorDepth/orientation;
    default Chrome desktop profile inner 1440x900, outer 1440x988, screen
    1920x1080, avail 1920x1040, dpr 1, hardwareConcurrency 8, deviceMemory 8.
  - `visualViewport` plain object with `scale` (profile `viewport_scale`, default
    1, overridable), width/height, addEventListener no-ops.
  - `matchMedia` implemented via media-query evaluator.
  - `window.name` accessor supported and iframe initial name linkage exists.
  - `window.styleMedia` exposed as `{ type: "screen", matchMedium() }`
    (`window.ts:86`); `window.safari` only for Safari presets with
    `expose_window_safari`; `window.safari.pushNotification` mock at
    `window.ts:1321`.
- DOM/iframes:
  - iframe support with `getContentWindow`/`getContentDocument` and realm
    creation exists (`crates/virtual/src/ops/bootstrap.js:15249+`,
    `packages/bootstrap/src/dom/frames.ts`), same profile/clock data passed to
    frames; cross-origin proxy path exists.
  - DOM/CSSOM/computed styles/MutationObserver/canvas/WebGL/fonts support exists.
- Events:
  - `VirtualEvent` has `isTrusted`; internal native input/event dispatch sets
    `_trusted: true` (`packages/bootstrap/src/browser/events.ts:1162+`,
    `crates/virtual/src/lib.rs:920–1004`), programmatic events default false.
  - `PointerEvent` exists with `pointerType` and `getCoalescedEvents()`
    returning `[this]` for `pointermove`.
  - Mouse/click/focus input paths synthesize events with `_trusted: true`.
- Confirmed gaps / high-priority mismatches (see dynamic probe results below):
  1. **Pointer events are missing from synthetic input.** `session.input.moveMouse`
     and `session.input.click` dispatch only trusted `MouseEvent`s
     (`mousemove`, `mousedown`, `mouseup`, `click`); no `PointerEvent`s are
     emitted (`pointerover`, `pointerenter`, `pointermove`, `pointerdown`,
     `pointerup` are all absent), so `getCoalescedEvents`/`pointerType` telemetry
     never fires. Castle explicitly listens for pointer/mouse/key/touch events
     and inspects `pointerType`/`getCoalescedEvents()`. `mousedown` also had
     `buttons: 0` (real Chrome uses `buttons: 1` on mousedown).
  2. **`navigator.cpuPerformance` is always present on Chromium presets**
     (`installBadgingAndCpu`, `chrome-apis.ts:324`, `bootstrap.js:5583`), value
     `3` in the local probe. Castle explicitly probes
     `"cpuPerformance" in window.navigator` (line 25132); if real Chrome lacks
     this nonstandard property, this is an anomaly flag. Consider exposing only
     for presets that legitimately have it.
  3. **`window.styleMedia` is always exposed** as a `StyleMedia` instance with
     `type: "screen"` and `matchMedium()` (`window.ts:86`). Castle probes
     `window.styleMedia?.type` (line 25178); verify whether target Chrome has it
     (modern browsers typically expose `matchMedia`, not `window.styleMedia`).
  4. **`getBattery()` returns a plain object**: own keys
     `charging/chargingTime/dischargingTime/level`, prototype `Object.prototype`,
     no `addEventListener`/BatteryManager API. Values are plausible
     (`true/0/Infinity/1`), but the missing prototype/event surface is detectable.
  5. **`visualViewport` is a plain `Object`** with `scale: 1` and own no-op
     listener functions, not a `VisualViewport`/EventTarget instance; Castle
     reads `.scale` (line 19397).
  6. **Clock shape:** `Date.now()` stayed frozen at `clockStartMs`
     (1760000000000) across synchronous evaluation, and `performance.timeOrigin`
     equals the same value. `performance.now()` did advance in fractional
     sub-millisecond steps (0.1–0.6 ms increments; 1M-iteration loop ≈ 0.2 ms),
     with a synthetic-looking irregular pattern. Castle measures
     `performance.now()` around almost every check and encodes timing deltas
     (including `arr21[760]`); any `Date.now()`-based freshness/window checks are
     also affected while synchronous code does not advance the date clock.
  7. Iframe consistency (`li()`) **passed** in the local stealth probe: top and
     iframe timezone offsets both `0`, `navigator.webdriver` false in iframe,
     platform/vendor/userAgent equal, and `contentWindow.name = 1` read back as
     string `"1"`. Continue to re-check on real booted page/profile overrides.
  8. Bot/environment markers are absent as expected: `brave`, `genspark`,
     `safari`, `spawn`, `emit`, `__nightmare`, `domAutomation`, `Buffer`,
     `process`, `openDatabase`, `ActiveXObject`, `setImmediate`, `__dirname` are
     all undefined/absent; `document.wasDiscarded` is `false` (Castle flags only
     `=== true`). `window.chrome` is present. Good parity.
  9. `Intl`/Math/Date/JSON/Array native toString integrity: framework masks
     native functions in stealth (`[native code]`); verify `Object.defineProperty.toString`
     checks and `typeof setImmediate` etc. do not see proxy artifacts.
  10. `navigator.userAgentData` brand/version consistency with UA string and
      `getHighEntropyValues` response fields; local probe saw brands Chromium
      158 / Not.A/Brand 24 / Google Chrome 158 and platform Windows with UA
      Chrome/158.0.0.0; verify Castle's checks accept them.
  11. Keyboard telemetry (`session.input.type`) not yet dynamically captured;
      Castle's input/keyboard handlers expect trusted key/touch/pointer events
      with realistic fields. Verify `KeyboardEvent` `key`/`code`/`keyCode`/
      `which`/`isTrusted` and touch events if mobile presets are used.
- Note: `packages/bootstrap/src/browser/navigator.ts` fallback properties are
  only added if no native `Navigator` exists; the Rust native bootstrap path
  (`crates/virtual/src/ops/bootstrap.js`) has its own `installNavigator` and is
  the path used with `virtual_bridge` in Twitter. Check the Rust path (e.g.
  `installChromiumNavigator` at `bootstrap.js:6020`, `installNavigator` at
  `bootstrap.js:6235`) when validating anything above.

## Dynamic probe results (local `@drktgh/virtual`, no network)

Probe scripts (untracked): `/home/drktgh/github/drktgh/twitter/tmp/probe-castle-surface.ts`
and `tmp/probe-castle-timing.ts`. Session config: `browser: "chrome-desktop"`,
`profile: "stealth"`, `seed: 42`, `origin: "https://example.com"`,
`defaultNetworkMode: "block"`, `clockStartMs: 1760000000000`, release bridge
binary, session closed in `finally`.

- Surface values observed:
  - `webdriver=false`, `cookieEnabled=true`, `pdfViewerEnabled=true`,
    `javaEnabled()=false`, `vendor="Google Inc."`, `platform="Win32"`,
    `hardwareConcurrency=8`, `deviceMemory=8`.
  - UA: Chrome/158.0.0.0 Windows; `userAgentData.brands` =
    `[Chromium 158, Not.A/Brand 24, Google Chrome 158]`, `mobile=false`,
    `platform="Windows"`; `getHighEntropyValues` is a function.
  - `navigator.cpuPerformance` present, value `3`; `"brave" in navigator` false;
    `"genspark" in navigator` false; `window.chrome` present; `window.safari`
    absent; `window.styleMedia` present as `StyleMedia` with
    `type="screen"`, `matchMedium` function.
  - `visualViewport` = plain `Object`, `scale=1`, has `addEventListener`
    function (own no-op).
  - `screen` 1920x1080 avail 1920x1040 colorDepth 24; inner 1440x900, outer
    1440x988, dpr 1.
  - `document.wasDiscarded=false`; `spawn`, `emit`, `__nightmare`,
    `domAutomation`, `Buffer`, `process`, `openDatabase`, `ActiveXObject`,
    `setImmediate`, `__dirname` all undefined/absent.
  - `getBattery()` resolved to plain object with own keys
    `charging:true`, `chargingTime:0`, `dischargingTime:Infinity`, `level:1`,
    prototype `Object.prototype`, no `addEventListener`.
- Iframe probe (created hidden iframe, appended to body, then removed):
  - `hasCw=true`, top/iframe timezone offset equal (both 0),
    `iframe navigator.webdriver=false`, platform/vendor/userAgent all equal,
    `typeof name` before `"string"`, after `contentWindow.name = 1` value `"1"`
    (string). Castle's `li()` comparisons pass in this setup.
- Input probe (`session.input.moveMouse({to:[300,300],organic:true})` twice):
  - Captured only trusted `MouseEvent` `mousemove` events (constructor
    `"MouseEvent"`, `isTrusted=true`, `buttons=0`, `clientX/Y` interpolated).
  - No `pointermove`, `pointerdown`, `pointerover`, `pointerenter` events at
    all; no `getCoalescedEvents` method on the emitted events.
  - `session.input.click("#probe-btn")` emitted trusted `mousedown`,
    `mouseup`, `click` as `MouseEvent` only; no pointer events; both
    `mousedown` and `mouseup` reported `buttons: 0`.
- Timing probe:
  - `Date.now()` returned exactly `1760000000000` for all 6 immediate calls and
    after two 1M-iteration loops (`dateDeltas` all 0; `loop1mDateMs=0`).
  - `performance.timeOrigin = 1760000000000`; `performance.now()` samples
    advanced between calls (e.g. `[120.6, 120.8, 121.4, 122, 122.4, 122.7, 123,
    123.5, 123.7, 123.8, 124.1, 124.4]`, deltas `[0.2, 0.6, 0.6, 0.4, 0.3, 0.3,
    0.5, 0.2, 0.1, 0.3, 0.3]`), 1M-iteration loop ≈ 0.2 ms, native property
    reads ≈ 0.4 ms, `matchMedia` ≈ 0.6 ms.
- Takeaway: the local virtual surface is broad and coherent, but Castle's
  pointer-event telemetry and clock behavior are the clearest runtime
  discrepancies found so far, alongside `cpuPerformance`/`styleMedia` presence
  and plain-object `getBattery`/`visualViewport` shapes.

## Additional local check probes (`tmp/probe-castle-checks*.ts`, no network)

Scripts/logs: `tmp/probe-castle-checks.ts` and `-production.ts` (overrides:
timezone `UTC`, language `en-GB`, languages `[en-GB, en-US, en]`, Intel UHD
WebGL vendor/renderer), logs `tmp/probe-castle-checks.log` and
`tmp/probe-castle-checks-production.log`. Same results except profiled WebGL.

- Anti-debug/error normalizer: `mi()` returns `80` (`err.message.length` 51
  + 29) in both profiles. `gi()` requires `mi() === 80`; `cz` and `mz` also gate
  on `mi() === 80`; `iz` early-returns only when `mi() === 58`. So the virtual
  `toFixed(-1)` RangeError message length is the expected Chrome value.
- Gzip: `CompressionStream("gzip")` over an empty Blob yields 20 bytes
  `1f 8b 08 00 00 00 00 00 0a 03 00`; `bytes[9] = 10` (OS byte). This matches
  Windows; the framework polyfill intentionally sets OS byte from
  `navigator.platform` (`Win* -> 0x0a`, Mac -> `0x13`, else `0x03`).
- Client hints: empty `getHighEntropyValues([])` returns only
  `brands/mobile/platform` (Chrome parity); full hints return
  `architecture="x86"`, `bitness="64"`, `model=""`, `platformVersion="19.0.0"`,
  `uaFullVersion="158.0.8127.109"`, `wow64=false`, `fullVersionList` Chromium
  158.0.8127.109 / Not.A/Brand 24.0.0.0 / Google Chrome 158.0.8127.109.
- Permissions: all 22 names queried by Castle resolve. `granted`:
  accelerometer, background-fetch, background-sync, clipboard-write, gyroscope,
  keyboard-lock, magnetometer, payment-handler, pointer-lock,
  screen-wake-lock, storage-access. `prompt`: camera, clipboard-read,
  display-capture, geolocation, idle-detection, local-fonts, microphone, midi,
  persistent-storage, window-management. `denied`: periodic-background-sync.
  `Notification.permission="default"` and `permissions.query({name:
  "notifications"})` returns `state="prompt"`; Castle `oz` requires both
  permission `denied` and query state `prompt`, so virtual yields false.
- Sandbox/iframe: sandboxed iframe (`sandbox="allow-scripts"`) reading
  `contentWindow.navigator` throws `SecurityError` as expected; normal iframe
  works (`cz` consistency check should pass).
- Storage: `localStorage` set/read/remove succeeds (`lz`). 
  `navigator.webkitTemporaryStorage.queryUsageAndQuota` returns usage 0,
  quota 10,740,182,400 bytes (= 10,240 MiB). `performance.memory` has
  `jsHeapSizeLimit=536,870,912` (512 MiB), so `mz`'s test
  `round(jsHeapSizeLimit/1MiB)*2 > round(quota/1MiB)` is `1024 > 10240` = false.
- `navigator.mediaDevices.enumerateDevices()` returns 3 devices
  (`audioinput`, `videoinput`, `audiooutput`); own keys
  `deviceId,kind,label,groupId`. Castle `hz` sets all four booleans
  (`audioinput`/`audio`/`videoinput`/`audiooutput`) to true.
- Surface misc: `platform="Win32"`, `product="Gecko"`, `vendor="Google Inc."`,
  `appVersion` Chrome/158 Windows, hardwareConcurrency 8, deviceMemory 8,
  plugins 5, mimeTypes 2.
- Adblock probe: a hidden DOM element matching `#Box-Banner-ads` stays
  `connected=true` with `offsetParent=BODY`, rect 100x24, `offsetHeight=24`;
  Castle's `Pfe()` selector table has 42 groups / 114 selectors (line 23312);
  `lfe`-style permission list covers 22 names (near line 23045). Virtual layout
  does not falsely hide these elements.
- RTC probe: candidates `host` mDNS UUID `.local:54321` UDP (relatedAddress
  null) and `srflx` `86.98.14.23:62000` UDP with `relatedAddress="0.0.0.0"`;
  gathering states `gathering -> complete`, signaling
  `stable -> have-local-offer`, ICE connection stays `new`; SDP contains UDP
  and DTLS/SCTP. Note: framework `storage-crypto.ts` comment records
  `relatedAddress="0.0.0.0"` as measured on real Chrome 158 Windows, so this
  value is not by itself anomalous.

## Additional worker / canvas / WebGPU probes

Scripts/logs: `tmp/probe-castle-workers*.ts`,
`tmp/probe-castle-az-workers.ts`, plus logs in `tmp/probe-castle-*.log`.

- WebGL: main canvas and `OffscreenCanvas` both expose WebGL with identical
  `unmaskedVendor/unmaskedRenderer`; profile overrides propagate to workers.
  Default profile: `ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0
  ps_5_0)`, vendor `Google Inc. (NVIDIA)`; production-like override: Intel UHD
  `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A9) Direct3D11 vs_5_0 ps_5_0,
  D3D11)`, vendor `Google Inc. (Intel)`. 35 extension names exposed.
- WebGPU (`navigator.gpu`): adapter exists, `isFallback=false`, 21 features,
  13 `wgslLanguageFeatures`; `info` default `architecture="ampere"`,
  `vendor="nvidia"`, production-like `architecture="gen-12lp"`,
  `vendor="intel"`; 36 prototype limit keys after excluding
  `maxInterStageShaderComponents`; limit hash `639206892` in both profiles.
  Castle sends only vendor/architecture/numFeatures/isFallback/limits string.
- Canvas: `uz` 200x200 canvas `toDataURL` -> Image -> drawImage/getImageData
  roundtrip has pixel diff 0 over 160,000 bytes. Exact Castle `az` probe
  (10x10 random `createImageData`, RGB sum before vs after PNG data-URL
  Image load, `Math.abs(decodedSum - originalSum)`) returns `0` (e.g. sums
  39060 and 39159 across runs; data URL prefix `data:image/png;base64,`,
  natural 10x10, diff 0).
- Worker probes:
  - Inline `Worker` from Blob works and receives messages; custom payload
    reports `[4,false,~0.2ms]`.
  - `SharedWorker` works; port starts and returns fingerprint array.
  - Exact Castle worker scripts extracted verbatim:
    - debug worker (line 13328, 314 chars): `self.onmessage=function(){try{var
      e="undefined"!=typeof performance&&"function"==typeof
      performance.now,n=e?performance.now():Date.now();debugger;var
      r=e?performance.now():Date.now(),o=new Array(3);o[0]=4,o[1]=!1,o[2]=r-n,self.postMessage(o)}catch(e){var
      a=new Array(3);a[0]=5,a[1]=!1,a[2]=e,self.postMessage(a)}};`
      -> virtual worker returns `[4,false,0.20000000000001705]`.
    - shared collector (line 14411, 920 chars): `onconnect` gets port,
      `"start"` triggers 13-element array:
      `[2,false,userAgent,JSON.stringify(brands),mobile,platform,
      architecture||"NA",bitness||"NA",model||"NA",platformVersion||"NA",
      uaFullVersion||"NA",JSON.stringify(fullVersionList)||"NA"]`; if no
      `userAgentData` sets index 12 `"NA"`. Virtual returns
      `[2,false,UA,brandJSON,false,"Windows","x86","64","NA","19.0.0",
      "158.0.8127.109",fullListJSON,null]` (index 12 null because
      `userAgentData` exists and index 12 was never assigned).
    - fingerprint collector (line 22830, 1030 chars, `ofe`): sends first
      message `[1,true,UA,platform,deviceMemory||undefined,
      hardwareConcurrency||undefined,language||...,languages||[],
      unmaskedVendor,unmaskedRenderer]` (Firefox branch uses plain
      `getParameter(RENDERER/VENDOR)`; Chromium uses
      `WEBGL_debug_renderer_info`), then second message
      `[3,false,highEntropyValues]` with hints
      `["architecture","bitness","model","platformVersion","wow64",
      "uaFullVersion"]`. Virtual returns both messages; NVIDIA profile gives
      `"Google Inc. (NVIDIA)"` / RTX 3060 string, Intel profile gives Intel UHD
      strings; second message includes brands, mobile, platform, platformVersion
      19.0.0, fullVersionList, x86/64/model ""/wow64 false.
- Battery post-processing helpers on virtual `getBattery()` shape
  (`charging=true, chargingTime=0, dischargingTime=Infinity, level=1`):
  - `fz` resolves the BatteryManager-like object (or sentinel string
    `kc7i3453n` on unavailable/throw/reject; helper cases also recognize
    `fjpy4fsc`).
  - `vce(obj)` reads `dischargingTime` via `Nf`: Nf returns `[0, value]` for
    defined non-null; vce returns Infinity; `arr21[183] = vr(vce)` where
    `vr(Infinity)` treats `Infinity >>> 0 = 0` -> result `2133`.
  - `aae(obj)` reads `charging` -> returns `true`;
    `arr21[365] = _r(true)` -> signed int32 `-1073741697`.
  - `die(obj)` reads `chargingTime` -> returns `0`;
    `arr21[416] = _r(0)` -> `-1610612609`.
  - `rie(obj)` reads `level` -> `Math.round(level*1e3)/1e3 = 1`; its hash
    `Math.imul(1000 ^ 0xd8896657, 0x516edbb) + 0x8935c9c1 >>> 0` =
    `1647243078` (this is arr21[425]).
  - Nf status codes: `[1,null]` when object null, `[2,undefined]` when nullish
    or missing property (`e==null` returns `[2,undefined]` for undefined,
    `[1,null]` for null), `[3,null]` when property value null, `[0,value]`
    otherwise. Helpers collapse missing/exception cases to fixed sentinel
    numbers exposed via vr/_r.
- Helper/mapping line map additions:
  - `mi` 1147, `hi` 1160, `gi` 1170, `_i`~1182, `vi`~1189, `hs` 3919,
    `aee` 3935, `hashString32_4` 3939, `_s` 3946, `vs` 3986,
    `vr` 783, `_r` 779, `Nf` 13052.
  - Checks: `iz` 13313, `az` 13350, `oz` 13456, `sz` 13477, `cz` 13592,
    `lz` 13643, `uz` 13695, `dz` 13831, `fz` 13852, `pz` 13884,
    `mz` 14185, `hz` 14239, `gz` 14347, `_z` 14463, `extractError2` 14520,
    `yz` 14608, `bz` 14639, `xz` 14669.
  - `arr21` index assignment block 12135–12347 (maps checks to 3/4/31/34/41/...
    678) and event block 25868+.
  - `Pfe` selector table 23312 (42 groups, 114 selectors); battery helpers
    `rie` 17238, `die` 17315, `aee` 17662, `vce` 19564; permission list near
    `lfe` line 23045 (22 names); worker script literals at 13328, 14411, 22830.

## Anti-automation / engine classification block (`fI`–`XF`, lines 25024–25867)

- `$$`/`createRequestToken` refreshes two state refs (`arr25[20][2][3]=hf()`,
  `arr26[9][1][0]=Ti()`) then returns `jf()`; token emission is local, no
  network call inside the bundle.
- `MQ` at line 23014 classifies engine/runtime from
  `e = (Array(-1) error.message.length) + Function.toString().length`.
  Branches: `i = e===57` -> `MQ[1][2][1]`; `a = e===61` -> `MQ[2][1]`;
  `o = e===83` -> `MQ[0][4][3][2]`; `s = e===89` -> `MQ[1][4][8]`;
  `c = e===91||e===99` -> `MQ[0][6]`.
  - Virtual probe (`tmp/probe-castle-props.ts`): message
    `"Invalid array length"` length 20, `Function.toString()` =
    `"function Function() { [native code] }"` length 37 => `e=57`, so
    `MQ[1][2][1]=true` and all other MQ flags false.
- `dI` builds a 14-bit composite `arr21[8]` (uint32) at line 25062–25126:
  - bit0: smart-TV UA regex AND `MQ[1][2][1]` AND (`Uo()` or `!("chrome" in
    window)`); Uo (`line 3529`) = `"plugins" in navigator && plugins.length===0`.
    Virtual: false.
  - bit1: `window.safari?.pushNotification` exists and its `toString()` equals
    `"[object SafariRemoteNotification]"`; virtual false.
  - bit2: Firefox Gecko UA regex; virtual false.
  - bit3: `MQ[1][2][1]`; virtual true.
  - bit4: `(function(){ return false }() ? 1 : 0) ^ 1`; always 1.
  - bit5: Node/browser-global marker (`global==="[object global]"`,
    `process==="[object process]"`, process.release.name node/io.js,
    `setImmediate.length===4`, `typeof __dirname==="string"`); virtual 0.
  - bit6: `openDatabase(null,null,null,null)` throws? (`^1` of success);
    virtual 1 (undefined -> throws).
  - bit7: `jB()` (=`Uo` at line 21393: plugins present and length 0); virtual 0
    (plugins length 5).
  - bit8: `window.spawn` truthy; virtual 0.
  - bit9: `!window.emit`; virtual 1. bit10: `!window.__nightmare`; virtual 1.
    bit11: `!window.Buffer`; virtual 1. bit12: `!window.domAutomation &&
    !window.domAutomationController`; virtual 1. bit13:
    `!MQ[1][4][8]`; virtual 1.
  - Expected virtual value: bits {3,4,6,9,10,11,12,13} =
    `8+16+64+512+1024+2048+4096+8192 = 15960`.
- Specific feature/probe slots observed in `fI`–`XF`:
  - `arr21[5]` = `_r(ii()[0][3][6])`: hidden absolute div with masked id and
    `position:absolute;left:-99999px;visibility:hidden;pointer-events:none`
    matches `zIndex==="2147483647" && minHeight==="32px"` (extension/blocker
    CSS trap); virtual false.
  - `arr21[21]` = `Fn("cpuPerformance" in navigator)` -> `"QAul"` if present,
    `"ja"` otherwise. Virtual = `"QAul"` (flag for review vs real Chrome).
  - `arr21[26]` = `_r(!!navigator.webdriver)`; virtual `_r(false)=-1610612609`.
  - `arr21[33]` = `encodeBase64_1(window.styleMedia?.type ?? "")`; virtual
    `"screen"` encoded.
  - `arr21[44] = oi(a$[0][1][0][6] === null ? 2565199309 :
    a$[0][1][0][6])` where `oi(e)` records `_r(e)`. `a$` snapshots
    `document.currentScript` at bundle load; `a$[0][1][0][6]` is
    `currentScript.defer === true`, or null when absent. With no
    currentScript, slot 44 = `_r(2565199309) = 1394391865`; with a script it is
    `_r(defer boolean)`.
  - `arr21[75]` = `encodeBase64_1(so().map(bool=>"1"/"0").join(""))`,
    feature-detection vector; virtual `so` is in `castle_sdk_unveiled_1.js`
    around 2523.
  - `arr21[99]` = `Wn(window.ActiveXObject.toString !== undefined)` -> false
    virtual (throws -> false).
  - `arr21[177]` = `_r(document.wasDiscarded === true)` -> `_r(false)` virtual.
  - `arr21[196]` = `encodeBase64(String===null ? "srlelb6" : "oypjnb")`;
    virtual encodes `"oypjnb"`.
  - `arr21[205]` = `encodeBase64_1(Intl.DateTimeFormat().resolvedOptions()
    .locale)`; virtual encodes resolved locale.
  - `arr21[272]` = `vr(text pixel-diff probe)`: creates 800x15 canvas, draws
    random 62-char `Da()` string (Fisher-Yates shuffle of `0-9A-Za-z`) at
    (20,10), measures width, draws `s+" "+s` on second canvas, sums
    `Math.abs(data1-data2)` over pixels; virtual probe with representative
    string gave diff 0.
  - `arr21[290]` = `boe()`: `MQ[2][1] ? "sjQ" : "c"`; virtual `"c"`.
  - `arr21[300]` = `Yr(HTMLVideoElement.prototype has getVideoPlaybackQuality
    && no masked window prop)`; virtual true (`hasVideoPlaybackQuality` true).
  - `arr21[303]` = `vr(Br(Headless in UA || appVersion))`; virtual
    `Headless` absent -> `vr(false)=2133`.
  - `arr21[332]` = `vr(ii()[1][2][0])` = `vr(getComputedStyle(div)
    .getPropertyValue(maskedProp) !== "")`; virtual false for unknown/masked
    property (=>2133).
  - `arr21[338]` = `vr(Jt(gi(vi()) || false))`: `vi`=
    `HTMLCanvasElement.prototype.toDataURL`; `gi` requires `mi()===80` and
    `Object.setPrototypeOf(fn,fn)` not throwing cyclic error; virtual true
    (=> `vr(true)=2132`).
  - `arr21[356]` = `encodeBase64(navigator.language)`.
  - `arr21[358]` = `Hn(!!window.onhelp)`; virtual `window.onhelp` undefined ->
    false.
  - `arr21[367]` = `_r(window.outerHeight - window.innerHeight)`; virtual 88
    (988-900) -> `_r(88)=-1610612598`.
  - `arr21[384]` = `vr(YX.hidden)`: YX is input-type flag table
    (`{email,hidden,password,tel,text}` initialized false at 22611); virtual
    `vr(false)=2133`.
  - `arr21[393]` = `encodeBase64_1(undefined.b error.message)`; virtual message
    `"Cannot read properties of undefined (reading 'b')"` (V8 wording).
  - `arr21[420]` = `vr(_o())`; `_o` wraps `sfe()` (line 22831): 80x60 canvas
    draws multilingual strings (including `္ဓ`, `မြန်မာစာ`, `བོད་ཡིག`)
    with Arial 170px and returns `canvas.toDataURL().length`; `vr(length)`.
  - `arr21[429]` = `Rn("setAppBadge" in navigator) ? "y" : "HXFN"`; virtual
    `setAppBadge` present -> `"y"`.
  - `arr21[440]` = `Gr(window.chrome?.runtime probe)`: tries
    `new runtime.sendMessage()` / `new runtime.connect()`; `Gr` maps true to
    14703 else 5985. Virtual `chrome.runtime` absent -> 5985.
  - `arr21[478]` = `vr(new Date().getTimezoneOffset())`; virtual UTC 0 ->
    `vr(0)=2133`.
  - `arr21[584]` = `("opr" in window || "opera" in window) ? "W" : "qQIX"`;
    virtual `"qQIX"`.
  - `arr21[590]` = `Wr(CSS.supports("appearance: initial") && !("ContentIndex"
    in window))` -> 57482 if true else 56640; virtual true (`CSS.supports`
    true, ContentIndex absent) -> 57482.
  - `arr21[618]` = `encodeBase64(CanvasRenderingContext2D.prototype
    .getImageData.apply(undefined,[0,0,1,1]) error.message)`; virtual
    `"Illegal invocation"`.
  - `arr21[620]` = `navigator.oscpu ? "RVcQ" : "Vg"`; virtual undefined ->
    `"Vg"`.
  - `arr21[622]` = `ut(scanWindowForPuppeteerInstrumentation)`: iterates
    own enumerable window props, flags getter functions or functions whose
    `toString()` includes `"callPuppeteer.callbacks"` (Puppeteer trap);
    virtual expected false. Also separate helper at line 22512 listens for
    `__playwright_mark_target__`.
  - `arr21[685]` = `bf(hashString32(JSON.stringify(arr21[300])).slice(4,8))`.
- Additional virtual-props probe results
  (`tmp/probe-castle-props.ts` / `.log`):
  - `MQ` value 57; CSS `zIndex="auto"`, `minHeight="0px"`, match false.
  - `CSS.supports("appearance: initial")=true`; `"ContentIndex" in window`
    false; `window.chrome.runtime` absent; `"setAppBadge" in navigator` true;
    `navigator.oscpu` undefined; `typeof window.onhelp="undefined"`;
    `navigator.plugins.length=5`.
  - `undefined.b` message exact `"Cannot read properties of undefined
    (reading 'b')"`; `getImageData.apply(undefined,[0,0,1,1])` message
    `"Illegal invocation"`.
  - `document.hidden=false`, dpr 1, screen.availWidth 1920,
    `HTMLVideoElement.prototype` has `getVideoPlaybackQuality` true.
  - `visualViewport` own keys: `width,height,offsetLeft,offsetTop,pageLeft,
    pageTop,scale,onresize,onscroll,addEventListener,removeEventListener`
    (plain object, no EventTarget prototype/prototype methods beyond own
    no-ops).
  - text canvas probe (representative 9-char string) pixel diff 0, measured
    width 52; `Da()` 62-char random string makes content unpredictable per
    token but rendering should be self-consistent.
  - `_r`/`vr` transforms: `_r(false/0)=-1610612609`, `_r(true/1)=-1073741697`,
    `vr(false/0)=2133`, `vr(true/1)=2132`, `_r(88)=-1610612598`.

## Event telemetry map (listeners installed at lines 25868–27020)

- Listener registration order / event names:
  `animationstart`, `input`, `copy`, `cut`, `paste`, `compositionend`,
  `fullscreenchange`, `select`, `play`, `seeked`, `volumechange`, `click`,
  `contextmenu`, `dblclick`, `keydown`, `blur`, `focus`, `focusin`,
  `offline`, `online`, `afterprint`, `mousemove`, `touchstart`, `touchend`,
  `touchmove`, `visibilitychange`, `mouseleave`, `mouseenter`, `resize`,
  `DOMContentLoaded`, `readystatechange`, `pointermove`, `mousedown`,
  `mouseup`, `beforeinput`, `keyup`, `compositionstart`, `pagehide`,
  `pointerdown`, `pointerrawupdate`, `pointerup`, `pointercancel`,
  `gotpointercapture`, `lostpointercapture`, `touchcancel`, `change`,
  `hashchange`, `popstate`, `devicemotion`, `deviceorientation`,
  `deviceorientationabsolute`, `compassneedscalibration`.
- `fa(eventId, event)` records lifecycle/input event metadata into event table
  (`arr32`/`sa`/`la`) and skips modifier keys (Shift/Control/Alt/Meta/16/17/18/
  91) based on `event.key || String.fromCharCode(event.charCode||keyCode)`.
  Event IDs used by listener calls: click 0, copy 1, cut 2, paste 3,
  compositionend 4, focus 5, blur 6, focusin 7, fullscreenchange 8, select 9,
  play 10, seeked 11, volumechange 12, contextmenu 13, dblclick 14,
  offline 15, online 16, afterprint 17, input 18, keydown 19 and 23, touch* 20,
  mousemove 21, visibilitychange 24, mouseleave 25, mouseenter 26, resize 27.
- Autofill trap (`Fi`, line 1350): when an `input`/`animationstart` event
  target is an editable `input` with `type` in `email,hidden,password,tel,text`
  and has truthy `.value`, and (`inputType==="insertReplacementText"` OR
  `data===undefined` OR `animationName==="onautofillstart"`), sets
  `YX[target.type]=true`. `YX` initialized `{email:false,hidden:false,
  password:false,tel:false,text:false}` (line 22611) and read into `arr21[384]`.
- Clipboard: paste (`fa(3,e)`) runs `HX[3]` scanner on
  `clipboardData.getData(masked mime)` and sets regex flags:
  email 4096, phone 8192, SSN 32768, credit-card 16384; copy/cut just record
  generic event entries.
- Input/typing: `keydown` calls `fa(19,e)`, `fa(23,e)` and `see(e)`.
  `see` requires `event.code`; keys are categorized into editing
  (Backspace/Delete/Enter), modifier, navigation (arrows/Home/End/PageUp/
  PageDown/Tab/Escape), whitespace, alphabetic (`Key[A-Z]`), digit
  (`Digit[0-9]`/`Numpad[0-9]`), function (`F1`–`F12`), single-char, other.
  It tracks up to 32 simultaneously held codes, repeat counts, per-category
  keydown counters, keydown->keyup intervals keyed by `code`, and emits
  timing hashes via `wu(...)`. `keyup` removes the held code, checks
  `Du(event, code)`, and records timing deltas; `compositionstart`/
  `compositionend`/`beforeinput` route through `Eu`/`Mu`/`Tu` input state.
- Mouse trajectory: `mousemove` processes movement through `qs`/`Js`/`Ys`
  (`n$.Move`), timestamp helpers (`lc`/`mc`/`Qs`), velocity/acceleration
  features (`ec`/`_c`/`dc`/`vc`/`ac`/`bc`/`tc`/`nc`/`ic`/`sc`/`cc`/`hc`/`yc`/
  `xc`/`Sc`/`wc`), and `arr27[30][7]` processing counters. `mousedown`/
  `mouseup` similarly record `n$.Down`/`n$.Up`, click timing, and
  distance/velocity/hypot metrics via `arr23[86]`; `click` records `n$.Click`
  and `lc(timeStamp)`/`mc()`/`g$`/`arr27` fields.
  - `n$.Click`/`n$.Move`/`n$.Down`/`n$.Up` receive `!!event.isTrusted`;
    untrusted events are distinguishable server-side.
  - mouse `mousedown`/`mouseup` do not check `event.button`/`buttons` in these
    listeners, but `pointerup` checks `buttons===0`, `button`, pointer state.
- Pointer events:
  - `pointermove` first block condition: `!e.pointerType ||
    e.pointerType==="mouse"`; it runs the same trajectory pipeline as
    `mousemove`. Second block condition:
    `!a.pointerType || a.pointerType!=="mouse"`; only then it calls
    `a.getCoalescedEvents()` (if function) and records coalesced points
    (`p:<pointerId>`) with timestamp ordering checks (`ad(false)` on
    out-of-order/after-event timestamps). Also sets `N$[0][27][2]=true` if
    `getCoalescedEvents` exists. So a real Chrome mouse emits BOTH
    `mousemove` and `pointermove`; virtual currently emits only `mousemove`.
  - `pointerdown` and `pointerrawupdate`: only process when
    `!pointerType || pointerType !== "mouse"` (thus effectively touch/pen or
    missing pointerType); they call `cd`/`ld` with `p:<pointerId>`.
  - `pointerup`/`pointercancel`: only process non-mouse/missing pointerType;
    require tracked pointer state, `buttons===0` on up, `button` matching
    stored button (or -1 on cancel), timestamp ordering, and action flag
    `ad(...)`.
  - `gotpointercapture`/`lostpointercapture`: process any pointer without
    pointerType filter; track `p:<pointerId>` capture timestamps in `L$` and
    increment `N$[2][19][5][7]` for valid capture.
- Touch events: track per-`identifier` (`t:<id>`) in `I$`/`N$`/`R$`; touchstart
  checks whether a touch is within 80ms and 25px of the last touch (ghost/click
  heuristic), otherwise `cd`; touchmove calls `ld(...,"dispatched")`; touchend
  `md(...,false)`; touchcancel `md(...,true)`.
- Visibility/lifecycle: `blur`, `visibilitychange` (when hidden), and
  `pagehide` call `Nu()`; `focusin`/`change`/`hashchange`/`popstate`/`pagehide`
  call `vd(...)`; `readystatechange`/`DOMContentLoaded` call `yo(e)`;
  fullscreenchange/play/seeked/volumechange/contextmenu/dblclick/offline/
  online/afterprint/select/copy/cut/paste and resize are generic event-table
  entries.
- Device motion/orientation: `devicemotion` captures acceleration,
  accelerationIncludingGravity, rotationRate, interval, timestamp, isTrusted,
  and applies exponential smoothing/filters into state slots; it tracks
  motion counters `K$[1][29]`, `K$[1][36][0][3]` etc. `deviceorientation`/
  `deviceorientationabsolute`/`compassneedscalibration` similarly record
  orientation streams.
- Virtual impact: during local `moveMouse`/`click` probes only trusted
  `MouseEvent`s (`mousemove/mousedown/mouseup/click`, `buttons=0` on both
  down/up) were emitted; no `PointerEvent`s, no `getCoalescedEvents`, no
  pointer capture, no keyboard/touch/device events were generated. Since
  Castle explicitly expects pointer/mouse trajectories and `isTrusted` flags,
  adding trusted mouse pointer events with correct `buttons` (1 on down, 0 on
  up) and pointer IDs is a clear fidelity improvement to test in `@drktgh/virtual`.

## Late-stage check functions, currentScript snapshot, and token identity (lines 11918–12076, 20555–20615, 21116–21410, 23548–23618)

- Additional recorder mappings:
  - `Ir(e)` (877) -> `arr21[35] = vr(e)`.
  - `Lr(e)` (881) -> `arr21[16] = _r(e)`.
  - `rn(e)` (383) -> `arr21[14] = _r(e)`.
  - `zr(e)` (889) -> `arr21[12] = vr(e)`.
  - `Lt(e)` (296) -> `arr21[11]` inline transform: if `e*1000`
    fits int32, `Math.imul(((e*1000)>>>0) ^ 0x13ec4ac4, 0x33658417) +
    0x469ba329 >>> 0`; otherwise `Af(e, 334252740, 862290966)`.
  - `Bs(e)` (4194) -> `arr21[38]` same inline family with constants
    `0x9aa13d6f`, `0x5b3990b9`, `0x80a831cb`, fallback
    `Af(e,2594258287,1530499257)`.
  - `Ct`-like `Ht(e)` (323) -> `arr21[20] = _r(e)`; `Ca(e)` (1897) ->
    `arr21[24]` inline int32 transform (`0x3006af29`, `-0x2252e9d5`,
    `0x35ff581b`).
  - `Ln(e)` (515) -> `arr21[28] = e ? "XLv" : "gtD"`.
  - `ai(e)` (1012) -> `arr21[80] = _r(e)`; `oi(e)` (1016) ->
    `arr21[44] = _r(e)`.
  - `Uo()` (3529) = `"plugins" in navigator && navigator.plugins?.length === 0`;
    `jB = Uo` (21393), already used as composite bit7.
  - `No()` (3442) = `typeof window.navigator.connection?.type === "string"`.
- `CB()` (21325): reads `Nf(navigator, "pdfViewerEnabled")`; returns
  `Lr("pdfViewerEnabled" in navigator && value === false)`. Virtual:
  `"pdfViewerEnabled" in navigator` true, value `true` (prototype getter), so
  result `false` -> `arr21[16] = _r(false) = -1610612609`.
- `TB()` (21342): reads `Nf(navigator, "webdriver")`; returns
  `rn(typeof e[1] !== "undefined")` (presence check, not truthiness).
  Virtual: `webdriver` exists on `Navigator.prototype` as getter with value
  `false`, `typeof=false` boolean; presence -> `true` ->
  `arr21[14] = _r(true) = -1073741697`. Distinct from `arr21[26] =
  _r(!!webdriver) = _r(false) = -1610612609`.
- `DB()` (21349): reads `Nf(window,"Notification")`, checks
  `typeof permission === "undefined"` then records
  `zr("Notification" in window && Notification.permission === "denied")`.
  Virtual: `Notification` function present, `permission` own data property
  `"default"`, `maxActions=2`; result `false` ->
  `arr21[12] = vr(false) = 2133`.
- `OB()` (21358): masked window property length 11 = `performance` (prefix
  `gcokw{...`), masked 16-char property = `getEntriesByType`, masked 10-char
  entry type = `navigation`. Reads
  `performance.getEntriesByType("navigation")[0]`, then `.duration` and
  records `Lt(Math.round((e_7||0)*1e3)/1e3)`.
  Virtual `performance.getEntriesByType("navigation")` = `[{
  entryType:"navigation", name:"https://example.com", startTime:0,
  duration:85 }]`; `Lt(85) = 2598662013`. `Lt(0)=1924623045`,
  `Lt(85.123)=3878080394`. Checks `typeof getEntriesByType` and
  `.getEntriesByType` property; virtual both function.
- `aB()` (21116) screen/window/visualViewport consistency:
  - `innerWidth` (virtual 1440), `screen.width` (1920), `screen.height`
    (1080), `outerHeight` (988), `visualViewport.width` (1440),
    `visualViewport.height` (900).
  - `o = innerWidth === screen.width && outerHeight === screen.height`.
  - `ne = !!visualViewport && ~~visualViewport.width === screen.width &&
    ~~visualViewport.height === screen.height`.
  - Records `Ir(o || ne)` at `arr21[35]`. Virtual both false ->
    `arr21[35] = vr(false) = 2133`.
  - Virtual `screen` prototype keys: `availWidth,availHeight,availTop,availLeft,
    width,height,colorDepth,pixelDepth,isExtended,orientation,constructor`.
    `visualViewport` has only own no-op keys and `Object` prototype
    (`vvProto="Object"`, `vvOwnNames` ordinary Object methods), not an
    EventTarget instance.
- `dB()` (21201): returns `Ln("ontouchstart" in window && [...flags].filter(
  Boolean).length >= 2)`; flags are `ContentIndex in window`, masked prop in
  window, `!(other masked prop in window)`, and `No()`. Virtual:
  `ontouchstart` absent -> false -> `arr21[28] = "gtD"`. Virtual
  `navigator.connection` is a `NetworkInformation` object with own key
  `onchange`, prototype keys `constructor,effectiveType,rtt,downlink,saveData,
  addEventListener,removeEventListener`, values effectiveType `"4g"`,
  rtt 50, downlink 10, saveData false, `type` undefined; so `No()` false.
- `lB()` (21192): if `mi()===80`, returns
  `!window.NetworkInformation || !("downlinkMax" in
  (NetworkInformation.prototype||{}))`. Virtual `mi()=80`,
  `NetworkInformation` exists without `downlinkMax` in prototype -> `true`.
  Called via `WF` with `dB()` then `arr21[30] = lB()` -> virtual `true`.
- `yB()` (21271): DST/timezone probe. Creates `new Date()`, `setDate(1)`,
  `setMonth(0)` -> January offset, then `setMonth(6)` -> July offset, returns
  `Ht(Math.abs(r - i))`. Sentinel branches detect altered/replaced Date/Math
  methods. Virtual: Jan 0, Jul 0, diff 0 -> `arr21[20] = _r(0) =
  -1610612609`; `Date.now()`=1760000000000 at probe, `performance.now()`
  ~120.6.
- Call-site guards around lines 12349–12372:
  `OB`/`DB`/`TB`/`CB`/`yB` are invoked in `FF`/`df` wrappers that on error set
  `rz |= 0x40000` (OB), `0x80000` (DB), `0x100000` (TB), `0x200000` (CB),
  `0x400000` (yB); `rz`, `nz`, `tz` are later transformed into
  `arr21[691..693]` (`Math.imul` mix constants `0x67705f7a/-0x3d1d3f43`,
  `0xa097efb2/-0x439002a3`, `0x18959195/-0x6e237d61`).
- `a$` snapshot (23548–23618):
  - If `document.currentScript` is null/undefined or throws, returns
    `a$[0][1][0][6]=null`, `a$[1][3][4]=null`, `a$[2][1][4][5]=null`.
  - Otherwise `a$[1][3][4] = currentScript.src` if string else null;
    `a$[2][1][4][5] = currentScript.async === true`;
    `a$[0][1][0][6] = currentScript.defer === true`.
  - `_B()` (21253) returns `a$[1][3][4]` or `"95an30"` if null.
  - `uue()` (20555) calls `ai(a$[2][1][4][5])` or
    `ai(2565199309)` if null -> `arr21[80] = _r(async || sentinel)`.
  - `cI` (25195) calls `oi(defer)` or `oi(2565199309)` if null ->
    `arr21[44] = _r(defer || sentinel)`.
  - Virtual probe: `document.currentScript === null`, so `_B()="95an30"`,
    `arr21[44]=arr21[80]=_r(2565199309)=1394391865`. If our runtime evaluates
    the fetched SDK bundle directly, Castle sees no currentScript; a real
    Twitter page loads it via a script element with src and async/defer.
- `Ms(e)` (4130) resolves by computed index to `arr[15] = e` and calls
  `e(window.location)`; returns the result only if string else null. `hB()`
  (21234) passes `location => location.port`, returns result or `"95an30"`.
  Virtual `location.port = ""` (string), so `hB()` returns `""`.
- `arr21[23]` identity string (11717–11728):
  - `n = String(_B())` (currentScript.src or `"95an30"`),
    `i = String(hB())` (location.port or `"95an30"`), `r = "oypjnb"`.
  - Builds `a = "\x03" + char(len(n)) + "\x06" + char(len(i)) + n + r + i`.
  - Virtual (currentScript null, location.port empty): n=`"95an30"` (len 6),
    i=`""` (len 0) -> bytes/string
    `"\x03\x06\x06\x0695an30oypjnb"` (16 chars).
- Time-derived envelope detail confirmed: method index resolves to
  `"toString"`; `t_18 = Date.now().toString()` decimal string;
  `t_19 = encodeBase64(t_18)`; `t_20 = TextEncoder().encode(t_19)`.
  Compression headers: bytes 0..3 BE uint32 `ceil(n/2)`, bytes 4..7 BE
  uint32 `floor(n/2)`, bytes 8..23 four checksum/state words, bytes 24..n+23
  encrypted payload; outer = u16le(len(t_20)) + t_20 + t_21, prefixed
  `"zJANVSRR|"` + base64.
- Probe scripts/logs: `tmp/probe-castle-checks2.ts` /
  `tmp/probe-castle-checks2.log` and `tmp/probe-castle-conn.ts` /
  `tmp/probe-castle-conn.log`.

### Virtual runtime `document.currentScript` gap

- Virtual Rust `VirtualSession::load_script_mode` (lib.rs 611) records replay
  step then calls `eval_script_mode` directly and never sets
  `document.currentScript`. Only HTML hydration path `eval_hydrated_script`
  (lib.rs 540–557) temporarily sets `document.currentScript` to the matching
  `<script>` node before evaluation and clears it to null afterward.
- Probe `tmp/probe-currentscript.ts` (log `.log`): `session.loadScript(...,false)`,
  `session.loadScript(...,true)`, and `session.eval(...)` all observe
  `document.currentScript === null`.
- Consequence for our login runtime: both cached `session.importModule(sdkUrl)`
  and fallback `session.loadScript(patched, sdkUrl, true)` in
  `importCastleHandle` execute Castle with `currentScript` null, so `a$`
  snapshot yields sentinels (`_B()="95an30"`, slots 44/80 = 1394391865,
  `arr21[23]="\x03\x06\x06\x0695an30oypjnb"`). A real X page loads Castle via a
  script element (likely with src and async/defer), making those values
  non-null. This is a fidelity gap to consider closing without breaking the
  programmatic flow.

## Clean deobfuscation `castle_sdk_unveiled_2.js` (major update, 22 Dec)

- New file: `/mnt/c/Users/faiq Ahmad Nashshar/Downloads/castle_sdk_unveiled_2.js`
  (28,118 lines, 1,069,159 bytes). It is the same SDK generation (same sentry
  id `019ac837-d182-4207-8507-975caeba56e4`, import chunk
  `./c9f20275f3069.js`), but virtually all obfuscated strings are now decoded:
  only 27 non-ASCII characters remain, all real locale/sample strings
  (`🗺️`, `𑀓𑀷`, `မြန်မာစာ`, `བོད་ཡིག`, the Swedish pangram, `😄`), versus
  6,556 non-ASCII bytes in `unveiled_1`.
- Main fingerprint array is named `arr17` in this file (old `unveiled_1`
  `arr21`). `arr21` is now a different helper table. Line numbers below are
  for `unveiled_2`; old `unveiled_1` line map is retained at the end for
  reference.
- Key line map in `unveiled_2`:
  - 688/692: `_r`/`vr` (same helpers); 962: `li()` iframe check;
    9792: `jf()` fingerprint engine; 1056: `mi()`;
    12347: `Mf()` configure; 13324: `Nf()` property reader;
    14943: `Tz()` sentinel translator/table; 22538: `jB = Uo`;
    24711: `a$` currentScript snapshot; 26176: `$$` createRequestToken;
    26187–27020: late-stage anti-automation checks (`fI`–`XF`).
- Readable check sentinels/pseudostrings now decoded: `95an30` (undefined/TDZ
  style), `srlelb6`, `oypjnb`, `uhw596`, `2mf6vqn`, `0qk44uiyx`, `wdcvdlb`,
  `22vxggcb`, `mkjdtocx40`, `85rwcw`, `j4gapcg7`, `sq9o1yiflj`, `6sbt2b1`,
  `ifu1bf`, `24yr6wse8`, `w91j6t`, `j8917sx9yy`. `Tz(e)` maps field error
  codes like `fl6xo31 -> "uhw596"`, `tp025wrwc -> "2mf6vqn"`,
  `3r538dc -> "0qk44uiyx"`, `mlghoinh -> "wdcvdlb"`,
  `cn40thadlt -> "22vxggcb"`, `ddopt5 -> "mkjdtocx40"`,
  `fr5v7qgl4s -> "85rwcw"`, `r5gpy2a6d -> "j4gapcg7"`.
- Corrected/new readable check code (previously masked in `unveiled_1`):
  - `arr17[23]` identity (11991–12011): `n=String(_B())`,
    `r="000000"` here (old file had `"oypjnb"`), `i=String(hB())`,
    `a="\x03"+enc15(n.length)+"\x06"+enc15(i.length)+n`, return `a+r+i`
    where `enc15` splits into 15-bit UTF-16 chunks with high bit 0x8000.
    The `000000` vs `oypjnb` difference between the two deobfuscations must
    be resolved by a runtime probe of the actual bundle before relying on it.
  - Old constant-folding inaccuracies confirmed: `unveiled_1` had
    `arr21[571]=encodeBase64_1("uhw596")` and
    `arr21[600]=hashString32_2("oypjnb")`, while `unveiled_2` keeps the real
    calls `encodeBase64_1(Cte())` and `hashString32_2(Xee())`; `Cte()` returns
    `"uhw596"` only on its `typeof Ns !== "function"` branch, otherwise it
    calls `Ns(e=>e.referrer)`; `Xee()` returns `"oypjnb"` only when
    `typeof os !== "function"`. Prefer `unveiled_2` semantics.
  - `li()` (962–1055): iframe creation now fully readable; compares
    timezone offset (`"oypjnb"` on throw), `contentWindow.name=1` typeof,
    `!!contentWindow.navigator.webdriver`, platform/vendor/UA equality;
    returns `"95an30"` if no `document.body`, `"srlelb6"` if no
    `contentWindow`, `"uhw596"` on outer catch.
  - `dI` anti-emulation bitmask (26217–26310) stores at `arr17[8]` a packed
    bitfield (hashed) built from: bit0 SmartTV UA && `(Uo()||!("chrome" in window))`;
    bit1 Safari `pushNotification` object `toString() ===
    "[object SafariRemoteNotification]"`; bit2 Firefox/Gecko UA regex; bit3
    `MQ[1][2][1]`; bit4 `((()=>false)() ^ 1)`; bit5 Node/global detector
    (`global`, `process`, `node|io.js`, `setImmediate.length===4`,
    `__dirname`); bit6 `window.openDatabase(...)` succeeds then XOR 1; bit7
    `jB()` (= `Uo()`); bit8 `window.spawn`; bit9 `(window.emit?1:0)^1`;
    bit10 `(window.__nightmare?1:0)^1`; bit11 `(window.Buffer?1:0)^1`;
    then `window.domAutomation || w...` (truncated, inspect continuation
    after line 26282) and `"cpuPerformance" in window.navigator` stored via
    `Fn`. Timings `UI`, `JI`.
  - `uI` (26311–26332): navigator `webdriver` presence/type check through
    `Nf(navigator,"webdriver")`, storing `rr(!!value)` (not truthiness of
    property presence; distinct from the `dI` bitfield).
  - `lI` (26333–26350): `window.styleMedia?.type` -> expects string, stored
    via `Vn(typeof n==="string"?n:"");` timing `PI`.
  - `cI` (26351–26404): (a) `a$[0][1][0][6] === null ? oi(2565199309) :
    oi(...)` — again currentScript snapshot sentinel sent to slot 44; timing
    `FI`; (b) `navigator.genspark` via `Nf(window,"navigator")`, undefined
    sentinel `3958925137` vs `ct(!!genspark)`; (c) `so()` bit array joined
    as "1"/"0" through `Nf(arr,"join")` with sentinel chain, stored via
    `an`/encodeBase64_1; timing `VI`.
  - `sI` (26405–26469): `window.ActiveXObject.toString !== undefined`;
    canvas context probe: `window.document` -> createElement("canvas") ->
    getContext("2d") -> `YQ(canvas,ctx)` with explicit sentinels for each
    failure; `document.wasDiscarded === true` via `ni`.
  - `oI` (26470–26540): `Date.now` via `Nf(Date,"now")` and `String(now)`
    stored via `si`; `Intl.DateTimeFormat().resolvedOptions().locale` via
    `Nf(e_2,"locale")` stored via `Gn` (sentinels for missing/throwing).
  - `aI` (26541–26655): canvas text-render pixel diff: fillText(`Da()`),
    measureText via `Nf(Math,"ceil")`/`Nf(ctx,"measureText")`, second
    canvas with two text copies, sum `Math.abs(data[i]-data2[i])` via
    `Nf(Math,"abs")`; result into `arr17[272]`; then `boe()`.
  - `iI` (26656–26672): if `mi()===80`, checks
    `HTMLVideoElement.prototype.getVideoPlaybackQuality` exists and
    `!("ContactsManager" in window)` via `Yr`; then
    `arr17[685]=bf(hashString32(JSON.stringify(arr17[300])).slice(4,8))`.
  - `rI` (26673–26731): `navigator.userAgent.indexOf("Headless")`,
    `navigator.appVersion.indexOf("Headless")` with full sentinel chains;
    `ii()[1][2][0]` via `ot`.
  - `nI` (26732–26745): `Jt(gi(vi())||false)`.
  - `tI` (26746–26765): `navigator.language || userLanguage ||
    browserLanguage || systemLanguage || ""` -> `arr17[356]=encodeBase64(e)`;
    `!!window.onhelp` via `Hn`.
  - `eI` (26766–26826): `window.outerHeight - window.innerHeight` via `Nf`
    and `Tt`; `YX.hidden` via `$t`; deliberate `undefined.b` TypeError
    message stored via `Tr`.
  - `$F` (26827–26840): `arr17[420]=vr(_o())` with undefined sentinel.
  - `QF` (26841–26880): `"setAppBadge" in window.navigator` via `Rn`;
    `window.chrome?.runtime` sendMessage/connect `prototype`/TypeError-name
    probe via `Gr`; `arr17[478]=vr(new Date().getTimezoneOffset())`.
  - `ZF` (26881–26943): `window.screen.availWidth` via `Nf(window,"screen")`
    + `vt`; `"opr" in window || "opera" in window` -> `arr17[584] =
    e ? "W" : "qQIX"`; if `mi()===80`, CSS check
    `CSS.supports("appearance: initial") && !("ContentIndex" in window)`
    via `Wr`.
  - `XF` (26944–27020): `CanvasRenderingContext2D.prototype.getImageData.apply
    (undefined,[0,0,1,1])` TypeError message via `Kt` (with `mi()!==80`
    branch); `Object.setPrototypeOf` on `HTMLCanvasElement.prototype.toDataURL`
    and `CanvasRenderingContext2D.prototype.getImageData`; `!!navigator.oscpu`
    -> `arr17[620] = e ? "RVcQ" : "Vg"`; scans all `window` enumerable
    properties for functions whose `toString()` includes
    `"callPuppeteer.callbacks"` and stores `ut(true/false)`.
  - `$$` createRequestToken at 26176 calls `hf()` into `arr22[20][2][3]`,
    `Ti()` into `arr23[9][1][0]`, then `jf()`.

## Live login experiments (Twitter/Arena context)

- Failure signature: login POST at `begin_login` returns HTTP 200 with small
  ~256-byte Jetfuel response; decoded error:
  `We've temporarily limited your login. Please try again later.` with
  `uuids=0`, `actions=0` (no challenge returned). Credentials are valid (same
  slots pass when not limited).
- Token swap experiment (`tmp/token-swap-results.md`):
  - Slot A using B's Castle token: PASS (`begin_login` 200, 6088 bytes, 7
    actions; `login_enter_password` 200).
  - Slot D using C's token: PASS (`begin_login` 4402 bytes, 4 actions).
  - B and C with own tokens: PASS.
  - Control: A and D with their own fresh tokens also PASS in the same
    production-like harness at 17:35–17:36.
  - Observed token lengths (values never printed/stored): B 7093/7085, C
    7093/7085, A unused own 7073, D unused own 7113, B own 7065/7061, C own
    7085/7093 chars.
  - Conclusion: failure is account/slot-state/risk dependent, not caused by a
    cross-slot token mismatch; repeated attempts likely extend the limit.
- Fixed-seed production check (`tmp/fixed-seed-results.md`, fixed seed 42):
  - A at ~17:50: FAIL at `begin_login` (still temporary-limit error).
  - C at ~17:52: PASS (`login=7841ms`, viewer query slow ~108s but succeeded).
  - D last rejected ~17:43; not retried immediately (needs longer quiet
    cooldown).
- Testing history:
  - `bun run typecheck` passed after fixed-seed change.
  - `bun test` previously passed 97 pass / 1 skip / 0 fail, but a later
    `timeout 60 bun test test/client.test.ts` timed out (exit 124); cause not
    yet verified.
- Constraints: do not hammer live logins; at most one production A and one D
  check after a longer cooldown and/or with an improved Castle bundle.
  Never print credentials, cookies, tokens, HAR secrets, or account usernames;
  sanitize `check-accounts` output if reporting.

## Unknowns / next steps

1. Map each `arr21` index to its exact check/collector output and identify which
   server-side risk features are triggered by virtual fingerprints (timing,
   `cpuPerformance`, `styleMedia`, battery/visualViewport shapes, event stream).
2. Find the host-side transport code that posts Castle tokens to Twitter/Castle
   and document required headers/body (token is returned locally; no plaintext
   endpoint in bundle).
3. Decode masked strings/literals remaining in `unveiled_1` (e.g.
   `Nf(window, "IGUgq\x07\x15'9")` likely "navigator"; `"²\0Z"` likely
   "screen"; `"gcokw{\x7fCGCT"` likely "performance"; masked configure storage
   keys) for complete property coverage.
4. Dynamically trace Castle's own `arr21` in the live virtual session: see how
   its timing slots read the synthetic `performance.now()` clock, whether
   `Date.now()` staying constant between timer steps affects token freshness or
   checks, and what flags the missing pointer events / `buttons:0` produce.
5. Evaluate framework fixes in `@drktgh/virtual` (separate repo, read-only from
   this task): emit coherent `PointerEvent`s alongside mouse events with
   `isTrusted=true`, `pointerType`, `pointerId`, `isPrimary`, `buttons`,
   `getCoalescedEvents`; decide on `cpuPerformance`/`styleMedia` exposure per
   preset; consider real battery/visualViewport prototypes; verify clock model.
6. Re-run typecheck/tests after any fixes; investigate the client test timeout.
7. After a longer quiet cooldown (and preferably improved bundle), run at most
   one production A and one D login check; do not retry aggressively.

## Quick line map (`castle_sdk_unveiled_1.js`)

- 779–830: `_r`, `vr`, `encodeBase64` helpers (first copy)
- 1040–1115: iframe consistency check (`li()`)
- 9300–9510: duplicate helper definitions (`hashString32*`, `encodeBase64*`, `vr`, `_r`)
- 9516: `jf()` fingerprint token engine start
- 11932–12076: token envelope assembly (`zJANVSRR|...`, `t_18`, `t_20`, `t_21`)
- 12077: `configure` (`Mf`)
- 13052: `Nf` property reader helper
- 21448: `qB` compressor
- 22512: `__playwright_mark_target__` listener (`TX=true`)
- 23121: canvas probe `YQ`
- 25013: `createRequestToken` (`$$`)
- 25078: `window.safari?.pushNotification` check
- 25132: `"cpuPerformance" in window.navigator`
- 25178: `window.styleMedia?.type`
- 25200–25216: `navigator.genspark` probe
- 25868+: event listener installation block

## Additional decoded details (22 Dec, clean `unveiled_2` batch 3)

- `MQ` engine-baseline classifier (lines 24177–24207): IIFE computes
  `e = (Array(-1) catch err.message || []).length + Function.toString().length`,
  returns `[arr3, arr, arr2]`. Probe verification on virtual runtime:
  `Array(-1)` throws `"Invalid array length"` (length 20),
  `Function.toString()` is `"function Function() { [native code] }"` (length 37),
  sum `57` (matches probe `mqE:57`). Flags:
  - `MQ[1][2][1] = (e === 57)` -> true on virtual/V8
  - `MQ[2][1] = (e === 61)` -> false
  - `MQ[0][4][3][2] = (e === 83)` -> false
  - `MQ[1][4][8] = (e === 89)` -> false
  - `MQ[0][6] = (e === 91 || e === 99)` -> false

- `dI` tail (lines 26217–26310):
  - bit12 = `(window.domAutomation || window.domAutomationController ? 1 : 0) ^ 1`
  - bit13 = `(MQ[1][4][8] ? 1 : 0) ^ 1`
  - bits 0/3 gated by `MQ[1][2][1]` (virtual: true -> bit3=1)
  - bitfield `>>> 0` stored to `arr17[8]` via
    `Math.imul(t ^ 0x8f758570, -0x664d3a6d) + 0xc4562851 >>> 0`
  - after that, runs `Fn("cpuPerformance" in window.navigator)`
  - virtual evaluation: `MQ[1][2][1]=true`, `MQ[1][4][8]=false` -> bit3=1,
    bit13=1, bit0 SmartTV branch gated true.

- `MQ` consumers mapped:
  - `Tae()` line 18465: `arr17[343] = MQ[0][6] ? 27030 : 58666`
  - `boe()` line 19025 (called from `aI`):
    `arr17[290] = MQ[2][1] ? "sjQ" : "c"`
  - `Soe()` line 19040: `arr17[288] = MQ[0][4][3][2]`
  - `bce()` line 20539: gates Opera/opr detection on `MQ[0][6]` plus UA
  - `Hle()` line 21379: gates Android touch-device check on `MQ[2][1]` plus
    screen/touch checks

- `mi()` (lines 1056–1067): executes `(-1).toFixed(-1)`; on RangeError returns
  `err.message.length + 29` = 80 on V8 (`toFixed() digits argument must be
  between 0 and 100`, length 51); returns 0 if no throw, null on outer error.
  Uses mapped:
  - line 1080 (`gi` wrapper)
  - lines 1889, 13578, 20918, 24095: `mi() === 58` WebGL renderer-info paths
  - lines 13849, 13864, 14449, 18460, 19446, 19870, 21668, 22333, 26661,
    26925, 26960: strict `mi() === 80`
  - line 14493: `77 || 58 || 39`
  - `gi(e)` (lines 1079–1088) when `mi() === 80` tests
    `Object.setPrototypeOf(e, e)` and returns whether the thrown message lacks
    `"cyclic"` (relevant to frozen/prototype-locked event objects).

- `a$` currentScript snapshot (lines 24711–24781): returns `[arr4, arr5, arr6]`
  where `arr4[1][0][6] = defer`, `arr5[3][4] = src`, `arr6[1][4][5] = async`;
  without currentScript all are null. Derived:
  - `_B()` line 22402: `a$[1][3][4] === null ? "95an30" : a$[1][3][4]` (src)
  - `hB()` line 22383: `Ms(e => e.port)`; returns `"uhw596"` if `Ms` missing,
    `"95an30"` if null, else the port
  - `Cte()` line 16098: `Ns(e => e.referrer)` with analogous fallback
  - `Xee()` line 15806: calls `os()`, maps `"85rwcw" -> "uhw596"`,
    `"j4gapcg7" -> "2mf6vqn"`, fallback `"oypjnb"` when `os` missing

- Raw bundle literal check: all three raw bundles contain zero plaintext
  `oypjnb`; grep matches for `000000` are only numeric substrings
  (`0xff000000`, decimals), not literal string evidence.

- `arr17[23]` middle literal discrepancy (open):
  - `unveiled_2` line 12002: `var r = "000000"` (its only zero-like 4+-digit
    string literal)
  - `unveiled_1` line 12017: `var r = "oypjnb"`
  - `unveiled_2` still contains `"oypjnb"` in 48 sentinel contexts
  - `arr17[23] = "\x03" + enc15(n.length) + "\x06" + enc15(i.length) + n + r + i`
  - Suspicion: `"000000"` may be deobfuscator placeholder/failure, but unproven.

- Raw bundle equivalents discovered (preliminary):
  - `Ki(e)` = `(e & 255).toString(16).padStart(2, "0")` (tokens:
    `fv="toString"`, `X=16`, `i6="padStart"`, `a6="0"`)
  - `Ji()` = `p(Mp, j, F)`, raw `p` branch `if(e===Mp) return TZ[t][n]` =
    `TZ[0][4]`
  - raw `gB` checks `typeof qi` / `typeof Ji` and falls through to `qi(Ji())`;
    token builder uses `var r = sh(gB())`. This may explain `"000000"` if
    `qi(TZ[0][4])` produces a short all-zero hex string (e.g. `[]` -> length
    prefix + no bytes); needs verification against raw `qi` and `TZ[0][4]`
    initialization.

## Resolved `arr17[23]` middle literal (22 Dec, raw bundle probe)

- Instrumented the raw bundle in a local virtual session via
  `tmp/probe-castle-gb.ts` (exposes module-scope `gB`, `hB`, `_B`, `qi`, `Ji`,
  `TZ`, `a$` through injected getters; no network). Results:
  - `TZ[0][1]` is an empty array (`Ji()` returns `[]`), `TZ[0]` keys are
    `1, 15, 23, 30`.
  - `qi([])` returns exactly `"000000"`; `qi(Ji())` returns `"000000"`.
  - `gB()` returns `"000000"` on this fresh virtual page.
  - `_B()` returns `"95an30"` (no currentScript src fallback).
  - `hB()` returned `""` in this probe (its `Ms(e => e.port)` result was empty
    string rather than null).
- Therefore clean `unveiled_2` line 12002 `r = "000000"` is CORRECT for the
  default empty event array; `unveiled_1`'s `r = "oypjnb"` was wrong.
- Semantics of `qi`: serializes the event array `TZ[0][1]` (recorded by `la`/
  `ca` event pipeline). Empty array encodes as:
  - `Ki(0)` -> `"00"` (1 type byte)
  - 2-byte big-endian length (`E=2`, `F=1`, `P=8`) -> `"0000"`
  - zero events -> `""`
  - total `"000000"`.
  When events are present, `gB()` returns their dynamic hex encoding, so
  `arr17[23]`'s middle section is event-history dependent, not a fixed literal.

## Raw SDK `arr17` live probe in virtual runtime (22 Dec)

- Extended `tmp/probe-castle-gb.ts` to inject a module-scope debug getter
  exposing raw `$` (confirmed to be `arr17`, max index 778 / length 779),
  loaded the raw bundle as classic script with `loadHtml` supplying
  `html/body`, called `configure({pk:"pk_local_probe"})`, advanced the virtual
  clock 1s, then called `createRequestToken()`.
- Token mint succeeded (`tokenType=string`, length 5949 in that probe) once
  `configure` resolved the internal `promise3` (previously `jf()` hung because
  `configure` calls `AI()`).
- Captured full virtual `arr17` baseline at `tmp/arr17-virtual.json` and
  index->clean-source map at `tmp/arr17-map.txt`.
- Key observed virtual values:
  - `arr17[2] = -1610612609` (`_r(false)`)
  - `arr17[7] = 2133` (`vr(false)`)
  - `arr17[8] = 3351668809` (dI bitfield hash)
  - `arr17[23] = "\x03\x06\x06\x0095an30000000"` =
    `"\x03"+enc15(6)+"\x06"+enc15(0)+"95an30"+"000000"+""` (script src
    fallback `"95an30"`, empty event-history field, empty port field; matches
    expected virtual behavior)
  - `arr17[30] = true`, `arr17[36] = -1073741697` (`_r(true)`)
  - `arr17[37] = "dMul8aXxzV5F8SFZqMaoxlTLJfF8OK1ezV5NXlTLSMaUy21erV4="`
  - `arr17[54] = "\x06\x02\x08\x02\x03\x00\x04[]e4ab5ce0[]w3chlsl"`
  - `arr17[63] = 2132` (`vr(true)`), `arr17[64] = 35127`, `arr17[69] = 8`
  - `arr17[82] = true`, `arr17[85] = 2132`, `arr17[91] = -331`
  - `arr17[93] = -1073741697` (`_r(true)`), `arr17[99] = false`
- With no `loadHtml`, `createRequestToken` rejected with
  `Cannot read properties of null (reading 'hasAttribute')` from `ice()`'s
  `document.documentElement` path; with `html/body` present it succeeded.

## Correction + real-Chrome baseline probe (22 Dec)

- Correction to the previous `arr17[23]` note: its middle `r` is the literal
  `"000000"` from `unveiled_2` line 12002 (fixed six-char string), NOT
  `gB()`/`qi()` event-history output. `arr17[23]` is built only from
  `_B()` (script src), literal `"000000"`, and `hB()` (script port):
  `\x03 + enc15(src.length) + \x06 + enc15(port.length) + src + "000000" + port`.
  `gB()` separately returns `qi(Ji())`; on a fresh page with no events it is
  also `"000000"` in both virtual and real Chrome.
- Built `tmp/probe-castle-real-chrome.ts` (Playwright 1.64.1 + Chrome for
  Testing 158.0.8127.18 headless from `/home/drktgh/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`)
  serving the raw `db7df1b73` SDK over localhost `<script src="/castle-debug.js">`
  with instrumentation getters; no external network. Ran two modes:
  default (`navigator.webdriver === true`) and
  `--disable-blink-features=AutomationControlled` (`webdriver === false`).
- Real Chrome probe output (`tmp/probe-castle-real-chrome.log`):
  - `a$ = [[null,[[null,null,null,null,null,null,false]]],[null,null,null,[null,null,null,null,"http://127.0.0.1:<port>/castle-debug.js"]],[null,[null,null,null,null,[null,null,null,null,null,false]]]]`
    -> `a$[1][3][4]` captured the script URL during execution even though
    `document.currentScript === null` when evaluated afterwards.
  - `_B()` = `"http://127.0.0.1:<port>/castle-debug.js"`,
    `hB()` = `"<port>"`, `gB()` = `"000000"`.
  - `arr17[23]` real = `"\x03" + enc15(38) + "\x06" + enc15(5) + "http://127.0.0.1:<port>/castle-debug.js" + "000000" + "<port>"`
    = `\x03&\x06\x05http://...000000<port>` (0x26=38 URL len, 0x05=5 port len).
  - Virtual raw probe for comparison:
    `_B() = "95an30"`, `hB() = ""`,
    `arr17[23] = "\x03\x06\x06\x0095an30" + "000000" + ""`
    -> virtual currently leaks the missing-script-src sentinel `95an30` and
    misses the port entirely because virtual `document.currentScript` is null
    during SDK script evaluation (`_B` returns `"95an30"` when
    `a$[1][3][4] === null`; virtual `hB()` returns `""` because
    `Ms(e=>e.port)` resolves to `""` instead of a port or null).
  - Real Chrome `arr17[54]` was `"\x06\x02\x08\x02\x03\x00\x04[]429640c6[]w3cglsl"`
    (virtual had `e4ab5ce0`, GPU/canvas dependent), `arr17[37]`
    varied with GPU/rendering, `arr17[75]` differed as expected.
  - `webdriver` mode changed only expected fields and token length 6121 vs
    6117; both runs had identical `arr17[23]`, `_B`, `hB`, `gB`.
- Run-to-run noise: the two real Chrome instances differed in 68 of 779
  `arr17` slots (timing OR random/canvas/WebGL/audio: 688–778 mostly).
  Excluding those 68, virtual differs from stable real Chrome in 125 slots;
  full diff report saved to `tmp/arr17-real-chrome-stable-diffs.txt`.
  High-signal structural diffs so far:
  - `arr17[23]`: virtual uses sentinel/empty instead of real script URL+port.
  - Timing/hash slots such as `[3]`, `[89]`, `[95]`, `[220]`, `[651]`:
    virtual frequently yields `2133`/`2132` (result of hashing 0/1 timing)
    while real Chrome yields stable nonzero hashes (`336043876`,
    `1729769184`, ...).
  - `arr17[249]`: virtual `"\x03\x00\x07\x03Windowsx86"` vs real Chrome
    `"\x03\x06\t\t95an300qk44uiyx0qk44uiyx"` (inspect assignment/encoding).
  - `arr17[549]`: virtual `"158.0.8127.109"` vs real Chrome sentinel
    `"2mf6vqn"`; inspect `Wte`/`Tz` source.
  - `arr17[404]`: virtual `""` vs real `"6xJtXhTL1MsNXg=="` (assignment
    `hashString32_2(Cie())`).
  - `arr17[415]`: virtual `19589` vs real `28537` (`fie(e)` boolean branch).
  - `arr17[474]`: virtual `"86.98.14.23"` vs real IPv6 `"[2001:...]"` (network
    environment dependent; virtual's public IP test value).
  - `arr17[257]`: virtual `true` vs real `false` in both real runs.

## Raw transform inversions, a$ exact semantics, and sentinel construction (22 Dec, later)

- Raw bundle plaintext searches for sentinel strings (`95an30`, `oypjnb`,
  `srlelb6`, `0qk44uiyx`, `w3cglsl`, `w3chlsl`) return 0 hits: raw
  obfuscation constructs all sentinel strings at runtime. Absence from raw
  source text is expected, not evidence the logic is absent.
- `vr` and `_r` are reversible 32-bit transforms, NOT error senders:
  - `vr(e) = (((e>>>0) - 355) ^ 0xfffffca3) + 717 - 0xfffffcb6 (mod 2^32)`;
    inverse: `e = ((out + 0xfffffcb6 - 717) ^ 0xfffffca3) + 355`.
  - `_r(e)`: subtract `0xfffffc03`, rotate right 10 then rotate left 7
    (`rotl(rotr((e - 0xfffffc03) & 0xffffffff, 10), 7)`); inverse computed via
    `e1 = rotl(rotr(out, 7), 10); e = e1 + 0xfffffc03`.
  - Decoding the 125 stable virtual-vs-real diffs shows e.g.
    `arr17[3]=vr(PB(e))`: virtual `PB=0` -> 2133; real `PB=3958925137`
    -> 336043876. `arr17[44]`/`[80]`: virtual raw `2565199309` vs real `0`;
    `arr17[106]` virtual `0` vs real `1`; `arr17[210]` virtual `0` vs real
    `2565199309`; `arr17[405]` virtual `1` vs real `0`. These are branch
    outcomes inside probe checks, not decode errors.
- Clean `a$` is an IIFE at load (line 24711) that snapshots
  `document.currentScript` and returns 3 arrays:
  `a$[1][3][4] = currentScript.src` (or null),
  `a$[2][1][4][5] = currentScript.async === true`,
  `a$[0][1][0][6] = currentScript.defer === true`.
  `_B()` returns `a$[1][3][4] === null ? "95an30" : a$[1][3][4]`.
  Therefore the snapshot is taken once during SDK evaluation; restoring
  `document.currentScript=null` afterward is normal browser behavior.
- `hB()` resolves via `Ms(function(e){return e.port;})`. Unobfuscating `Ms`'s
  selector confirms it invokes the callback with `window.location`: `Ms`
  returns `window.location.port` or `null`. It does NOT read the script URL's
  port. Virtual `hB()=""` matches any real page on default HTTPS port;
  real localhost probe returned its ephemeral listener port (`"44961"`)
  only because the test page was served on `http://127.0.0.1:<port>`.
- `arr17[249]` formula (clean 12416): 15-bit chunk encoding of
  `"\x03"+enc15(r.length)+enc15(i.length)+enc15(a.length)+r+i+a` where
  `r=String(cse(e))`, `i=String(sse(e))`, `a=String(ose(e))`.
  - Virtual: r="" (UA-data model fallback), i="Windows", a="x86" ->
    `"\x03\x00\x07\x03Windowsx86"`.
  - Real localhost probe: r="95an30", i="0qk44uiyx" (qa parse null),
    a="0qk44uiyx" -> `"\x03\x06\t\t95an300qk44uiyx0qk44uiyx"`.
  - `cse/sse/ose` parse the JSON string `e[1][1][0][5]` via `qa` and read
    `model` / `platform` / `architecture` (this looks like
    navigator.userAgentData JSON). Differential may be secure-context
    / localhost vs virtual https origin, to verify next.
- `arr17[549]=Wte(e)` where `e` is the async result of `gz()`. `Wte` maps
  known probe failure keys: `fl6xo31->uhw596`, `tp025wrwc->2mf6vqn`,
  `3r538dc->0qk44uiyx`, `mlghoinh->wdcvdlb`, `cn40thadlt->22vxggcb`,
  `ddopt5->mkjdtocx40`, `fr5v7qgl4s->85rwcw`, `r5gpy2a6d->j4gapcg7`;
  other strings pass through. Real localhost probe yielded `2mf6vqn`
  (clean gz checks `location.protocol === "https:"`, so `http:` ->
  `tp025wrwc`). Virtual yielded literal `"158.0.8127.109"` (Chrome
  version-like), so raw `gz` behavior/return on virtual needs direct probing
  rather than assuming clean deobfuscation is complete here.
- Raw token builder near offset 272102: starts its inline builder with
  `n=sh(_B()), r=sh(gB()), i=sh(hB()), a=ov` then appends encoded lengths and
  the three strings `n+r+i`. Thus the script URL sentinel/real URL, event
  hash, and location port are directly embedded in the request-token payload.

## CRITICAL CORRECTION: production loads Castle as an ES module via dynamic import()

- Found in cached X production boot chunk
  `.cache/api-bundles/assets/startup-dynamic-cd5348d913d44.js` (real X code):
  `import("./db7df1b73-cddbb1d2f3f75.js").then(t=>e(t.default,1))` inside
  `Promise.resolve().then(()=>G(()=>import(...), ...)).then(e=>e.configure({pk:n}))`.
  Actual resolved X SDK URL from `.cache/runtime-discovery.json` is
  `https://abs.twimg.com/x-web/x-web/assets/db7df1b73-cddbb1d2f3f75.js`.
- Raw bundle itself begins with rolldown wrapper using `import.meta.url` and
  ends with `export default t();`, confirming it is an ES module, loaded by
  dynamic `import()` from `startup-dynamic` chunk.
- Per HTML spec, `document.currentScript` is ALWAYS `null` while executing an
  ES module. Therefore in real production X:
  - `a$` takes its null branch (`a$[1][3][4] = null`),
  - `_B()` returns the sentinel `"95an30"`,
  - `hB()` reads `window.location.port` (empty on default HTTPS), so `""`,
  - `arr17[23]` is exactly the virtual value
    `"\x03\x06\x06\x0095an30000000"`.
- Our earlier real-Chrome probe loaded a modified classic `<script>` and thus
  captured a script `currentScript` that production X never has. That probe's
  `_B`/`arr17[23]` result was an artifact; the earlier note calling
  `document.currentScript` a production fidelity gap is WRONG for X's ES
  module loading path. Virtual's null-currentScript behavior matches
  production. (Classic-script Castle integrations on other sites would see
  non-null, hence the SDK still contains both branches.)
- `hB` difference in the old localhost probe was likewise only the ephemeral
  HTTP test port; on real X HTTPS, `hB()=""`, matching virtual.
- Next: rerun real Chrome probe loading the SDK as an ES module over an
  intercepted `https://` origin (no external network) to verify `_B`,
  `arr17[23]`, `arr17[249]`, `arr17[549]` under production-like module + HTTPS
  conditions and capture actual `bz()` callback argument `e`.


## Production-like real Chrome ES-module probe (22 Dec, new ground truth)

Scripts/logs: `tmp/probe-castle-deep.ts` (virtual raw SDK instrumented) and
`tmp/probe-castle-module-real.ts` (real Chrome via Playwright, local HTTPS
route for `https://castle-probe.test`, SDK loaded by dynamic
`import('/castle-debug.js')` as a real ES module; no external network).
Both raw-SDK probes captured the callback argument `e` of `bz().then(e=>...)`.

### Module loading matches virtual for script/location sentinels

Real Chrome (`module-https-default` and `module-https-no-automation`) under
module loading + HTTPS now gives:

- `document.currentScript === null` at and after evaluation.
- `a$` all-null snapshot, identical shape to virtual.
- `_B() === "95an30"`, `hB() === ""`, `gB() === "000000"` — identical to
  virtual.
- `arr17[23] === "\x03\x06\x06\x0095an30000000"` — identical to virtual.

This confirms the earlier correction: virtual's null `currentScript`,
sentinel `_B`, empty `hB`, and `arr17[23]` all match real X production module
loading. The prior classic-script HTTP probe's URL/port in `_B`/`hB`/`[23]`
was a test-loading artifact, not production behavior.

### Platform/version comparisons (not telemetry bugs)

- `arr17[249]` formula re-confirmed:
  - virtual (Windows profile): `cse=""`, `sse="Windows"`, `ose="x86"` ->
    `"\x03\x00\x07\x03Windowsx86"`.
  - real Chrome module HTTPS (Linux): `cse=""`, `sse="Linux"`, `ose="x86"` ->
    `"\x03\x00\x05\x03Linuxx86"`.
  Thus earlier `95an30`/`0qk44uiyx` values were old classic/HTTP probe
  artifacts; current module HTTPS values are real UA-data fields and virtual
  correctly mirrors the formula with its configured platform.
- `arr17[549] = Wte(gz())`:
  - `gz()` succeeds on HTTPS and resolves to a 13-element array:
    `[2, false, navigator.userAgent, JSON.stringify(userAgentData.brands) or "NA",
      userAgentData.mobile, platform, architecture, bitness, model,
      platformVersion, uaFullVersion, JSON.stringify(fullVersionList) or "NA",
      <unset/undefined when UA-CH exists; "NA" when no userAgentData>]`.
    On failure paths it resolves to sentinel strings (`fl6xo31`, `tp025wrwc`,
    `3r538dc`, `mlghoinh`, `cn40thadlt`, `ddopt5`, `fr5v7qgl4s`,
    `r5gpy2a6d`, plus extracted errors).
  - `gz()` starts by checking `typeof SharedWorker === "undefined"` ->
    `fl6xo31`, then requires `location.protocol === "https:"` else
    `tp025wrwc`, `Symbol`, collector SharedWorker URL availability, timeout
    `cn40thadlt` (1500ms without URL, 3000ms with URL), Blob/URL support, and
    SharedWorker message validation.
  - `Wte(e)` exact map (from clean source line 16341):
    `fl6xo31->uhw596`, `tp025wrwc->2mf6vqn`, `3r538dc->0qk44uiyx`,
    `mlghoinh->wdcvdlb`, `cn40thadlt->22vxggcb`, `ddopt5->mkjdtocx40`,
    `fr5v7qgl4s->85rwcw`, `r5gpy2a6d->j4gapcg7`; other strings pass through;
    falsy -> `"95an30"`; array with `e[0]!==2` -> `"srlelb6"`; array with
    `e[0]===2` -> `e[10] || "oypjnb"`.
  - Real module HTTPS returns `"158.0.8127.18"` (its `gz()[10]` UA full
    version); virtual returns `"158.0.8127.109"` (virtual Chrome full version).
    Old real HTTP probe returned `"2mf6vqn"` only because `http:` failed the
    HTTPS check -> `tp025wrwc` -> `Wte` maps to `2mf6vqn`. Virtual's HTTPS-like
    success result is correct under production conditions; difference is just
    Chrome version string.
- `gzResult` in virtual is the 13-element array above with virtual values
  (`2,false,"<UA>","[{...Chromium 158...}]",false,"Windows","x86","64","NA",
  "19.0.0","158.0.8127.109","[{...}]",undefined`).
- `arr17[415] = fie(e) ? 28537 : 19589` where
  `fie(e) = !!e?.[2][3][7][6] && !!e[2][3][7][6]?.[1][2][6][1]`.
  In new module HTTPS real Chrome `fie(e)` is false -> 19589, matching
  virtual. Old classic probe's 28537 was a loading-path artifact. Earlier note
  about this slot should not be treated as a virtual mismatch.
- `arr17[404] = hashString32_2(Cie())`; `Cie` reads `document.title` via the
  clean DOM helper (`e.title`, null -> `"95an30"`). Virtual test page had no
  title element (or empty title), giving `""`; real module probe page had
  `<title>Login</title>`, giving `"6xJtXhTL1MsNXg=="`. Thus `[404]` depends on
  page title, not a virtual bug; `hashString32_2("")` returns `""` (empty
  input yields empty base64 string).
- `arr17[688] = vf(hashString32(JSON.stringify(arr17[456])).slice(0,1))` was
  `"YVk="` in both virtual and module real (old classic real had `"AVk="`),
  another old probe artifact eliminated under module HTTPS.

### `arr17[257]` reveals virtual auto-dispatched devicemotion sensor event

- Virtual gives `arr17[257] = true`; real module HTTPS Chrome gives `false`.
- Source: `Qoe()` returns `K$[0][46][7][5]`; initialized `false` in `K$`
  (clean line 26107), and set true only in the `window.addEventListener(
  "devicemotion", ...)` handler (line 28094):
  `K$[0][46][7][5] = K$[0][46][7][5] || Fe !== null`, where
  `Fe = typeof ue.interval === "number" && Number.isFinite(ue.interval) ? ue.interval : null`.
  Any devicemotion event with numeric `interval` flips this flag true.
- Virtual bootstrap (`packages/bootstrap/src/browser/events.ts:1158` and
  `crates/virtual/src/ops/bootstrap.js:919`) defines a sensor-event queue that
  dispatches synthetic trusted `devicemotion` events with `interval: 16`
  (`queueSensorEvent("devicemotion")`), plus `deviceorientation` /
  `deviceorientationabsolute` with all-null orientation values. Real headless
  Chrome on this Linux desktop fired no devicemotion before the probe read, so
  the flag stayed false.
- This is a concrete virtual fidelity item to consider: either gate automatic
  sensor event simulation behind an explicit device/sensor capability (e.g.
  not firing on desktop/no-sensor profiles), or align the synthetic event
  cadence/interval/trusted semantics with real Chrome. Castle's fingerprint
  token captures both the devicemotion-derived flag (`arr17[257]`) and the
  event traces recorded by the same handler.
- Virtual's `DeviceMotionEvent` prototype currently exposes `interval` and
  acceleration/rotationRate state; default constructor `interval` is 0, while
  its auto-dispatched event uses 16.

### `arr17[474]` and network environment

- Real module HTTPS probe returned IP-like values in `arr17[474]` (an IPv6
  value in one run, IPv4 in another); virtual returned its deterministic
  synthetic IPv4-looking value. Values are sanitized here on purpose.
- `arr17[474] = ure(e)` after async `pz()` resolves; `ure` uses `ys(e)`/`bs(e)`
  state to return either result, timedOut sentinel `"srlelb6"`, error sentinel
  `"mkjdtocx40"`, `"oypjnb"`, or `"95an30"`. Probe captured synthetic IP-like
  output even though virtual network was blocked; real Chrome can still expose
  network address candidates through WebRTC/ICE-like mechanisms despite HTTP
  route interception. Treat this slot as network/STUN environment dependent,
  and sanitize before reporting.

## Module+HTTPS real-vs-virtual probe (779 slots) and remaining diffs

### Probe setup and authoritative artifacts

- Captured full 779-element `arr17` plus `a$`, `_B`, `hB`, `gB`, `li`, `fI`,
  `cse`, `sse`, `ose`, `PB`, `tue`, `Yle`, `Kce`, `Lse`, `Yie`, `gzResult`,
  token length, and browser environment.
- Virtual snapshot: `tmp/arr17-virtual-module.json` (tokenLen 5973, arr17len
  779). Env: Linux Chrome 158 UA override, platform Linux x86_64, timezone UTC,
  hardwareConcurrency 8, deviceMemory 8, screen 1920x1080 avail 1920x1040,
  inner/outer 1440x900, DPR 1, title `Login`, protocol `https:`,
  `document.currentScript === null`, SwiftShader GL.
- Real default snapshot: `tmp/arr17-real-module-default.json` (tokenLen 6201).
- Real no-auto snapshot: `tmp/arr17-real-module-noauto.json` (tokenLen 6201,
  arr17len 779). Real env: HeadlessChrome 158.0.8127.18 UA, Linux x86_64, UTC,
  hardwareConcurrency 6, deviceMemory 4, screen 1920x1080 avail 1920x1080,
  inner/outer 1440x900, DPR 1, title `Login`, `https:`,
  `document.currentScript === null`, SwiftShader GL.
- Diff report: `tmp/arr17-module-diff-report.txt` — 141 differing slots:
  `[11, 31, 54, 75, 96, 106, 115, 119, 146, 147, 153, 165, 188, 194, 196,
  215, 221, 225, 234, 239, 241, 257, 273, 283, 314, 317, 321, 339, 360, 399,
  405, 409, 418, 420, 445, 459, 460, 462, 463, 464, 474, 475, 487, 496, 497,
  509, 513, 517, 530, 531, 549, 562, 569, 576, 591, 594, 600, 602, 648, 659,
  672, 694, 695, 696, 699..778 (with a few gaps)]`.
- Real default vs real no-auto differed in 66 slots, mostly `[694..778]` plus
  early slots `[11,26,146,147,194,196,239,273,314,418,443,460,464,497,509,...]`,
  showing automation/event/timing sensitivity. Raw Dec 22 snapshots remain
  authoritative for current values; `tmp/arr17-map.txt` values can be stale.
- These two runs are NOT fully matched environments: virtual and real differ
  in hardwareConcurrency (8 vs 6), deviceMemory (8 vs 4), availHeight (1040 vs
  1080), UA-CH brands/version (159 vs 158), GL? (both SwiftShader), and harness
  details. Do not label environment-caused diffs as virtual bugs without
  controlling for them.

### Concrete virtual UA override inconsistency

- Virtual probe overrode `profileOverrides.userAgent` to the real Linux
  HeadlessChrome 158 UA and set platform/timezone/hardwareConcurrency 8/
  deviceMemory 8/availHeight 1040/SwiftShader.
- Virtual navigator still exposed inconsistent modern client hints:
  `navigator.userAgentData.brands = [Chromium 159, Not/A)Brand 8, Google Chrome
  159]` and `uaFullVersion = "159.0.8154.59"`, yielding `arr17[549] =
  "159.0.8154.59"` vs real `"158.0.8127.18"`. Virtual `Kce` also remained
  `"159.0.8154.59"` vs real `"158.0.8127.18"`.
- Cause in virtual `crates/virtual/src/config.rs`: `ProfileOverrides` exposes
  `user_agent` (applied to `user_agent`/`app_version`) but not
  `ua_brands`, `ua_full_version`, `ua_platform`, `ua_platform_version`,
  `ua_architecture`, `ua_bitness`, or `ua_model`. `chromium_base` hardcodes
  `ua_brands=[Chromium 159, Not/A)Brand 8, brand(brand_name, brand_ver)]` and
  `ua_full_version:"159.0.8154.59"`; `LinuxChrome` changes UA/platform/GL but
  leaves those client hints stale. Virtual fidelity recommendation: when UA or
  preset is overridden, synchronize UA-CH brands/fullVersion/platformVersion/
  architecture/bitness/model too, or expose all those fields in
  `ProfileOverrides`.

### Environment-derived slots decoded by inverting `vr`/`_r`

- Inverse helpers verified: `inv_r(y) = ror(y,29)-1021 mod 2^32`;
  `invvr(y) = ((y-1559) xor 0xfffffca3)+355 mod 2^32`.
- `arr17[475] = vr(screen.availHeight)` via wrapper `_t`; virtual raw 1040,
  real raw 1080. Exact match to env mismatch, not a logic bug.
- `arr17[531] = vr(navigator.hardwareConcurrency)` via `cne()` (clean 16524),
  assignment line 13126; virtual raw 8, real raw 6. Exact env match.
- `arr17[188] = _r(history.length)` via `pce()`/`ri()`; virtual raw 1, real raw
  2. Likely harness artifact: virtual probe used `loadHtml`/about-ish setup vs
  Playwright `page.goto` after `about:blank`; verify with production
  `session.goto` before calling it a virtual bug.
- `arr17[517] = vr(Sne())`, where `Sne() = Go(4)[1][4] || 0`. `Go` counts DOM
  `img/style/script/p`; `[1][4]` is script element count. Virtual raw 0, real
  raw 1 because real probe HTML contained `<script type=module>` and virtual
  probe loaded SDK with `loadScript`; harness artifact. Verify production
  virtual DOM script-node counts.
- `arr17[96] = _r(Cs().length)` via `Jle`; `Cs()` walks own property names of
  `navigator` and prototypes. Virtual raw 85, real raw 81 (4 more own names).
  Concrete virtual navigator-surface difference; exact property-list diff still
  to enumerate.
- `arr17[591] = vr(ar(!!navigator.bluetooth presence))` via `ate`; virtual
  raw 1 (truthy bluetooth object path), real raw 4290247047 / raw path where
  `Nf(navigator, "bluetooth")` errors or absent. Concrete virtual exposes
  `navigator.bluetooth` where this real headless Linux Chrome does not.
- `arr17[221] = vr(Ise())`, where `Ise` reads `K$[0][0][0][7]` (event/telemetry
  counter); virtual raw 1, real raw 0. Counter increments at clean line 8928
  in an `else` path and feeds `Tte` ratio; needs event-path tracing.
- `arr17[119] = vr(Ele(hzResult))`; virtual raw 1, real raw 0. `Ele(e)` is
  truthy only when `Array.isArray(e) && e.length !== 0 && e[2]` truthy. `hz()`
  is async mediaDevices/track feature probe result. Needs shape tracing for
  concrete gap.

### Major WebGPU / `extractError2` divergence

- `extractError2` (clean lines ~14781-14860) checks `navigator.gpu`, calls
  `requestAdapter()`; if it resolves an object, extracts `vendor`,
  `architecture`, `numFeatures`, `isFallback`, and `limits`; if null resolves
  fabric/string `"mkjdtocx40"`; absent/throw maps `"vnh79ao8"`/message.
- Real headless Chrome `navigator.gpu.requestAdapter()` resolved `null`, so the
  error string path produced `e = "mkjdtocx40"`:
  - `arr17[31] = _r(cB("mkjdtocx40"))`, raw 1823543209 -> `_r` value
    `-845798796`.
  - `arr17[241] = encodeBase64(gse("mkjdtocx40"))`; `gse` maps to `"oypjnb"`
    -> `"8nryhPJ78nXyefJt"` (real snapshot).
  - `arr17[321] = encodeBase64_1(Gae("mkjdtocx40"))`; real `"zJe6l82Xy5fPl9OX"`.
  - `arr17[445] = hashString32_2(zre("mkjdtocx40"))`; real
    `"bV6F8c1eNMsNXtw4"` (matches `hashString32_2("oypjnb")`).
  - `arr17[530] = vr(lne("mkjdtocx40"))`; real `lne = 3831589178`, `vr` raw
    result 463380875.
- Virtual returned a non-null WebGPU adapter object: `[31]` raw `numFeatures=21`
  (value 1073741954 -> `_r` inverse 21), `[445]` empty string (architecture
  empty/undefined path), `[530]` vr(false)=2133, and `[241]`, `[321]`, `[153]`
  differ due adapter fields. `arr17[153] = encodeBase64(Kce(e))` also tracks
  version/UA-CH (virtual 159 vs real 158) plus WebGPU-derived fields.
- Virtual's WebGPU surface is much richer than this real headless Chrome's
  null adapter. Recommendation: make virtual WebGPU/headless profile capability
  explicit (requestAdapter null/absence for headless/no-WebGPU or emulate real
  adapter limits/features faithfully); align UA/version fields used in `Kce`.

### Timing, worker, probe, and event-loop slot findings

- `[594] = _r(nte(izResult))`: `iz()` is async worker/timing/debugger probe
  returning a timing number or sentinel strings (`"xw110r8aqy"`,
  `"jh4zxydec6"`, `"q9fn5df"`); virtual raw `_r` 1, real raw 200. Source clean
  `iz` 13566, `nte` 15853, caller 12613..12615. Needs worker/timing trace.
- `[273] = vr(Loe())`, raw virtual 896 vs real 549; `Loe` (clean 19239) uses
  `Is()` and `arr27[11][0][5]`. `[460] = vr(wre())`, raw virtual 121 vs real
  187; `wre` (clean 17242) also depends on `arr27[11][0][5]`. Inspect
  `arr27[11][0][5]` definition/cadence.
- `[147] = _r(Qce())`, raw virtual 895 vs real 695; `Qce` (clean 20924)
  reads performance navigation/load timing via `Fs()/Rs()`.
- `[194] = _r(sce())`, raw virtual 968 vs real 698; `sce` (clean 20394) reads
  `domInteractive` timing via `Fs()/Rs()`.
- `[314] = _r(Qae())`, raw virtual 1016 vs real 321; `Qae` (clean 18801)
  compares `arr23[3]` vs `arr22[20][2][3]` timing fields.
- `[420]`: wrapper `function(){ if(typeof _o!=="function") ... else return _o(); }()`
  hashed with `vr`; raw virtual 7762 vs real 450. `_o()` clean 2853 calls
  `sfe()` inside try/catch. Needs `sfe`/navigation timing trace.
- Timing-hash wrappers `[11]`, `[115]`, `[146]`, `[418]`, `[497]`, `[459]`,
  `[513]` hash timing values (often `e*1000` then `Math.imul`/`Af`); all
  naturally differ between virtual's deterministic clock and real Chrome, but
  final production signature fidelity depends on realistic timing distribution.
- `[106] = _r(on(...))`: wrapper `on` at clean 319; call site clean
  21348/21350 passes `on(1823543209)` or `on(0)` depending on `mo`; raw
  virtual 12 vs real 1. Needs tracing of `mo`/call branch.
- `[54]`: serialized probe string
  `"\x06\x02\x08\x02\x03\x00\x04[]e4ab5ce0[]w3cglsl"` vs real
  `"\x06\x02\x08\x02\x03\x00\x04[]429640c6[]w3cglsl"`; generated at clean
  12656 from `zue/Rue/Lue/Iue/Fue/Pue` and WebGL shader translation detection
  (`w3cglsl`). Needs decode of source substrings and WebGL/ANGLE differences.
- `[75] = encodeBase64_1(an(...))`; virtual and real base64 outputs differ in
  middle ordering while sharing long prefix/segments. Clean wrapper `an` line
  316; trace caller/payload to identify canvas/font/GL/timing probe.
- `[165]` base64 payload differs; clean line 551 wrapper. Inspect caller.
- `[487]` and `[509]` are two-integer arrays whose values differ due
  hash/timing calculations (map values stale; use runtime JSON).
- `[694..778]` are base64_2-encoded per-sample event-loop/timer/event timing
  values; nearly all differ between deterministic virtual clock and real
  Chrome. They likely encode event dispatch order/intervals and are sensitive
  to synthetic sensor events and timer scheduling.
- Other remaining encoded/hash diffs to map at source level: `[165,196,215,225,
  234,239,257,283,317,339,360,399,405,409,462,463,464,487,496,509,549,562,569,
  576,600,602,648,659,672]`; many are downstream of WebGPU/UA/timing/media
  probes and should be rechecked after environment matching.

## Matched-real probe findings: SharedWorker truth, tamper probes, exact navigator diff

### Exact `Cs()` navigator property diff (explains `arr17[96]`)

- Built a real probe matching virtual's hardware/device/screen values and
  collected `Object.getOwnPropertyNames` across the full `navigator` prototype
  chain.
- Real headless Linux Chrome chain counts: own 0 + Navigator.prototype 69 +
  Object.prototype 12 = 81. Virtual chain counts: own 0 + prototype 73 +
  Object.prototype 12 = 85.
- Virtual exposes exactly four extra properties, all on
  `Navigator.prototype`: `bluetooth`, `canShare`, `globalPrivacyControl`,
  `share`. No missing properties on real's side.
- This fully explains `arr17[96] = _r(Cs().length)` raw 85 vs 81.
- Virtual fidelity recommendation: gate platform/feature-dependent navigator
  members by browser preset and platform. For ChromeDesktop Windows, Web Share
  (`canShare`/`share`) and likely Web Bluetooth may be appropriate; for
  LinuxChrome/headless-style profiles they should match real Linux Chrome
  exposure. `globalPrivacyControl` should reflect actual GPC/feature state
  rather than being unconditionally present. Current virtual exposes all four
  on every preset.

### `arr17[54]` is a tamper/overridden-property detector

- In a real probing run, using JS `Object.defineProperty` on
  `Navigator.prototype` for `hardwareConcurrency` and `deviceMemory` (even with
  getter functions spoofed as native-looking) changed `arr17[54]` from
  `"\x06\x02\x08\x02\x03\x00\x04[]e4ab5ce0[]w3cglsl"` to
  `"\x06\x02\x08&\x03\x00\x04[]3c93600b[\"hardwareConcurrency\",\"deviceMemory\"]w3cglsl"`.
- The serialized probe visibly carried the names of the two modified
  properties, proving `[54]` includes a tamper/descriptor/toString integrity
  check (serialized around clean lines 12656-12690 using
  `zue/Rue/Lue/Iue/Fue/Pue`, totaling `w3cglsl`).
- Virtual's clean probe produced `[]e4ab5ce0[]w3cglsl`, i.e. no tamper marker,
  so virtual's built-in profile overrides are registered natively rather than
  as detectable JS patches. Keep it that way: any fidelity override added on
  the JS side must preserve descriptor/native-function appearance or it will
  be flagged in `arr17[54]`.

### `gz()` runs in a SharedWorker realm and ignores page-level CDP UA spoofing

- Real Chrome test: CDP `Emulation.setUserAgentOverride` with 159 client hints
  made page-level `navigator.userAgentData` and
  `getHighEntropyValues(...)` report Chromium/Chrome 159,
  fullVersion `159.0.8154.59`, platformVersion `6.8.0`, model `NA`.
- However Castle's `gz()` (which creates a Blob SharedWorker, clean source
  ~14608) received the browser's REAL worker-realm values:
  `[2,false,UA,Not.A/Brand 24/Chromium 158,false,Linux,x86,64,NA,NA,
  158.0.8127.18,[Not.A/Brand 24.0.0.0, Chromium 158.0.8127.18],null]`.
- So page-level CDP UA overrides do not propagate into the blob SharedWorker;
  `gz()` is intentionally a worker-realm browser-truth probe and will expose
  page-vs-worker disagreement. Virtual's SharedWorker currently sees the same
  overridden profile (159/6.8.0), i.e. page and worker always agree.
- Consequence for probing: CDP UA spoofing cannot make real Chrome's `gz()`
  match a virtual 159 profile. For true desktop parity, compare virtual
  ChromeDesktop/158 against a real Chrome 158 or otherwise account only for
  worker-realm version fields. For virtual fidelity: ensure worker and page
  realms derive from one canonical profile (already consistent), and consider
  whether simulated overrides should ever look like CDP/page-only spoofing.

### Fixed-seed virtual nondeterminism observed

- Two identical virtual module+HTTPS runs (same env, fixed seed 42,
  `clockStartMs=1760000000000`) differed in exactly two slots while tokenLen
  stayed 5973:
  - `arr17[239]`: `-16917` vs `-17274`. `[239] = vr(Kn(...))`; `Kn` wrapper
    clean line 479; caller `vse` clean 19626 maps `GZ` -> `Kn(1291273403)` or
    `Kn(GZ || 224279500)`.
  - `arr17[509]`: `[2148956914,742700396]` vs `[2149055218,742700396]`.
    `tee` wrapper clean 821; `Ane` clean 16752 supplies
    `i$?.[1][1][0]` timing into `tee`.
- Both are timing-derived and first word changes while second hash word stays
  fixed. Worth tracking as virtual reproducibility/timing-source fidelity:
  fixed seed should ideally make all timing probes deterministic unless the
  real timing source is intentionally host-dependent.

### Input-telemetry probe: synthetic key events, `ume` map, and sensor-timer trigger

Probe `tmp/probe-castle-telemetry.ts` (raw SDK instrumented via `__castleDbg`/`__bzArg`,
fixed seed 42, `chrome-desktop` + Intel WebGL override) ran four modes:
`none` (no clock advance/input), `castle` (JS-dispatched keydown/keyup/input,
no `code`), `type` (`session.input.type(..., "a", {organic:true})`),
`trusted-direct` (keydown/input/keyup with `_trusted:true`, `code:"KeyA"`,
`keyCode:65`). Outputs `tmp/telemetry-{none,castle,type,trusted-direct}.json`.

- `ume` field semantics confirmed from clean source:
  - `ume[1][6][1][3][2][2]` is a `Map` keyed by `e.code` of currently pressed
    keys (clean 7361/7479 store keydown, 27587 keyup looks up and deletes by code).
  - `ume[1][6][1][3][0][6][6][4]` = invalid key count, incremented by `Ou()`
    (clean 7225). Keydown `see(e)` and keyup both call it when `!e.code` or the
    key is unmatched (clean 7363, 27589). It is the field serialized via clean
    17816/18644.
  - `ume[0][8][7][4]` = 5-bucket key category counts filled at clean 7393 from
    the classifier at clean 7358-7390 (`Key[A-Z]` -> alphabetic, etc.).
  - `ume[0][16][5][2][0][1]` is a 7-slot array whose slot 6 counts unmatched
    `input`/`beforeinput` pairs: input handler clean 27054, beforeinput handler
    clean 27568, pairing via `Mu(Tu(e), kind)` with per-element pending queue
    `ume[0][16][5][1][1][5][0]` created by `ju()` clean 7276-7291; `Tu()` assigns
    WeakMap element IDs starting at 1 (`vme`, clean 7162-7174).
  - `ume[1][6][1][3][1][0][7][4]` is incremented in `Nu()` (clean 7333/7341) when
    pending key/composition state is flushed on blur (clean 27136),
    visibilitychange-hidden (27271), or pagehide (27623).
  - `ume[2][14][3]` read by the probe as totalInputEvents was 0 in untouched
    `none` and 3 in all active modes (keydown+input+keyup), but its increment
    site is missing from the partial cleaned source.
- Concrete virtual input gap: `virtual/crates/virtual/src/lib.rs` `dispatch_type`
  (~951-987) and `session.input.type(..., {organic:true})` dispatch only
  `KeyboardEvent('keydown', {key:c, bubbles:true, cancelable:true, _trusted:true})`,
  then `setAttribute('value')`, then `new Event('input', {bubbles:true,
  _trusted:true})`, then `KeyboardEvent('keyup', {key:c, bubbles:true,
  _trusted:true})`. They omit `code`, `keyCode`, `which`, `charCode`,
  `shiftKey/ctrlKey/altKey/metaKey`, omit the real `beforeinput` event, and use
  a plain `Event` instead of an `InputEvent` carrying `inputType`/`data`.
  - Result in Castle: `type` mode produces the same telemetry as raw untrusted
    JS events: `invalidKeyCount=2` (keydown+keyup both lack `code`),
    `keyCounts=[0,0,0,0,0]`, keyTotals empty; `castle` mode identical.
  - `trusted-direct` with `code:"KeyA", key:"a", keyCode:65, _trusted:true`
    eliminates `invalidKeyCount` (`0`) and fills the alphabetic key bucket
    `[1,0,0,0,0]` with keyTotals timing populated. Missing `beforeinput` still
    increments unmatched input-pair slot (`inputStats[6]` = 1, or 2 in
    trusted-direct). Real browsers supply `code`/key codes and fire
    `keydown -> beforeinput -> input -> keyup` for text entry; virtual should
    synthesize that complete, internally consistent sequence (including
    proper `InputEvent` and `_trusted` semantics) to avoid a detectable
    invalid-input telemetry signature. Note `isTrusted` itself is preserved by
    virtual's `_trusted` init flag for KeyboardEvent/Event.
- Sensor timer confirmed as the cause of `arr17[257]`/K$ differences:
  - `none` mode (no clock advance after SDK setup): `arr17[257]=false`,
    K$ `orientationCount=0`, `absoluteOrientationCount=0`, `noQuaternionCount=0`,
    `trustedOrientationCount=0`, tokenLen 6021.
  - All active modes advanced the virtual clock (420+280+650+180 ms): the 16ms
    sensor queue registered when Castle attaches sensor listeners fired once:
    `arr17[257]=true`, K$ `orientationCount=1`, `absoluteOrientationCount=1`,
    `noQuaternionCount=1`, `trustedOrientationCount=2`, `orientationLastTs=16`,
    `absoluteLastTs=16`, tokenLen 6209 (type/castle) or 6213 (trusted-direct).
  - Clean K$ handler `Vd` (clean 8814-8925) increments
    `K$[0][0][0][7]` (ordinary deviceorientation count) and sets
    `K$[2][6][1]`; absolute orientation increments `K$[0][54]` and
    `K$[2][14][3][3]`; trusted increments `K$[0][17][2][3]`; all-null Euler
    increments `K$[0][32][1][1]`. `arr17[221] = vr(Ise())` therefore becomes
    raw 1 (2132) in virtual after any >=16ms clock advance vs raw 0 (2133) on
    real headless / untouched virtual.
  - `arr17[119] = vr(Ele(hzResult))` stays raw 1 (2132) in untouched virtual
    too because `hz()`'s enumerateDevices promise resolves with the virtual
    media-device list; real headless gave raw 0 (2133). This is a separate
    mediaDevices surface mismatch, not the sensor timer.
- Fixed-seed timing slots still vary with interaction timing/input:
  - `arr17[239]`: none `-16951`, castle `-16985`, type `-15347`,
    trusted-direct `-13931`.
  - `arr17[509]`: none `[2149022450,742700396]`, castle
    `[2149055218,742700396]`, type/trusted-direct same as none.
  - `arr17[694..698,760]`: none
    `['/czI0A==','/czI0A==','/czI0A==','/czI0A==','7WJiag==','DuvI0A==']`;
    active modes `['9WZiag==','/czI0A==','/QQEBA==','9WJiag==','7WJiag==','FoQEBA==']`.
  - tokenLen: none 6021, castle/type 6209, trusted-direct 6213; interaction
    timing and input telemetry feed directly into token length.
