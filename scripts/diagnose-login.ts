import { writeFileSync } from "node:fs";
import type { CookieRecord, JsHandle, NetworkLogEntry, VirtualSession } from "@drktgh/virtual";
import { loadArenaEnvConfig, type ArenaAccountConfig } from "../src/arena/index.ts";
import { createLogger, noopLogger, parseLogLevel, type TwitterLogger } from "../src/logger.ts";
import {
  activateGuestToken,
  awaitPaintBarrier,
  buildJetfuelHeaders,
  decodeJetfuelResponse,
  discoverCastleAndAuth,
  importCastleHandle,
  warmJetfuelPreflight,
  type JetfuelDecodedStep,
} from "../src/runtime/castle.ts";
import { refreshNetworkSnapshot } from "../src/runtime/adaptive/index.ts";
import { resolveClientIdentity } from "../src/runtime/identities.ts";
import {
  createSharedVirtualTransport,
  syncClockAligned,
  VirtualRuntime,
  type VirtualRuntimeOptions,
} from "../src/runtime/session.ts";

type VariantName = "baseline" | "legacy-landing" | "no-block" | "no-cache" | "fresh-bridge";

interface ClockProbe {
  readonly v8DateNow: number;
  readonly hostDateNow: number;
  readonly driftMs: number;
  readonly perfNow: number;
}

interface DomProbe {
  readonly readyState: string;
  readonly href: string;
  readonly scripts: number;
  readonly stylesheets: number;
  readonly bodyHtmlLen: number;
}

interface JetfuelProbeStep {
  readonly url: string;
  readonly method: "GET" | "POST";
  readonly elapsedMs: number;
  readonly status: number;
  readonly bodyBytes: number;
  readonly requestHeaders: Record<string, string>;
  readonly responseHeaders: Record<string, string>;
  readonly decoded: JetfuelDecodedStep;
  readonly castleToken?: {
    readonly length: number;
    readonly prefix: string;
    readonly payloadLen: number;
    readonly decodedBytes: number;
    readonly headerHex: string;
    readonly validBase64Url: boolean;
  };
  readonly formSummary?: Record<string, string>;
}

interface DiagnosticRun {
  readonly slot: string;
  readonly username: string;
  readonly usernameMeta: {
    readonly length: number;
    readonly hasWhitespace: boolean;
    readonly nonAscii: boolean;
  };
  readonly variant: VariantName;
  readonly totalMs: number;
  readonly ok: boolean;
  readonly error: string | null;
  readonly discovery: {
    readonly entryUrl: string | null;
    readonly cachedHit: boolean;
    readonly castleSdkUrl: string;
    readonly castlePublicKey: string;
    readonly jfVersion: string;
    readonly guestActivatePath: string;
    readonly usedGuestIdWarmup: boolean;
  };
  readonly cookiesBeforeLanding: readonly string[];
  readonly cookiesAfterBegin: readonly string[];
  readonly domAfterHydrate: DomProbe;
  readonly clocks: Record<string, ClockProbe>;
  readonly networkSummary: {
    readonly total: number;
    readonly blocked: number;
    readonly blockedSamples: readonly string[];
    readonly non2xx: number;
    readonly non2xxSamples: readonly string[];
  };
  readonly steps: {
    readonly landing: JetfuelProbeStep;
    readonly passkey?: JetfuelProbeStep;
    readonly begin: JetfuelProbeStep;
  };
}

function parseSlots(): Set<string> | null {
  const idx = process.argv.indexOf("--slots");
  if (idx < 0) return null;
  const collected: string[] = [];
  for (let i = idx + 1; i < process.argv.length; i += 1) {
    const tok = process.argv[i];
    if (!tok || tok.startsWith("--")) break;
    for (const part of tok.split(",")) {
      const cleaned = part.trim().toUpperCase();
      if (cleaned) collected.push(cleaned);
    }
  }
  return collected.length > 0 ? new Set(collected) : null;
}

function getFlag(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  const val = idx >= 0 ? process.argv[idx + 1] : undefined;
  return val && !val.startsWith("--") ? val : undefined;
}

