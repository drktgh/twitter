import { loadArenaEnvConfig, type ArenaAccountConfig } from "../src/arena/index.ts";
import {
  decodeJetfuelResponse,
  discoverCastleAndAuth,
  importCastleHandle,
  type CastleDiscovery,
  type JetfuelDecodedStep,
} from "../src/runtime/castle.ts";
import { resolveClientIdentity } from "../src/runtime/identities.ts";
import {
  createSharedVirtualTransport,
  normalizeClientLanguage,
  VirtualRuntime,
} from "../src/runtime/session.ts";

type Slot = "A" | "B" | "C" | "D";
type Booted = Awaited<ReturnType<VirtualRuntime["ensureBooted"]>>;
type Session = Booted["session"];
type Tx = Booted["tx"];
type SdkHandle = Awaited<ReturnType<typeof importCastleHandle>>;
type Cookies = Awaited<ReturnType<Session["debug"]["cookies"]>>;

interface StepResult {
  readonly status: number;
  readonly bodyBytes: number;
  readonly elapsedMs: number;
  readonly decoded: JetfuelDecodedStep;
}

interface PreparedSession {
  readonly slot: Slot;
  readonly account: ArenaAccountConfig;
  readonly runtime: VirtualRuntime;
  readonly session: Session;
  readonly tx: Tx;
  readonly discovery: CastleDiscovery;
  readonly sdk: SdkHandle;
  readonly locale: string;
  readonly fullLocaleHeader: string;
  readonly timezone: string;
  baseHeaders(url: string, method: "GET" | "POST"): Promise<Record<string, string>>;
  mintToken(): Promise<string>;
  landing?: StepResult;
  dispose(): Promise<void>;
}

interface LoginOutcome {
  readonly ok: boolean;
  readonly begin: StepResult;
  readonly password?: StepResult;
  readonly failedStep?: "begin_login" | "login_enter_password";
  readonly error?: string;
}

const sleep = (ms: number): Promise<void> =>
  ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));

function base64ToBytes(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0);
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

async function fetchStep(
  session: Session,
  url: string,
  method: "GET" | "POST",
  headers: Record<string, string>,
  formBody?: Record<string, string>,
): Promise<StepResult> {
  const started = performance.now();
  const encodedBody = formBody ? new URLSearchParams(formBody).toString() : null;
  const raw = await session.evalAsync<{ readonly status: number; readonly bodyBase64: string }>(
    `async (targetUrl, reqMethod, reqHeaders, reqBody) => {
      const resp = await fetch(targetUrl, {
        method: reqMethod,
        credentials: "include",
        headers: reqHeaders,
        ...(reqBody !== null ? { body: reqBody } : {}),
      });
      const buf = new Uint8Array(await resp.arrayBuffer());
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < buf.length; i += chunk) {
        binary += String.fromCharCode(...buf.subarray(i, i + chunk));
      }
      return { status: resp.status, bodyBase64: btoa(binary) };
    }`,
    [url, method, headers, encodedBody],
    { maxWaitMs: 30_000 },
  );
  const bytes = base64ToBytes(raw.bodyBase64);
  return {
    status: raw.status,
    bodyBytes: bytes.length,
    elapsedMs: Math.round(performance.now() - started),
    decoded: decodeJetfuelResponse(bytes),
  };
}

