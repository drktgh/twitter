# Handoff — `@drktgh/twitter` Login Reliability & DOM Hydration Investigation

Date: 2026-12-22
Base repo: `/home/drktgh/github/drktgh/twitter` (previous `HEAD`: `3ff53db`)
Runtime dependency: `/home/drktgh/github/drktgh/virtual` (`castle-decoder` @ `c73a780`, release `virtual_bridge` built `Dec 22 00:29`)

> **Security:** Zero credentials, passwords, cookies, `auth_token`, `ct0`, or `.env` values are included in this document.

---

## 1. Current State & Fixes Applied in This Commit

Five concrete pipeline/hygiene bugs were identified and fixed before handoff:

1. **`src/runtime/session.ts` — Removed JS prototype/global monkey-patching from default boot**
   - Removed `await installAdaptiveBootHooks(session)` from `VirtualRuntime.ensureBooted()`.
   - Previously, `ADAPTIVE_BOOT_INIT_SCRIPT` overwrote `globalThis.fetch`, `Element.prototype.remove`, `XMLHttpRequest.prototype.setRequestHeader`, and leaked `globalThis.__xAdaptive`.
   - `Function.prototype.toString.call(window.fetch)` now stays `"function fetch() { [native code] }"`. All discovery falls back cleanly to out-of-band `captureNetworkSnapshot(session)` (`session.network.log()`).

2. **`src/runtime/session.ts` — Stopped blocking CSS and telemetry during boot**
   - Narrowed `DEFAULT_BLOCKED_BOOT_PATTERNS` to media/font only (`*://video.twimg.com/*`, `*://*.twimg.com/*.png*`, `*.jpg*`, `*.jpeg*`, `*.webp*`, `*.woff2*`), matching `virtual/apps/com/x/www/login.ts`.
   - Previously blocked `*.css*`, `pbs.twimg.com`, `analytics.x.com`, `analytics.twitter.com`, `sentry.io`, and `*.ico*`.

3. **`src/runtime/session.ts` — Fixed `navigator.languages` duplicate & hydration stability wait**
   - Deduplicated `languages` (previously emitted `["en-US", "en-US", "en"]` when `locale` defaulted to `"en-US"`).
   - Aligned `settleHydration(session, maxSteps = 12)` with `virtual/apps/com/x/www/login.ts`'s `settleXHydration`: calls `session.clock.runAllTimers()`, advances `500ms` per step, runs timers again, and waits until `[scripts, sheets, cssRules, elems, outerHTML.length]` stays identical across 2 consecutive ticks with `step >= 2`.

4. **`src/runtime/castle.ts` — Guest cookie warmup order, header alignment & step-level errors**
   - Awaits `GET https://x.com/?mx=2` (`guest_id` / `__cf_bm` warmup) **before** discovering/importing the Castle SDK instead of racing in `Promise.all`.
   - Aligned Jetfuel `x-twitter-client-language` with `accept-language` (`input.locale.toLowerCase()`).
   - Added optional `failedStep` / `failedStatus` on `CastleLoginResult` and `[step=<step> status=<status>]` on `begin_login` and `login_enter_password` failures (no secrets).

5. **`src/client.ts` — Default locale, lazy catalog discovery & direct CDN chunk fetch**
   - Changed default `locale` from `"en-US"` to `"en-GB"` to match `virtual/apps/com/x/www/login.ts` and the captured Chrome profile.
   - Removed eager `await this.ensureCatalog()` from all 5 `TwitterClient.login()` branches (`graphql()` already calls `ensureCatalog()` lazily). This fixed the `>25s` hang on cold `cacheDir`.
   - `refreshCatalog()` now only routes `fetchChunk` through `runtime.fetchText()` when `proxyUrl` or `replayHar` is set; otherwise `discoverCatalog()` fetches public `abs.twimg.com` chunks directly in parallel.

6. **`test/adaptive.test.ts` & `test/auth.test.ts`**
   - Updated `VirtualRuntime.settleHydration` test for the stability check (`ticks === 3`, `timerRuns === 4`).
   - Added unit coverage for `guest_id` warmup ordering, aligned locale headers, `[step=begin_login status=400]` error formatting, and lazy `ensureCatalog()` on `login()`.
   - Removed 5 pre-existing non-null assertions (`!`) flagged by `ast-grep`.

---

## 2. Verified Live Login Matrix (2026-12-22)

All runs used a fresh temporary `cacheDir` and spaced attempts (`>= 5s` apart):

| Case | Result | Elapsed | Notes |
| --- | --- | --- | --- |
| `HAR noCatalog` (cold `cacheDir`) | **`ok: true`**, `isAuth: true`, `hasCt0: true` | `9.4s` | Previously hung past `timeout 25` |
| `HAR withCatalog` | **`ok: true`**, `isAuth: true`, `hasCt0: true` | `9.7s` | Passed |
| `ARENA` slot B (`wikifigures`, `withCatalog`) | **`ok: true`**, `isAuth: true`, `hasCt0: true` | `9.8s` | Clean exit `0` via `client.close()` |
| `ARENA` slot C (`drktgh`, `withCatalog`) | **`ok: true`**, `isAuth: true`, `hasCt0: true` | `10.1s` | Clean exit `0` via `client.close()` |
| `ARENA` slot A (`platfurm_`, `withCatalog`) | `ok: false` | `8.8s` | `We've temporarily limited your login. Please try again later. [step=begin_login status=200]` |
| `ARENA` slot D (`dorktigaah`, `withCatalog`) | `ok: false` | `7.4s` | `We've temporarily limited your login. Please try again later. [step=begin_login status=200]` |