const hasFlag = (flag: string): boolean => process.argv.includes(flag);
const sleep = (ms: number): Promise<void> =>
  ms <= 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms));

function base64ToBytes(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0);
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

function inspectCastleToken(token: string): {
  readonly length: number;
  readonly prefix: string;
  readonly payloadLen: number;
  readonly decodedBytes: number;
  readonly headerHex: string;
  readonly validBase64Url: boolean;
} {
  const pipeIdx = token.indexOf("|");
  const prefix = pipeIdx >= 0 ? token.slice(0, pipeIdx) : "";
  const payload = pipeIdx >= 0 ? token.slice(pipeIdx + 1) : token;
  const validBase64Url = /^[A-Za-z0-9+/_-]+={0,2}$/.test(payload);
  let decodedBytes = 0;
  let headerHex = "";
  try {
    const norm = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
    const bytes = base64ToBytes(padded);
    decodedBytes = bytes.length;
    headerHex = Array.from(bytes.slice(0, 12))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(" ");
  } catch {
    headerHex = "<decode-error>";
  }
  return {
    length: token.length,
    prefix,
    payloadLen: payload.length,
    decodedBytes,
    headerHex,
    validBase64Url,
  };
}

async function probeClock(session: VirtualSession): Promise<ClockProbe> {
  const hostDateNow = Date.now();
  const res = await session.eval<{ readonly now: number; readonly perfNow: number }>(
    `() => ({ now: Date.now(), perfNow: Math.round(performance.now()) })`,
  );
  return {
    v8DateNow: res.now,
    hostDateNow,
    driftMs: res.now - hostDateNow,
    perfNow: res.perfNow,
  };
}

async function probeDom(session: VirtualSession): Promise<DomProbe> {
  return session.eval<DomProbe>(
    `() => ({
      readyState: document.readyState,
      href: location.href,
      scripts: document.scripts?.length ?? 0,
      stylesheets: document.styleSheets?.length ?? 0,
      bodyHtmlLen: document.body?.innerHTML?.length ?? 0,
    })`,
  );
}

function summarizeCookies(cookies: readonly CookieRecord[]): string[] {
  return cookies.map((c) => `${c.name}(len=${c.value.length},dom=${c.domain})`).sort();
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    if (lk === "authorization") {
      out[k] = `Bearer <len=${v.length}>`;
    } else if (
      lk === "x-csrf-token" ||
      lk === "x-guest-token" ||
      lk === "x-client-transaction-id" ||
      lk === "cookie" ||
      lk === "proxy-authorization"
    ) {
      out[k] = `<redacted len=${v.length}>`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

const INTERESTING_RESP_HEADERS = new Set([
  "content-type",
  "x-response-time",
  "x-rate-limit-limit",
  "x-rate-limit-remaining",
  "x-rate-limit-reset",
  "x-transaction-id",
  "x-connection-hash",
  "cf-ray",
  "server",
  "set-cookie",
  "strict-transport-security",
  "x-frame-options",
]);

async function fetchJetfuelWithTrace(
  session: VirtualSession,
  url: string,
  method: "GET" | "POST",
  headers: Record<string, string>,
  formBody?: Record<string, string>,
): Promise<JetfuelProbeStep> {
  const started = performance.now();
  const body = formBody ? new URLSearchParams(formBody).toString() : undefined;
  const raw = await session.eval<{
    readonly status: number;
    readonly bodyBase64: string;
    readonly respHeaders: Record<string, string>;
  }>(
    `async (targetUrl, reqMethod, reqHeaders, reqBody) => {
      const init = {
        method: reqMethod,
        credentials: "include",
        headers: reqHeaders,
      };
      if (reqBody !== undefined) {
        init.body = reqBody;
      }
      const resp = await fetch(targetUrl, init);
      const buf = new Uint8Array(await resp.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) {
        bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      }
      const respHeaders = {};
      if (resp.headers && typeof resp.headers.forEach === "function") {
        resp.headers.forEach((v, k) => {
          respHeaders[String(k).toLowerCase()] = String(v);
        });
      }
      return { status: resp.status, bodyBase64: btoa(bin), respHeaders };
    }`,
    [url, method, headers, body],
    { maxWaitMs: 30_000, advanceClock: false },
  );

  const bytes = base64ToBytes(raw.bodyBase64);
  const decoded = decodeJetfuelResponse(bytes);
  const filteredRespHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.respHeaders)) {
    if (INTERESTING_RESP_HEADERS.has(k) || k.startsWith("x-rate") || k.startsWith("x-jf")) {
      filteredRespHeaders[k] = k === "set-cookie" ? `<set-cookie len=${v.length}>` : v;
    }
  }

  const formSummary: Record<string, string> | undefined = formBody
    ? Object.fromEntries(
        Object.entries(formBody).map(([k, v]) => [
          k,
          k === "$castle_token"
            ? `<token len=${v.length}>`
            : k === "passkey_session_token"
              ? `<uuid len=${v.length}>`
              : v,
        ]),
      )
    : undefined;

  return {
    url,
    method,
    elapsedMs: Math.round(performance.now() - started),
    status: raw.status,
    bodyBytes: bytes.length,
    requestHeaders: redactHeaders(headers),
    responseHeaders: filteredRespHeaders,
    decoded,
    ...(formBody?.$castle_token ? { castleToken: inspectCastleToken(formBody.$castle_token) } : {}),
    ...(formSummary ? { formSummary } : {}),
  };
}