async function prepareBase(
  account: ArenaAccountConfig,
  sharedBridge: ReturnType<typeof createSharedVirtualTransport>,
): Promise<PreparedSession> {
  const locale = "en-GB";
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const clientLang = normalizeClientLanguage(locale);
  const fullLocaleHeader = locale.toLowerCase();
  const runtime = new VirtualRuntime({
    browser: resolveClientIdentity("web").defaultBrowser,
    locale,
    timezone,
    timeoutMs: 30_000,
    cacheDir: ".cache",
    cacheResponses: true,
    virtualTransport: sharedBridge,
  });

  try {
    const { session, tx } = await runtime.ensureBooted();
    await runtime.ensureHydrated();

    const initialCookies = (await session.debug.cookies()) as Cookies;
    const needsGuestIdWarmup = !initialCookies.some((c) => c.name === "guest_id");
    let guestToken = initialCookies.find((c) => c.name === "gt")?.value ?? "";
    const cachedDiscovery = runtime.discoveryCache;
    const usedCachedCastle = Boolean(
      cachedDiscovery?.castleSdkUrl &&
        cachedDiscovery?.castlePublicKey &&
        cachedDiscovery?.bearerToken,
    );

    let discovery: CastleDiscovery;
    if (usedCachedCastle) {
      discovery = await discoverCastleAndAuth(session, {
        cachedDiscovery,
      });
      if (needsGuestIdWarmup && !guestToken) {
        const guestUrl = `https://api.x.com${discovery.guestActivatePath}`;
        const guestTx = await tx.generateForUrl(guestUrl, "POST");
        const guestRes = await session.evalAsync<{ readonly status: number; readonly guest_token?: string }>(
          `async (url, auth, txId, lang) => {
            const [, resp] = await Promise.all([
              fetch("https://x.com/?mx=2", { method: "GET", credentials: "include" }).catch(() => null),
              fetch(url, {
                method: "POST",
                credentials: "include",
                headers: {
                  authorization: auth,
                  "x-client-transaction-id": txId,
                  "x-twitter-active-user": "yes",
                  "x-twitter-client-language": lang,
                },
              }),
            ]);
            const json = await resp.json().catch(() => ({}));
            return { status: resp.status, guest_token: json.guest_token };
          }`,
          [guestUrl, discovery.bearerToken, guestTx, clientLang],
          { maxWaitMs: 30_000 },
        );
        if (!guestRes.guest_token) {
          throw new Error(`Guest token activation failed (status=${guestRes.status})`);
        }
        guestToken = guestRes.guest_token;
        await session.eval(
          '(gt) => { document.cookie = "gt=" + encodeURIComponent(gt) + "; domain=.x.com; path=/; secure"; }',
          [guestToken],
        );
      } else if (needsGuestIdWarmup) {
        await session.evalAsync(
          `async () => {
            await fetch("https://x.com/?mx=2", { method: "GET", credentials: "include" }).catch(() => null);
          }`,
          [],
          { maxWaitMs: 15_000 },
        );
      }
    } else {
      const warmupPromise = needsGuestIdWarmup
        ? session.evalAsync(
            `async () => {
              await fetch("https://x.com/?mx=2", { method: "GET", credentials: "include" }).catch(() => null);
            }`,
            [],
            { maxWaitMs: 15_000 },
          )
        : Promise.resolve(null);
      const [, resolved] = await Promise.all([
        warmupPromise,
        discoverCastleAndAuth(session, {
          ...(runtime.networkSnapshot ? { snapshot: runtime.networkSnapshot } : {}),
          cacheDir: runtime.cacheDirPath,
          entryUrl: runtime.discoveredEntryUrl,
        }),
      ]);
      discovery = resolved;
    }

    const sdk = await importCastleHandle(session, discovery.sdkUrl, discovery.sdkBody);
    try {
      await session.eval(
        `(() => {
          try {
            if (location.pathname === "/" || location.pathname === "") {
              history.replaceState(null, "", "/i/flow/login");
            }
          } catch {}
        })()`,
      );
      await sdk.call("configure", [{ pk: discovery.publicKey }]);

      await session.input.moveMouse({ to: [420, 310], organic: true });
      await session.clock.advance(420);
      await session.input.moveMouse({ to: [540, 410], organic: true });
      await session.clock.advance(280);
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
      await session.clock.advance(650);
      await session.input.moveMouse({ to: [560, 470], organic: true });
      await session.clock.advance(180);

      if (!guestToken) {
        const existingCookies = (await session.debug.cookies()) as Cookies;
        guestToken = existingCookies.find((c) => c.name === "gt")?.value ?? "";
      }
      if (!guestToken) {
        const guestUrl = `https://api.x.com${discovery.guestActivatePath}`;
        const guestTx = await tx.generateForUrl(guestUrl, "POST");
        const guestRes = await session.evalAsync<{ readonly status: number; readonly guest_token?: string }>(
          `async (url, auth, txId, lang) => {
            const resp = await fetch(url, {
              method: "POST",
              credentials: "include",
              headers: {
                authorization: auth,
                "x-client-transaction-id": txId,
                "x-twitter-active-user": "yes",
                "x-twitter-client-language": lang,
              },
            });
            const json = await resp.json().catch(() => ({}));
            return { status: resp.status, guest_token: json.guest_token };
          }`,
          [guestUrl, discovery.bearerToken, guestTx, clientLang],
          { maxWaitMs: 30_000 },
        );
        if (!guestRes.guest_token) {
          throw new Error(`Guest token activation failed (status=${guestRes.status})`);
        }
        guestToken = guestRes.guest_token;
        await session.eval(
          '(gt) => { document.cookie = "gt=" + encodeURIComponent(gt) + "; domain=.x.com; path=/; secure"; }',
          [guestToken],
        );
      }

      const baseHeaders = async (
        url: string,
        method: "GET" | "POST",
      ): Promise<Record<string, string>> => {
        const [cookiesNow, txId] = await Promise.all([
          session.debug.cookies() as Promise<Cookies>,
          tx.generateForUrl(url, method),
        ]);
        const ct0Now = cookiesNow.find((c) => c.name === "ct0")?.value;
        return {
          accept: "*/*",
          "accept-language": locale.toLowerCase(),
          authorization: discovery.bearerToken,
          ...(method === "GET" ? { "cache-control": "no-cache", pragma: "no-cache" } : {}),
          origin: "https://x.com",
          referer: "https://x.com/",
          timezone,
          "x-client-transaction-id": txId,
          ...(ct0Now ? { "x-csrf-token": ct0Now } : {}),
          "x-guest-token": guestToken,
          "x-jf-client-theme": "light",
          "x-jf-v": discovery.jfVersion,
          "x-twitter-active-user": "yes",
          "x-twitter-client-language": fullLocaleHeader,
        };
      };

      const mintToken = async (): Promise<string> => {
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
          { maxWaitMs: 5_000 },
        ).catch(() => undefined);
        return sdk.callAsync<string>("createRequestToken");
      };

      const prepared: PreparedSession = {
        slot: account.slot,
        account,
        runtime,
        session,
        tx,
        discovery,
        sdk,
        locale,
        fullLocaleHeader,
        timezone,
        baseHeaders,
        mintToken,
        async dispose() {
          await sdk.dispose().catch(() => undefined);
          await runtime.close().catch(() => undefined);
        },
      };
      return prepared;
    } catch (err) {
      await sdk.dispose().catch(() => undefined);
      throw err;
    }
  } catch (err) {
    await runtime.close().catch(() => undefined);
    throw err;
  }
}