> **Ruled out:** Slot A and Slot D failures are **not** invalid passwords. Both fail at `begin_login`, which only sends `username_or_email`, `passkey_session_token`, and `$castle_token` (the password is sent later in `login_enter_password`).
> Note: `/tmp/opencode/test_creds_matrix.ts` omits `client.close()`, so Bun keeps the event loop alive until `timeout 25` kills it after printing JSON. Always call `await client.close()` in ad-hoc test scripts.

---

## 3. Root Cause Analysis from Real Chrome HAR

Analyzed HAR:
`x.com c and d slots 2 times login c logout c login d logout d login c logout c login d logout d.har`
- Size: `39M` (`40,300,000` chars). File is **truncated** mid-JSON during the second Login C; stream-parsing recovered **`483` complete entries** covering:
  - Full Login C #1 (`03:07:23.993Z`–`03:07:41.649Z`) → Logout
  - Full Login D #1 (`03:07:50.157Z`–`03:08:01Z`) → Logout
  - Start of Login C #2 (`03:08:09.059Z`–`03:08:11.211Z`)
- Both C and D succeed repeatedly in real Chrome 159 with identical headers and step sequence.

### 3.1 Primary Smoking Gun: `document.body` Wipes to Empty (`0` bytes / `15` elements) During Hydration

Diagnostic checks against live `https://x.com` on Dec 22, 2026 showed:

| Stage / Environment | `document.body.innerHTML.length` | Total DOM elements | `scripts` | `styleSheets` | `cssRules` | `#react-root` | `window` keys |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `@drktgh/virtual` right after `goto("https://x.com")` | `3210` | `27` | `4` | `4` | — | — | — |
| `@drktgh/virtual` after `settleHydration()` / `settleXHydration()` | **`0`** | **`15`** | `4` | `4` | `4314` | **`null`** | `242` |
| Real Chrome baseline (`CASTLE.md`) | populated | **`317`** | **`5`** | **`9`** | **`5185`** | mounted | `249` |

Key observations:
- Reproduces in **both** `@drktgh/twitter`'s `VirtualRuntime` **and** standalone `login.ts`-style `createVirtual` boot.
- `diag.uncaughtErrors` is `[]`, `diag.blockedRequests` is `[]`, `diag.pendingTimers` is `0`, `console.error` hook captured `[]`, and the Sentry envelope reports `{"type":"session","status":"ok","errors":0}`.
- Resulting `$castle_token` envelope size gap (same `zJANVSRR` prefix):
  - **Real Chrome HAR:** `7,165`–`7,345` chars (`5,305`–`5,438` payload bytes)
  - **`@drktgh/twitter` virtual:** `6,617`–`6,621` chars (`4,893`–`4,897` payload bytes) — **~412–541 payload bytes smaller**

Because X's logged-out page does not mount its welcome UI inside `@drktgh/virtual` (body ends up completely empty), Castle collects a degraded DOM/stylesheet snapshot. That appears sufficient to pass higher-trust accounts (B, C) while pushing stricter accounts (A, D) over X's `begin_login` risk threshold.

### 3.2 X Frontend & Castle SDK Rotation (2026-12-21 19:49:50 GMT)

Live assets captured by `castle_doctor.ts --live` and the Dec 22 HAR:
- Startup loader: `https://abs.twimg.com/x-web/x-web/assets/startup-dynamic-c832fa0e54c88.js` (`805,051` bytes)
- Castle SDK: `https://abs.twimg.com/x-web/x-web/assets/db7df1b73-cddbb1d2f3f75.js` (`670,463` bytes, `sha256` prefix `dd60906eac74db3c`)
- Token prefix changed from `ds_MSfds` (Dec 18 `dfadbe755-c3388ee9375ec.js`) to **`zJANVSRR`**.
- `virtual/apps/com/x/www/castle_doctor.ts --live` reports `payload marker: MISSING` because the new SDK changed the encryption preamble near `new TextEncoder().encode(` to:
  ```js
  t[18]=t[3],t[19]=Cr(t[18]),t[20]=new TextEncoder().encode(t[19]),t[21]=function(e,t){
  ```
  `virtual/apps/com/x/www/decrypt.ts` needs `CASTLE_TOKEN_PREFIX` and `CASTLE_SDK_PAYLOAD_PATTERN` updated (structurally) to decode and diff Dec 22 tokens.
- In `startup-dynamic-c832fa0e54c88.js`, X's own wrapper `WD()` calls `await z3e()` (waits on `requestAnimationFrame` + `setTimeout`, sets `painted: true`) immediately before calling `e.createRequestToken()`.