async function runDiagnostic(
  acc: ArenaAccountConfig,
  variant: VariantName,
  sharedBridge: ReturnType<typeof createSharedVirtualTransport>,
  log: TwitterLogger = noopLogger,
): Promise<DiagnosticRun> {
  const started = performance.now();
  const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? "en-US";
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";

  const runtimeOpts: VirtualRuntimeOptions = {
    browser: resolveClientIdentity("web").defaultBrowser,
    locale,
    timezone,
    timeoutMs: 30_000,
    ...(variant !== "no-cache"
      ? { cacheDir: ".cache", cacheResponses: true }
      : { cacheResponses: false }),
    ...(variant === "no-block" ? { blockHeavyAssets: false } : { blockHeavyAssets: true }),
    ...(variant !== "fresh-bridge" ? { virtualTransport: sharedBridge } : {}),
    logger: log.child({ module: "session" }),
  };

  const runtime = new VirtualRuntime(runtimeOpts);
  const clocks: Record<string, ClockProbe> = {};

  try {
    log.info({ locale, timezone, variant }, "diagnostic slot start");
    const { session, tx } = await runtime.ensureBooted(undefined, { fullPage: true });
    clocks.postBoot = await probeClock(session);
    log.debug({ phase: "postBoot", clock: clocks.postBoot }, "boot finished");
    await runtime.ensureHydrated();
    clocks.postHydrate = await probeClock(session);
    const domAfterHydrate = await probeDom(session);
    log.debug(
      { phase: "postHydrate", clock: clocks.postHydrate, dom: domAfterHydrate },
      "hydration finished",
    );

    const initialCookies = (await session.debug.cookies()) as readonly CookieRecord[];
    const needsGuestIdWarmup = !initialCookies.some((c) => c.name === "guest_id");
    let guestToken = initialCookies.find((c) => c.name === "gt")?.value ?? "";

    const cachedDiscovery = runtime.discoveryCache;
    const usedCachedCastle = Boolean(
      cachedDiscovery?.castleSdkUrl &&
      cachedDiscovery?.castlePublicKey &&
      cachedDiscovery?.bearerToken,
    );

    let discovery = await discoverCastleAndAuth(
      session,
      usedCachedCastle
        ? { cachedDiscovery }
        : {
            ...(runtime.networkSnapshot ? { snapshot: runtime.networkSnapshot } : {}),
            cacheDir: runtime.cacheDirPath,
            entryUrl: runtime.discoveredEntryUrl,
          },
    );

    if (needsGuestIdWarmup) {
      if (typeof session.fetch === "function") {
        await session
          .fetch("https://x.com/?mx=2", {
            method: "GET",
            destination: "document",
            credentials: "include",
            timeoutMs: 15_000,
          })
          .catch(() => null);
      } else {
        await session.eval(
          `async () => {
            await fetch("https://x.com/?mx=2", { method: "GET", credentials: "include" }).catch(() => null);
          }`,
          [],
          { maxWaitMs: 15_000, advanceClock: false },
        );
      }
    }

    let sdk: JsHandle;
    if (usedCachedCastle) {
      try {
        sdk = await importCastleHandle(session, discovery.sdkUrl);
      } catch {
        const refreshed = await refreshNetworkSnapshot(session, runtime.networkSnapshot);
        discovery = await discoverCastleAndAuth(session, {
          snapshot: refreshed,
          cacheDir: runtime.cacheDirPath,
          entryUrl: runtime.discoveredEntryUrl,
        });
        sdk = await importCastleHandle(session, discovery.sdkUrl, discovery.sdkBody);
      }
    } else {
      sdk = await importCastleHandle(session, discovery.sdkUrl, discovery.sdkBody);
    }
    await using _sdkGuard: JsHandle = sdk;
    if (variant === "legacy-landing") {
      await session.eval(
        `(() => {
          try {
            if (location.pathname === "/" || location.pathname === "") {
              history.replaceState(null, "", "/i/flow/login");
            }
          } catch {}
        })()`,
      );
    }
    await sdk.call("configure", [{ pk: discovery.publicKey }]);

    // Sync virtual clock after SDK import/configure, then emit initial pointer telemetry before landing/passkey.
    const jitter = (base: number, spread: number): number =>
      Math.max(20, Math.round(base + (Math.random() * 2 - 1) * spread));
    await session.clock.sync?.();
    await session.input.moveMouse({ to: [jitter(420, 24), jitter(310, 18)], organic: true });
    await session.clock.advance(jitter(200, 35));
    await session.input.moveMouse({ to: [jitter(540, 24), jitter(410, 18)], organic: true });
    await session.clock.advance(jitter(150, 30));
    await syncClockAligned(session);
    clocks.postTelemetry = await probeClock(session);
    log.debug(
      { phase: "postTelemetry", clock: clocks.postTelemetry, usedCachedCastle, needsGuestIdWarmup },
      "telemetry finished",
    );

    if (!guestToken) {
      const existingCookies = (await session.debug.cookies()) as readonly CookieRecord[];
      guestToken = existingCookies.find((c) => c.name === "gt")?.value ?? "";
    }
    if (!guestToken) {
      guestToken = await activateGuestToken(
        session,
        discovery.guestActivatePath,
        discovery.bearerToken,
      );
    }

    const cookiesBeforeLanding = summarizeCookies(
      (await session.debug.cookies()) as readonly CookieRecord[],
    );

    const baseHeaders = async (
      url: string,
      method: "GET" | "POST",
    ): Promise<Record<string, string>> => {
      const txId = await tx.generateForUrl(url, method);
      return buildJetfuelHeaders({
        locale,
        timezone,
        bearerToken: discovery.bearerToken,
        jfVersion: discovery.jfVersion,
        guestToken,
        txId,
        method,
      });
    };

    const useLegacyLanding = variant === "legacy-landing";
    const landingUrl = useLegacyLanding
      ? "https://jf.x.com/onboarding/web?mode=login"
      : "https://jf.x.com/onboarding/web/landing";
    await warmJetfuelPreflight(session, landingUrl);
    const landing = await fetchJetfuelWithTrace(
      session,
      landingUrl,
      "GET",
      await baseHeaders(landingUrl, "GET"),
    );

    log.debug(
      {
        step: "landing",
        status: landing.status,
        elapsedMs: landing.elapsedMs,
        bodyBytes: landing.bodyBytes,
        kind: landing.decoded.challengeKind,
        cookiesBeforeLanding,
        cfRay: landing.responseHeaders["cf-ray"],
      },
      "jetfuel landing complete",
    );

    let passkeyStep: JetfuelProbeStep | undefined;
    let passkeySessionToken: string | undefined;
    const passkeyAction = !useLegacyLanding
      ? landing.decoded.actions.find((a) => a.includes("passkey_one_fa"))
      : undefined;
    if (passkeyAction) {
      await sleep(jitter(1100, 150));
      await syncClockAligned(session);
      clocks.prePasskey = await probeClock(session);
      const passkeyUrl = passkeyAction.startsWith("http")
        ? passkeyAction
        : `https://jf.x.com${passkeyAction.startsWith("/") ? "" : "/"}${passkeyAction}`;
      const passkeyHeaders = await baseHeaders(passkeyUrl, "POST");
      await awaitPaintBarrier(session);
      const passkeyCastleToken = await sdk.callAsync<string>("createRequestToken", [], {
        stepMs: 50,
      });
      passkeyStep = await fetchJetfuelWithTrace(
        session,
        passkeyUrl,
        "POST",
        {
          ...passkeyHeaders,
          "content-type": "application/x-www-form-urlencoded",
        },
        {
          form_id: "landing",
          $castle_token: passkeyCastleToken,
        },
      );
      passkeySessionToken = passkeyStep.decoded.uuids[0];
      log.debug(
        {
          step: "passkey_one_fa",
          status: passkeyStep.status,
          elapsedMs: passkeyStep.elapsedMs,
          bodyBytes: passkeyStep.bodyBytes,
          hasToken: Boolean(passkeySessionToken),
          castleLen: passkeyStep.castleToken?.length ?? 0,
        },
        "jetfuel passkey_one_fa complete",
      );
    }

    await session.eval(
      `(() => {
        let inp = document.querySelector('input[name="username_or_email"]');
        if (!inp) {
          inp = document.createElement("input");
          inp.type = "text";
          inp.name = "username_or_email";
          document.body?.appendChild(inp);
        }
        inp.focus?.();
      })()`,
    );
    if (typeof session.input.type === "function") {
      await session.input.type('input[name="username_or_email"]', acc.username, { organic: true });
    } else {
      await session.eval(
        `(() => {
          const inp = document.querySelector('input[name="username_or_email"]');
          if (!inp) return;
          inp.dispatchEvent(new Event("focus", { bubbles: false }));
          inp.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
          inp.dispatchEvent(new KeyboardEvent("keyup", { key: "a", bubbles: true }));
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        })()`,
      );
    }
    await session.clock.advance(jitter(250, 40));
    await session.input.moveMouse({ to: [jitter(560, 24), jitter(470, 18)], organic: true });
    await session.clock.advance(jitter(100, 25));
    await sleep(jitter(1100, 150));
    await syncClockAligned(session);
    clocks.preBegin = await probeClock(session);

    const beginUrl = "https://jf.x.com/onboarding/web/actions/begin_login";
    const beginHeaders = await baseHeaders(beginUrl, "POST");
    await awaitPaintBarrier(session);
    const beginCastleToken = await sdk.callAsync<string>("createRequestToken", [], { stepMs: 50 });
    const begin = await fetchJetfuelWithTrace(
      session,
      beginUrl,
      "POST",
      {
        ...beginHeaders,
        "content-type": "application/x-www-form-urlencoded",
      },
      {
        username_or_email: acc.username,
        ...(passkeySessionToken ? { passkey_session_token: passkeySessionToken } : {}),
        $castle_token: beginCastleToken,
      },
    );

    log.debug(
      {
        step: "begin_login",
        status: begin.status,
        elapsedMs: begin.elapsedMs,
        bodyBytes: begin.bodyBytes,
        kind: begin.decoded.challengeKind,
        error: begin.decoded.error,
        castleLen: begin.castleToken?.length ?? 0,
        preBeginClock: clocks.preBegin,
        cfRay: begin.responseHeaders["cf-ray"],
        rateLimitRemaining: begin.responseHeaders["x-rate-limit-remaining"],
      },
      "jetfuel begin_login complete",
    );
    const cookiesAfterBegin = summarizeCookies(
      (await session.debug.cookies()) as readonly CookieRecord[],
    );

    const network = session.network as {
      log(filter?: { includeBodies?: boolean }): Promise<NetworkLogEntry[]>;
    };
    const netLog = await network.log({ includeBodies: false }).catch(() => [] as NetworkLogEntry[]);
    const isBlocked = (e: NetworkLogEntry): boolean => e.decision.toLowerCase().includes("block");
    const blocked = netLog.filter(isBlocked);
    const non2xx = netLog.filter(
      (e) => !isBlocked(e) && (e.status === null || e.status === 0 || e.status >= 400),
    );

    const sessionToken = begin.decoded.uuids[0];
    return {
      slot: acc.slot,
      username: acc.username,
      usernameMeta: {
        length: acc.username.length,
        hasWhitespace: /\s/.test(acc.username),
        nonAscii: /[^\x20-\x7e]/.test(acc.username),
      },
      variant,
      totalMs: Math.round(performance.now() - started),
      ok: Boolean(sessionToken),
      error: sessionToken
        ? null
        : `${begin.decoded.error ?? "no session_token"} [status=${begin.status}]`,
      discovery: {
        entryUrl: runtime.discoveredEntryUrl,
        cachedHit: usedCachedCastle,
        castleSdkUrl: discovery.sdkUrl,
        castlePublicKey: discovery.publicKey,
        jfVersion: discovery.jfVersion,
        guestActivatePath: discovery.guestActivatePath,
        usedGuestIdWarmup: needsGuestIdWarmup,
      },
      cookiesBeforeLanding,
      cookiesAfterBegin,
      domAfterHydrate,
      clocks,
      networkSummary: {
        total: netLog.length,
        blocked: blocked.length,
        blockedSamples: blocked.slice(0, 8).map((e) => e.url),
        non2xx: non2xx.length,
        non2xxSamples: non2xx.slice(0, 8).map((e) => `${e.status} ${e.method} ${e.url}`),
      },
      steps: {
        landing,
        ...(passkeyStep ? { passkey: passkeyStep } : {}),
        begin,
      },
    };
  } finally {
    await runtime.close().catch(() => undefined);
  }
}