async function finishLanding(prepared: PreparedSession): Promise<void> {
  const landingUrl = "https://jf.x.com/onboarding/web?mode=login";
  prepared.landing = await fetchStep(
    prepared.session,
    landingUrl,
    "GET",
    await prepared.baseHeaders(landingUrl, "GET"),
  );
}

async function completeLogin(
  prepared: PreparedSession,
  getCastleToken: () => Promise<string>,
): Promise<LoginOutcome> {
  const beginUrl = "https://jf.x.com/onboarding/web/actions/begin_login";
  const begin = await fetchStep(
    prepared.session,
    beginUrl,
    "POST",
    {
      ...(await prepared.baseHeaders(beginUrl, "POST")),
      "content-type": "application/x-www-form-urlencoded",
    },
    {
      username_or_email: prepared.account.username,
      $castle_token: await getCastleToken(),
    },
  );
  const sessionToken = begin.decoded.uuids[0];
  if (!sessionToken) {
    return {
      ok: false,
      begin,
      failedStep: "begin_login",
      error: begin.decoded.error ?? "no session_token",
    };
  }

  const password = prepared.account.password;
  if (!password) {
    return {
      ok: false,
      begin,
      failedStep: "login_enter_password",
      error: "password missing from config",
    };
  }

  const pwUrl = "https://jf.x.com/onboarding/web/actions/login_enter_password";
  const pw = await fetchStep(
    prepared.session,
    pwUrl,
    "POST",
    {
      ...(await prepared.baseHeaders(pwUrl, "POST")),
      "content-type": "application/x-www-form-urlencoded",
    },
    {
      username: prepared.account.username,
      password,
      session_token: sessionToken,
      $castle_token: await getCastleToken(),
    },
  );

  const homeTx = await prepared.tx.generateForUrl("https://x.com/home", "GET");
  await prepared.session.evalAsync(
    `async (txId) => {
      await fetch("https://x.com/home", {
        method: "GET",
        credentials: "include",
        headers: { "x-client-transaction-id": txId },
      }).catch(() => null);
    }`,
    [homeTx],
    { maxWaitMs: 15_000 },
  );

  const cookies = (await prepared.session.debug.cookies()) as Cookies;
  const hasAuthToken = cookies.some((c) => c.name === "auth_token" && Boolean(c.value));
  const hasCt0 = cookies.some((c) => c.name === "ct0" && Boolean(c.value));
  return {
    ok: hasAuthToken,
    begin,
    password: pw,
    ...(hasAuthToken
      ? {}
      : {
          failedStep: "login_enter_password" as const,
          error: `${pw.decoded.error ?? "auth_token cookie not issued"} (hasCt0=${hasCt0}, kind=${pw.decoded.challengeKind})`,
        }),
  };
}