### 3.3 Secondary Chrome vs Virtual Divergences Observed in HAR

1. **Step pacing**
   - Chrome HAR: `passkey_one_fa` → `begin_login` takes **`2.2s`–`10.0s`** (`castle.ts` advances `450ms`).
   - Chrome HAR: `begin_login` → `login_enter_password` takes **`3.7s`–`4.7s`** (`castle.ts` advances `0ms`).
2. **Pre-login API/telemetry calls**
   - Chrome calls `GET /1.1/help/settings.json`, `GET /1.1/hashflags.json`, and `POST /1.1/flow/timeline.json` (`front:show` → `welcome:show` → `new_onboarding:username:show`) before `begin_login`.
   - `VirtualRuntime` boot already triggers `help/settings.json`, `flow/timeline.json`, and `viewer_context.json`, though not the interactive onboarding `flow/timeline.json` events.
3. **Browser version drift**
   - Real Chrome in HAR: `Chrome/159.0.0.0` (`sec-ch-ua` major `159`).
   - `@drktgh/virtual` `chrome-desktop` preset: `Chrome/158.0.0.0`.
4. **Cookies & headers on `jf.x.com`:**
   - Virtual already obtains `["__cf_bm", "gt", "guest_id", "guest_id_ads", "guest_id_marketing", "personalization_id"]` and matches the exact `jf.x.com` header set (`accept-language: en-gb`, `x-twitter-client-language: en-gb`, `timezone: Asia/Jakarta`, `x-jf-v: JP-5`, `x-jf-client-theme: light`, `x-twitter-active-user: yes`, `origin`, `referer`, `x-guest-token`, `x-client-transaction-id`).

---

## 4. Prioritized Action Plan for Next Agent

1. **Root-cause why `document.body` empties to `0` bytes during `x.com` hydration in `@drktgh/virtual`**
   - Write a small diagnostic script using `createVirtual` (with `bridgeBinaryPath: resolveDefaultBridgeBinary()`) against `https://x.com`.
   - Step through `goto("https://x.com")` and each timer tick individually, logging `document.body.innerHTML.length` and `document.querySelectorAll("*").length` after every tick.
   - Hook `Element.prototype.innerHTML` setter, `Node.prototype.removeChild`, `Element.prototype.replaceChildren`, and `Element.prototype.remove` (diagnostic only, never in prod!) to capture the stack trace that wipes the initial `3,210`-byte body down to `0` bytes.
   - Check the loaded chunks (`entry-client-logged-out-ca67d7edb77fb.js`, `startup-dynamic-c832fa0e54c88.js`, `d4408d31b-c881cbc1991a3.js`, etc.) and any missing Web API or early-return condition (e.g., `requestAnimationFrame`, `IntersectionObserver`, `ResizeObserver`, `matchMedia`, `window.innerWidth`/`innerHeight`, or failed `import()`).

2. **Update `virtual/apps/com/x/www/decrypt.ts` & `castle_doctor.ts` for Dec 21 SDK** *(only if user authorizes editing `/home/drktgh/github/drktgh/virtual`)*
   - Update `CASTLE_TOKEN_PREFIX` / envelope prefix handling to accept `zJANVSRR` (or derive dynamically) and match the new `t[18]=t[3],t[19]=Cr(t[18]),t[20]=new TextEncoder().encode(t[19])` marker structurally.
   - Decrypt and diff fresh virtual tokens against the extracted Chrome HAR tokens to pinpoint every remaining field divergence once hydration mounts the 317-element DOM.

3. **Align `z3e()` paint wait, step pacing, and Chrome 159 preset**
   - Wait for `requestAnimationFrame` + tick before `createRequestToken()` (matching `z3e()`).
   - Add realistic clock advances between `passkey_one_fa` → `begin_login` (e.g. `2.2s–4s`) and `begin_login` → `login_enter_password` (e.g. `3.5s–4.5s`).
   - Bump `chrome-desktop` preset / UA+Client Hints from `158` to `159` when appropriate in `@drktgh/virtual`.

4. **Re-verify all 4 Arena slots (A, B, C, D)**
   - Run one attempt per slot spaced `>= 5–10s` apart; always call `await client.close()` in `finally`.
   - Do **not** retry limited accounts in a loop.

---

## 5. Key Commands & Hard Constraints

```sh
# Typecheck & unit tests in @drktgh/twitter
cd /home/drktgh/github/drktgh/twitter && bun run typecheck && bun test

# Castle SDK doctor in @drktgh/virtual
cd /home/drktgh/github/drktgh/virtual/apps/com/x/www && bun run castle_doctor.ts --live
```

- **Never** read, print, or commit `.env`, `session.json`, passwords, `auth_token`, `ct0`, or cookie values.
- **VCS:** Use `but` (`but status`, `but commit`, `but push`) for all mutations; never raw `git commit`/`git push`; never bypass hooks; zero AI attribution trailers on maintainer repos.
- **TypeScript:** Strict mode, no `any`, no `!`, no `console.log` in library code.
- **External repo:** Do not modify `/home/drktgh/github/drktgh/virtual` unless explicitly requested by the user.