const outLine = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const sanitizeDecodedToken = (token: string): string =>
  token.replace(UUID_RE, "<uuid>").replace(EMAIL_RE, "<email>");

function sanitizeRunForExport(run: DiagnosticRun): DiagnosticRun {
  const scrubStep = (step: JetfuelProbeStep): JetfuelProbeStep => ({
    ...step,
    decoded: {
      ...step.decoded,
      uuids: step.decoded.uuids.map(() => "<uuid>"),
      tokens: step.decoded.tokens.map(sanitizeDecodedToken),
      ...(step.decoded.preludeSdkKey ? { preludeSdkKey: "<redacted>" } : {}),
    },
  });
  return {
    ...run,
    steps: {
      landing: scrubStep(run.steps.landing),
      ...(run.steps.passkey ? { passkey: scrubStep(run.steps.passkey) } : {}),
      begin: scrubStep(run.steps.begin),
    },
  };
}

function printRun(run: DiagnosticRun): void {
  const status = run.ok ? "PASS" : "FAIL";
  outLine(
    `\n=== [${status}] Slot ${run.slot} @${run.username} (variant=${run.variant}, ${run.totalMs}ms) ===`,
  );
  if (run.error) outLine(`  error: ${run.error}`);
  outLine(
    `  username: len=${run.usernameMeta.length} whitespace=${run.usernameMeta.hasWhitespace} nonAscii=${run.usernameMeta.nonAscii}`,
  );
  outLine(
    `  discovery: cached=${run.discovery.cachedHit} jfV=${run.discovery.jfVersion} pk=${run.discovery.castlePublicKey} warmup=${run.discovery.usedGuestIdWarmup}`,
  );
  outLine(
    `  dom: ready=${run.domAfterHydrate.readyState} scripts=${run.domAfterHydrate.scripts} css=${run.domAfterHydrate.stylesheets} bodyLen=${run.domAfterHydrate.bodyHtmlLen}`,
  );
  outLine(
    `  clocks (driftMs): boot=${run.clocks.postBoot?.driftMs} hydrate=${run.clocks.postHydrate?.driftMs} telemetry=${run.clocks.postTelemetry?.driftMs} prePasskey=${run.clocks.prePasskey?.driftMs} preBegin=${run.clocks.preBegin?.driftMs}`,
  );
  outLine(`  cookiesBeforeLanding: ${run.cookiesBeforeLanding.join(", ")}`);
  outLine(`  cookiesAfterBegin:    ${run.cookiesAfterBegin.join(", ")}`);
  outLine(
    `  network: total=${run.networkSummary.total} blocked=${run.networkSummary.blocked} non2xx=${run.networkSummary.non2xx}`,
  );
  if (run.networkSummary.non2xxSamples.length > 0) {
    outLine(`  non2xxSamples: ${run.networkSummary.non2xxSamples.join(" | ")}`);
  }

  for (const [label, step] of [
    ["landing", run.steps.landing],
    ...(run.steps.passkey ? ([["passkey_one_fa", run.steps.passkey]] as const) : []),
    ["begin_login", run.steps.begin],
  ] as const) {
    outLine(
      `  [${label}] status=${step.status} bytes=${step.bodyBytes} elapsed=${step.elapsedMs}ms kind=${step.decoded.challengeKind} uuids=${step.decoded.uuids.length} actions=${step.decoded.actions.join(",") || "(none)"}`,
    );
    if (step.castleToken) {
      outLine(
        `    castleToken: len=${step.castleToken.length} prefix=${step.castleToken.prefix || "(none)"} payloadLen=${step.castleToken.payloadLen} bytes=${step.castleToken.decodedBytes} b64url=${step.castleToken.validBase64Url} hdr=[${step.castleToken.headerHex}]`,
      );
    }
    if (step.formSummary) {
      outLine(`    form: ${JSON.stringify(step.formSummary)}`);
    }
    if (Object.keys(step.responseHeaders).length > 0) {
      outLine(`    respHeaders: ${JSON.stringify(step.responseHeaders)}`);
    }
    if (label === "begin_login") {
      outLine(`    reqHeaders:  ${JSON.stringify(step.requestHeaders)}`);
      outLine(
        `    decodedTokens (${step.decoded.tokens.length}): ${JSON.stringify(step.decoded.tokens.slice(0, 25).map(sanitizeDecodedToken))}`,
      );
    }
  }
}