function summarizeStep(label: string, step: StepResult): string {
  return (
    `${label}: status=${step.status} bytes=${step.bodyBytes} elapsed=${step.elapsedMs}ms ` +
    `kind=${step.decoded.challengeKind} uuids=${step.decoded.uuids.length} ` +
    `actions=${step.decoded.actions.length} error=${JSON.stringify(step.decoded.error)}`
  );
}

function printOutcome(
  mode: string,
  targetSlot: Slot,
  outcome: LoginOutcome,
  details: Record<string, string | number | boolean>,
): void {
  console.log(`\n[${mode}] target=${targetSlot} -> ${outcome.ok ? "PASS" : "FAIL"}`);
  console.log(
    `  pre: ${Object.entries(details)
      .map(([k, v]) => `${k}=${v}`)
      .join(" ")}`,
  );
  console.log(`  ${summarizeStep("begin_login", outcome.begin)}`);
  if (outcome.password) {
    console.log(`  ${summarizeStep("login_enter_password", outcome.password)}`);
  }
  if (outcome.error) {
    console.log(`  failedStep=${outcome.failedStep ?? "unknown"} error=${JSON.stringify(outcome.error)}`);
  }
}

async function runBorrowed(
  donorAccount: ArenaAccountConfig,
  targetAccount: ArenaAccountConfig,
  sharedBridge: ReturnType<typeof createSharedVirtualTransport>,
): Promise<LoginOutcome> {
  const target = await prepareBase(targetAccount, sharedBridge);
  let donor: PreparedSession | null = null;
  try {
    donor = await prepareBase(donorAccount, sharedBridge);
    await finishLanding(donor);
    await finishLanding(target);
    await sleep(450);

    const targetOwnToken = await target.mintToken();
    const usedLengths: number[] = [];
    let pendingDonorToken: string | null = await donor.mintToken();
    const donorTokenProvider = async (): Promise<string> => {
      const token = pendingDonorToken ?? (await donor.mintToken());
      pendingDonorToken = null;
      usedLengths.push(token.length);
      return token;
    };
    const outcome = await completeLogin(target, donorTokenProvider);
    printOutcome(`borrow ${donor.slot}->${target.slot}`, target.slot, outcome, {
      donorTokensUsed: usedLengths.length,
      donorTokenLens: usedLengths.join("+"),
      targetOwnTokenLen: targetOwnToken.length,
      targetLandingStatus: target.landing?.status ?? -1,
      donorLandingStatus: donor.landing?.status ?? -1,
    });
    return outcome;
  } finally {
    if (donor) await donor.dispose();
    await target.dispose();
  }
}