function printComparison(runs: readonly DiagnosticRun[]): void {
  if (runs.length < 2) return;
  outLine("\n=== SIDE-BY-SIDE SUMMARY ===");
  for (const r of runs) {
    outLine(
      `  ${r.slot}/${r.variant.padEnd(12)} @${r.username.padEnd(13)} -> ${r.ok ? "PASS" : "FAIL"} | ` +
        `beginStatus=${r.steps.begin.status} bytes=${r.steps.begin.bodyBytes} ` +
        `passkeyUuid=${Boolean(r.steps.passkey?.decoded.uuids[0])} ` +
        `castleLen=${r.steps.begin.castleToken?.length ?? 0} ` +
        `drift=${r.clocks.preBegin?.driftMs}ms ` +
        `blocked=${r.networkSummary.blocked} non2xx=${r.networkSummary.non2xx} ` +
        `cookies=${r.cookiesBeforeLanding.length}` +
        (r.error ? ` | ${r.error}` : ""),
    );
  }
}

function printPassFailDiff(runs: readonly DiagnosticRun[]): void {
  const passed = runs.filter((r) => r.ok);
  const failed = runs.filter((r) => !r.ok);
  const firstRun = runs[0];
  if (passed.length === 0 || failed.length === 0 || !firstRun) return;

  const extract = (r: DiagnosticRun): Record<string, string> => ({
    cachedHit: String(r.discovery.cachedHit),
    usedGuestIdWarmup: String(r.discovery.usedGuestIdWarmup),
    domReadyState: r.domAfterHydrate.readyState,
    domScripts: String(r.domAfterHydrate.scripts),
    domStylesheets: String(r.domAfterHydrate.stylesheets),
    domBodyLen: String(r.domAfterHydrate.bodyHtmlLen),
    driftPreBeginMs: String(r.clocks.preBegin?.driftMs ?? "n/a"),
    cookiesBefore: String(r.cookiesBeforeLanding.length),
    cookiesAfter: String(r.cookiesAfterBegin.length),
    netTotal: String(r.networkSummary.total),
    netBlocked: String(r.networkSummary.blocked),
    netNon2xx: String(r.networkSummary.non2xx),
    passkeyUuid: String(Boolean(r.steps.passkey?.decoded.uuids[0])),
    castleLen: String(r.steps.begin.castleToken?.length ?? 0),
    castlePrefix: r.steps.begin.castleToken?.prefix ?? "",
    beginStatus: String(r.steps.begin.status),
    rateLimitRemaining: r.steps.begin.responseHeaders["x-rate-limit-remaining"] ?? "n/a",
  });

  const keys = Object.keys(extract(firstRun));
  const diffs: Array<{ key: string; passVals: string; failVals: string }> = [];
  for (const key of keys) {
    const passSet = new Set(passed.map((r) => extract(r)[key] ?? ""));
    const failSet = new Set(failed.map((r) => extract(r)[key] ?? ""));
    const allSame = passSet.size === 1 && failSet.size === 1 && [...passSet][0] === [...failSet][0];
    if (!allSame) {
      diffs.push({
        key,
        passVals: [...passSet].sort().join(", "),
        failVals: [...failSet].sort().join(", "),
      });
    }
  }

  outLine(
    `\n=== PASS (${passed.map((r) => r.slot).join(",")}) vs FAIL (${failed.map((r) => r.slot).join(",")}) DIFF ===`,
  );
  if (diffs.length === 0) {
    outLine("  No structural differences across tracked diagnostic fields.");
    return;
  }
  for (const d of diffs) {
    outLine(`  ${d.key.padEnd(20)} | pass=[${d.passVals}] | fail=[${d.failVals}]`);
  }
}

const envPath = getFlag("--env") ?? ".env";
const slotFilter = parseSlots();
const runVariants = hasFlag("--variants");
const rawPace = Number(getFlag("--pace") ?? "3000");
const paceMs = Number.isFinite(rawPace) && rawPace >= 0 ? rawPace : 3000;
const jsonOut = getFlag("--json");
const logLevel = parseLogLevel(getFlag("--log-level") ?? process.env.TWITTER_LOG_LEVEL, "silent");
const logFile = getFlag("--log-file") ?? process.env.TWITTER_LOG_FILE;
const logFormat =
  (getFlag("--log-format") ?? process.env.TWITTER_LOG_FORMAT) === "json" ? "json" : "pretty";
const diagLog = createLogger({
  level: logLevel,
  format: logFormat,
  ...(logFile ? { filePath: logFile } : {}),
  bindings: { module: "diagnose" },
});

const cfg = loadArenaEnvConfig(envPath);
const accounts = slotFilter ? cfg.accounts.filter((a) => slotFilter.has(a.slot)) : cfg.accounts;

if (accounts.length === 0) {
  process.stderr.write(`No matching Arena accounts found in ${envPath}.\n`);
  process.exit(1);
}

const variants: readonly VariantName[] = runVariants
  ? ["baseline", "legacy-landing", "no-block", "no-cache", "fresh-bridge"]
  : ["baseline"];

const sharedBridge = createSharedVirtualTransport();
const runs: DiagnosticRun[] = [];

try {
  let first = true;
  for (const acc of accounts) {
    for (const variant of variants) {
      if (!first && paceMs > 0) {
        await sleep(paceMs);
      }
      first = false;
      const slotLog = diagLog.child({ slot: acc.slot, username: acc.username, variant });
      const res = await runDiagnostic(acc, variant, sharedBridge, slotLog);
      runs.push(res);
      printRun(res);
    }
  }
} finally {
  sharedBridge.dispose();
}

printComparison(runs);
printPassFailDiff(runs);
for (const r of runs) {
  diagLog.info(
    {
      slot: r.slot,
      variant: r.variant,
      ok: r.ok,
      totalMs: r.totalMs,
      driftMs: r.clocks.preBegin?.driftMs,
      blocked: r.networkSummary.blocked,
      non2xx: r.networkSummary.non2xx,
      error: r.error,
    },
    "diagnostic run complete",
  );
}

if (jsonOut) {
  writeFileSync(jsonOut, `${JSON.stringify(runs.map(sanitizeRunForExport), null, 2)}\n`, "utf8");
  outLine(`\nWrote sanitized diagnostic trace to ${jsonOut}`);
}