async function runSelf(
  account: ArenaAccountConfig,
  sharedBridge: ReturnType<typeof createSharedVirtualTransport>,
): Promise<LoginOutcome> {
  const prepared = await prepareBase(account, sharedBridge);
  try {
    await finishLanding(prepared);
    await sleep(450);
    const usedLengths: number[] = [];
    let pendingOwnToken: string | null = await prepared.mintToken();
    const ownTokenProvider = async (): Promise<string> => {
      const token = pendingOwnToken ?? (await prepared.mintToken());
      pendingOwnToken = null;
      usedLengths.push(token.length);
      return token;
    };
    const outcome = await completeLogin(prepared, ownTokenProvider);
    printOutcome(`self ${account.slot}`, account.slot, outcome, {
      ownTokensUsed: usedLengths.length,
      ownTokenLens: usedLengths.join("+"),
      landingStatus: prepared.landing?.status ?? -1,
    });
    return outcome;
  } finally {
    await prepared.dispose();
  }
}

const cfg = loadArenaEnvConfig(".env");
const bySlot = new Map<Slot, ArenaAccountConfig>();
for (const acc of cfg.accounts) {
  bySlot.set(acc.slot, acc);
}
for (const slot of ["A", "B", "C", "D"] as const) {
  if (!bySlot.has(slot)) {
    console.error(`Missing account slot ${slot}`);
    process.exit(1);
  }
}

function requireAccount(slot: Slot): ArenaAccountConfig {
  const account = bySlot.get(slot);
  if (!account) throw new Error(`Missing account slot ${slot}`);
  return account;
}

const casesArg = process.argv.find((arg) => arg.startsWith("--cases="))?.slice("--cases=".length);
const cases = (casesArg ?? "A<-B,D<-C,B,C")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
if (cases.length === 0) {
  console.error("No cases selected");
  process.exit(1);
}

const sharedBridge = createSharedVirtualTransport();
const results: Array<{ readonly label: string; readonly outcome: LoginOutcome }> = [];
try {
  let attempt = 0;
  const pace = async (): Promise<void> => {
    if (attempt > 0) await sleep(6_000);
    attempt += 1;
  };

  for (const entry of cases) {
    await pace();
    const borrowed = /^([A-D])<-([A-D])$/.exec(entry);
    if (borrowed) {
      const target = requireAccount(borrowed[1] as Slot);
      const donor = requireAccount(borrowed[2] as Slot);
      results.push({
        label: `${target.slot}<-${donor.slot} token`,
        outcome: await runBorrowed(donor, target, sharedBridge),
      });
      continue;
    }
    if (/^[A-D]$/.test(entry)) {
      const account = requireAccount(entry as Slot);
      results.push({
        label: `${account.slot} self`,
        outcome: await runSelf(account, sharedBridge),
      });
      continue;
    }
    throw new Error(`Unknown case: ${entry}`);
  }
} finally {
  sharedBridge.dispose();
}

console.log("\n=== TOKEN SWAP SUMMARY ===");
for (const item of results) {
  const o = item.outcome;
  console.log(
    `  ${item.label}: ${o.ok ? "PASS" : `FAIL@${o.failedStep ?? "?"}`}` +
      ` begin=${o.begin.status}/${o.begin.bodyBytes}B` +
      (o.password ? ` pw=${o.password.status}/${o.password.bodyBytes}B` : "") +
      (o.error ? ` err=${o.error}` : ""),
  );
}
