import type { CookieRecord, JsHandle, StorageState, VirtualSession } from "@drktgh/virtual";
import { TwitterAuthError } from "../errors.ts";
import {
  captureNetworkSnapshot,
  extractModuleSpecifiersFromAst,
  readAdaptiveBootState,
  refreshNetworkSnapshot,
  resolveWithStrategies,
  rewriteDefaultExportToGlobal,
  saveRuntimeDiscoveryCache,
  type AdaptiveDiagnosticHandler,
  type NetworkLogSnapshot,
  type RuntimeDiscoveryCacheEntry,
} from "./adaptive/index.ts";
import type { AuthChallenge, AuthChallengeHandler, AuthChallengeKind } from "../types.ts";
import { formatAcceptLanguage, normalizeClientLanguage, syncClockAligned } from "./session.ts";
import { bytesToBase64 } from "./transport.ts";
import { noopLogger, startTimer, type TwitterLogger } from "../logger.ts";
import type { TxIdGenerator } from "./tx-id.ts";

const DEBUG_TIMING = () => process.env.DEBUG_TIMING === "1";
function logTiming(label: string, startedMs: number, extra?: string): void {
  if (!DEBUG_TIMING()) return;
  const ms = Math.round(performance.now() - startedMs);
  process.stderr.write(`[timing] ${label}: ${ms}ms${extra ? ` (${extra})` : ""}\n`);
}

const DEFAULT_JF_VERSION = "JP-5";
const MAX_CHALLENGE_STEPS = 8;

const KNOWN_FORM_FIELDS = [
  "password",
  "username",
  "username_or_email",
  "email",
  "text",
  "acid",
  "challenge_response",
  "verification_code",
  "code",
  "totp",
  "otp",
  "phone_number",
  "passkey_session_token",
  "prelude_dispatch_id",
  "from_prelude_gate",
  "arkose_token",
  "session_token",
] as const;

export interface CastleDiscovery {
  readonly sdkUrl: string;
  readonly sdkBody?: string;
  readonly publicKey: string;
  readonly bearerToken: string;
  readonly guestActivatePath: string;
  readonly jfVersion: string;
}

export interface JetfuelDecodedStep {
  readonly actions: readonly string[];
  readonly uuids: readonly string[];
  readonly formFields: readonly string[];
  readonly tokens: readonly string[];
  readonly challengeKind: "password" | AuthChallengeKind | "error" | "done";
  readonly promptText: string | null;
  readonly error: string | null;
  readonly preludeSdkKey?: string | null;
}

export interface CastleLoginResult {
  readonly ok: boolean;
  readonly authToken: string | null;
  readonly ct0: string | null;
  readonly guestToken: string;
  readonly storageState: StorageState;
  readonly challenge?: AuthChallenge | null;
  readonly failedStep?: string;
  readonly failedStatus?: number;
  readonly error: string | null;
}

interface RawJetfuelFetchResult {
  readonly status: number;
  readonly bodyBase64: string;
}

function base64ToBytes(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0);
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

function extractReadableStrings(bytes: Uint8Array): string[] {
  const strings: string[] = [];
  let cur: number[] = [];
  const flush = (): void => {
    if (cur.length >= 3) {
      const value = String.fromCharCode(...cur).trim();
      if (value) strings.push(value);
    }
    cur = [];
  };

  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === undefined) break;
    const isUtf8Curly =
      b === 0xe2 && bytes[i + 1] === 0x80 && (bytes[i + 2] === 0x98 || bytes[i + 2] === 0x99);
    if (isUtf8Curly) {
      cur.push(0x27);
      i += 2;
    } else if (b >= 0x20 && b <= 0x7e) {
      cur.push(b);
    } else if (cur.length > 0) {
      flush();
    }
  }
  if (cur.length > 0) flush();
  return strings;
}

function extractBinaryLengthPrefixedError(bytes: Uint8Array): string | null {
  // Jetfuel SDUI binary wire format encodes field errors as:
  //   0x06 "errors" <1-byte length> <utf8 message>
  const marker = [0x06, 0x65, 0x72, 0x72, 0x6f, 0x72, 0x73]; // \x06errors
  outer: for (let i = 0; i <= bytes.length - marker.length - 2; i += 1) {
    for (let j = 0; j < marker.length; j += 1) {
      if (bytes[i + j] !== marker[j]) continue outer;
    }
    const lenIdx = i + marker.length;
    const msgLen = bytes[lenIdx];
    if (msgLen === undefined || msgLen < 4 || msgLen >= 0x80) continue;
    const start = lenIdx + 1;
    const end = start + msgLen;
    if (end > bytes.length) continue;
    const decoded = new TextDecoder("utf-8", { fatal: false })
      .decode(bytes.subarray(start, end))
      .trim();
    if (decoded.length >= 4 && /[A-Za-z]/.test(decoded)) {
      return decoded;
    }
  }
  return null;
}

function extractJetfuelError(tokens: readonly string[], bytes?: Uint8Array): string | null {
  if (bytes && bytes.length > 0) {
    const binErr = extractBinaryLengthPrefixedError(bytes);
    if (binErr) return binErr;
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (!t) continue;
    if (t.includes("error?") || t.includes("errors?")) {
      const qIdx = t.indexOf("?");
      const msg = qIdx >= 0 ? t.slice(qIdx + 1).trim() : t;
      if (msg) return msg;
    }
    const prefixed = /^errors[\x20-\x7e]([A-Za-z].{3,})$/.exec(t);
    if (prefixed?.[1]) {
      return prefixed[1].trim();
    }
    if (t === "errors") {
      const next = tokens[i + 1];
      if (next && next.length >= 4 && /[A-Za-z]/.test(next) && next !== "error") {
        return next.trim();
      }
    }
    const lower = t.toLowerCase();
    if (
      lower.includes("temporarily limited") ||
      lower.includes("wrong password") ||
      lower.includes("password you entered is incorrect") ||
      lower.includes("couldn't find an active") ||
      (lower.includes("incorrect") && t.includes(" ") && !t.startsWith("/"))
    ) {
      return t;
    }
  }
  return null;
}

/**
 * Decode a raw Jetfuel binary SDUI response into structured actions, UUID session tokens,
 * form field names, challenge classification, prompt text, and error messages.
 */
export function decodeJetfuelResponse(bytes: Uint8Array): JetfuelDecodedStep {
  const strings = extractReadableStrings(bytes);
  const actions: string[] = [];
  const uuids: string[] = [];
  const formFields: string[] = [];
  const tokens: string[] = [];
  const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

  let preludeSdkKey: string | null = null;
  const preludeKeyRe = /sdk_[A-Za-z0-9_-]{16,}/;

  for (const s of strings) {
    const onboardingIdx = s.indexOf("/onboarding/");
    if (onboardingIdx >= 0) {
      const cleanAction = s.slice(onboardingIdx);
      if (!actions.includes(cleanAction)) {
        actions.push(cleanAction);
      }
    }
    if (!preludeSdkKey) {
      const keyMatch = preludeKeyRe.exec(s);
      if (keyMatch?.[0]) {
        preludeSdkKey = keyMatch[0];
      }
    }
    const matches = s.match(uuidRe);
    if (matches) {
      for (const u of matches) {
        if (!uuids.includes(u)) uuids.push(u);
      }
    }
    const lower = s.toLowerCase();
    for (const field of KNOWN_FORM_FIELDS) {
      if (lower === field || lower.includes(`name="${field}"`) || lower.includes(`name=${field}`)) {
        if (!formFields.includes(field)) formFields.push(field);
      }
    }
    if (tokens.length < 100) {
      tokens.push(s);
    }
  }

  const error = extractJetfuelError(tokens, bytes);
  const joinedLower = `${actions.join(" ")} ${tokens.join(" ")}`.toLowerCase();
  const hasExplicitSuccess =
    tokens.includes("login_success") ||
    (tokens.includes("complete") && actions.length === 0 && !tokens.includes("error"));

  let challengeKind: JetfuelDecodedStep["challengeKind"] = "unknown";
  if (error || (tokens.includes("error") && actions.length === 0 && uuids.length === 0)) {
    challengeKind = "error";
  } else if (hasExplicitSuccess) {
    challengeKind = "done";
  } else if (
    joinedLower.includes("login_enter_password") ||
    (formFields.includes("password") && !joinedLower.includes("totp"))
  ) {
    challengeKind = "password";
  } else if (
    joinedLower.includes("arkose") ||
    joinedLower.includes("funcaptcha") ||
    joinedLower.includes("captcha")
  ) {
    challengeKind = "arkose";
  } else if (
    joinedLower.includes("totp") ||
    joinedLower.includes("authenticator") ||
    joinedLower.includes("two_factor") ||
    joinedLower.includes("2fa") ||
    joinedLower.includes("login_two_factor")
  ) {
    challengeKind = "totp";
  } else if (
    joinedLower.includes("email_otp") ||
    (joinedLower.includes("email") &&
      (joinedLower.includes("verification") ||
        joinedLower.includes("verify_code") ||
        joinedLower.includes("verifycode") ||
        joinedLower.includes("finish_login_acid") ||
        joinedLower.includes("security code")))
  ) {
    challengeKind = "email_otp";
  } else if (
    joinedLower.includes("sms") ||
    (joinedLower.includes("phone") &&
      (joinedLower.includes("code") ||
        joinedLower.includes("verify_code") ||
        joinedLower.includes("verifycode") ||
        joinedLower.includes("finish_login_acid")))
  ) {
    challengeKind = "sms_otp";
  } else if (
    joinedLower.includes("prelude_gate") ||
    joinedLower.includes("prelude_dispatch_id") ||
    joinedLower.includes("begin_login_acid")
  ) {
    challengeKind = "prelude";
  } else if (joinedLower.includes("passkey") || joinedLower.includes("webauthn")) {
    challengeKind = "passkey";
  } else if (joinedLower.includes("alternate_identifier")) {
    challengeKind = "identifier";
  } else if (actions.length === 0 && uuids.length === 0 && !error) {
    challengeKind = "done";
  }

  const rawPrompt =
    tokens.find(
      (t) =>
        t.length >= 12 &&
        t.length <= 220 &&
        !t.startsWith("/") &&
        !t.includes("/onboarding/") &&
        !t.includes("://") &&
        !/^[0-9a-f-]{32,}$/i.test(t) &&
        t !== "Something went wrong" &&
        /\s/.test(t),
    ) ?? null;
  const promptText =
    rawPrompt &&
    rawPrompt.length > 1 &&
    !/[A-Za-z0-9]/.test(rawPrompt[0] ?? "") &&
    rawPrompt.charCodeAt(0) === rawPrompt.length - 1
      ? rawPrompt.slice(1)
      : rawPrompt;

  return {
    actions,
    uuids,
    formFields,
    tokens,
    challengeKind,
    promptText,
    error,
    ...(preludeSdkKey ? { preludeSdkKey } : {}),
  };
}

/**
 * Dynamically discover X's Castle SDK script (`createRequestToken`), public key (`pk_*`),
 * Bearer token, guest activation path, and Jetfuel protocol version (`x-jf-v`).
 */
const CASTLE_SDK_DISCOVERY_PATTERN = /createRequestToken\s*[:=]/;
const CASTLE_SDK_EVIDENCE_PATTERN = /new TextEncoder\(\)\.encode\(/;
const CASTLE_LAZY_IMPORT_PATTERN =
  /responsive_web_castle_public_key[\s\S]{0,240}?\bimport\(\s*[`'"]([^`'"]+\.js)[`'"]\s*\)/;

async function fetchCastleChunk(session: VirtualSession, sdkUrl: string): Promise<string | null> {
  try {
    const fetched = await session.eval<{ readonly status: number; readonly body: string }>(
      `async (url) => {
        const resp = await fetch(url, { credentials: "omit" });
        return { status: resp.status, body: await resp.text() };
      }`,
      [sdkUrl],
      { maxWaitMs: 30_000, advanceClock: false },
    );
    if (fetched.status >= 200 && fetched.status < 300 && fetched.body) {
      return fetched.body;
    }
  } catch {
    // Cross-origin fetch policy may reject; fall back to host fetch below.
  }
  const resp = await fetch(sdkUrl);
  if (!resp.ok) {
    throw new TwitterAuthError(`Failed to fetch lazy Castle SDK ${sdkUrl}: HTTP ${resp.status}`);
  }
  return resp.text();
}

function isVerifiedCastleBody(body: string | null | undefined): body is string {
  return Boolean(
    body && CASTLE_SDK_DISCOVERY_PATTERN.test(body) && CASTLE_SDK_EVIDENCE_PATTERN.test(body),
  );
}

/**
 * Resolve X's Castle SDK chunk using an adaptable tiered strategy chain:
 * 1) runtime-observed stack URLs from `jf.x.com` / `$castle_token`,
 * 2) already-loaded script containing `createRequestToken` + `TextEncoder`,
 * 3) AST-extracted dynamic `import()` inside chunks referencing `responsive_web_castle_public_key`,
 * 4) regex lazy-import fallback.
 */
export async function resolveCastleSdk(
  session: VirtualSession,
  options?: {
    readonly onDiagnostic?: AdaptiveDiagnosticHandler;
    readonly snapshot?: NetworkLogSnapshot;
  },
): Promise<{ readonly url: string; readonly body: string } | null> {
  const snapshot = options?.snapshot ?? (await captureNetworkSnapshot(session));
  try {
    const resolution = await resolveWithStrategies<{ readonly url: string; readonly body: string }>(
      "castleSdk",
      [
        {
          name: "adaptive-stack",
          async tryResolve() {
            const state = await readAdaptiveBootState(session);
            if (!state || state.castleScriptUrls.length === 0) return null;
            for (const url of state.castleScriptUrls) {
              const cached = snapshot.byUrl.get(url);
              if (isVerifiedCastleBody(cached)) return { url, body: cached };
              const fetched = await fetchCastleChunk(session, url).catch(() => null);
              if (isVerifiedCastleBody(fetched)) return { url, body: fetched };
            }
            return null;
          },
        },
        {
          name: "direct-script",
          async tryResolve() {
            const direct = await snapshot.findScript(CASTLE_SDK_DISCOVERY_PATTERN);
            const directBody = direct?.responseBody;
            if (direct && isVerifiedCastleBody(directBody)) {
              return { url: direct.url, body: directBody };
            }
            return null;
          },
        },
        {
          name: "ast-lazy-import",
          async tryResolve() {
            const candidateUrls = new Set<string>();
            for (const entry of snapshot.entries) {
              const entryBody = entry.responseBody;
              if (!entryBody || !entryBody.includes("responsive_web_castle_public_key")) continue;
              const { dynamicImports } = extractModuleSpecifiersFromAst(entryBody);
              for (const spec of dynamicImports) {
                if (!/\.js(?:[?#]|$)/i.test(spec)) continue;
                const idx = entryBody.indexOf(spec);
                const nearby =
                  idx >= 0
                    ? entryBody.slice(Math.max(0, idx - 600), idx + spec.length + 600)
                    : entryBody;
                if (nearby.includes("responsive_web_castle_public_key") || /castle/i.test(nearby)) {
                  candidateUrls.add(new URL(spec, entry.url).href);
                }
              }
            }
            for (const sdkUrl of candidateUrls) {
              const fetchedBody = await fetchCastleChunk(session, sdkUrl);
              if (isVerifiedCastleBody(fetchedBody)) {
                return { url: sdkUrl, body: fetchedBody };
              }
            }
            return null;
          },
        },
        {
          name: "regex-lazy-import",
          async tryResolve() {
            for (const entry of snapshot.entries) {
              const entryBody = entry.responseBody;
              if (!entryBody) continue;
              const match = CASTLE_LAZY_IMPORT_PATTERN.exec(entryBody);
              if (match?.[1]) {
                const sdkUrl = new URL(match[1], entry.url).href;
                const fetchedBody = await fetchCastleChunk(session, sdkUrl);
                if (isVerifiedCastleBody(fetchedBody)) {
                  return { url: sdkUrl, body: fetchedBody };
                }
              }
            }
            return null;
          },
        },
      ],
      {
        errorCode: "CASTLE_SDK_NOT_FOUND",
        ...(options?.onDiagnostic ? { onDiagnostic: options.onDiagnostic } : {}),
      },
    );
    return resolution.value;
  } catch {
    return null;
  }
}

export async function importCastleHandle(
  session: VirtualSession,
  sdkUrl: string,
  sdkBody?: string,
): Promise<JsHandle> {
  try {
    return await session.importModule(sdkUrl, { stepMs: 50 });
  } catch (err) {
    if (!sdkBody) throw err;
    const patched = rewriteDefaultExportToGlobal(sdkBody, "__castleSdk");
    if (!patched) throw err;
    await session.loadScript(patched, sdkUrl, true);
    return session.handle("window.__castleSdk");
  }
}

export async function discoverCastleAndAuth(
  session: VirtualSession,
  options?: {
    readonly onDiagnostic?: AdaptiveDiagnosticHandler;
    readonly snapshot?: NetworkLogSnapshot;
    readonly cachedDiscovery?: RuntimeDiscoveryCacheEntry | null;
    readonly cacheDir?: string | null;
    readonly entryUrl?: string | null;
  },
): Promise<CastleDiscovery> {
  const cached = options?.cachedDiscovery;
  if (cached?.castleSdkUrl && cached?.castlePublicKey && cached?.bearerToken) {
    return {
      sdkUrl: cached.castleSdkUrl,
      publicKey: cached.castlePublicKey,
      bearerToken: cached.bearerToken,
      guestActivatePath: cached.guestActivatePath ?? "/1.1/guest/activate.json",
      jfVersion: cached.jfVersion ?? DEFAULT_JF_VERSION,
    };
  }

  const snapshot = options?.snapshot ?? (await captureNetworkSnapshot(session));
  const [sdkScript, pkHits, bearerHits, guestHits, jfHits, overridePk, domPk, adaptive] =
    await Promise.all([
      resolveCastleSdk(session, { ...options, snapshot }),
      snapshot.grep(/responsive_web_castle_public_key\s*:\s*[`'"](pk_[A-Za-z0-9]+)[`'"]/i),
      snapshot.grep(/Authorization[`'",\s:=]+(Bearer\s+[A-Za-z0-9%_=-]{40,})/i),
      snapshot.grep(/[`'"](\/1\.1\/guest\/activate\.json)[`'"]/),
      snapshot.grep(/x-jf-v[`'"\s:=]+[`'"](JP-\d+)[`'"]/i),
      session.eval<string | null>(
        "window.__INITIAL_DATA__?.featureSwitchPayload?.features?.responsive_web_castle_public_key ?? null",
      ),
      session
        .eval<string | null>(
          `(() => {
            for (const s of document.querySelectorAll("script")) {
              const t = s.textContent || "";
              const m = /responsive_web_castle_public_key["']?\\s*[:=]\\s*["'](pk_[A-Za-z0-9]+)["']/i.exec(t);
              if (m && m[1]) return m[1];
            }
            return null;
          })()`,
        )
        .catch(() => null),
      readAdaptiveBootState(session),
    ]);

  const bearerToken = adaptive?.bearerToken ?? bearerHits[0]?.captures[0] ?? null;
  const publicKey = overridePk ?? domPk ?? pkHits[0]?.captures[0] ?? null;
  const guestActivatePath = guestHits[0]?.captures[0] ?? "/1.1/guest/activate.json";
  const jfVersion = jfHits[0]?.captures[0] ?? DEFAULT_JF_VERSION;

  if (!sdkScript || !publicKey || !bearerToken) {
    throw new TwitterAuthError(
      `Dynamic auth discovery incomplete (sdk=${Boolean(sdkScript)}, pk=${Boolean(publicKey)}, bearer=${Boolean(bearerToken)})`,
    );
  }

  const discovered: CastleDiscovery = {
    sdkUrl: sdkScript.url,
    sdkBody: sdkScript.body,
    publicKey,
    bearerToken,
    guestActivatePath,
    jfVersion,
  };

  if (options?.cacheDir && options?.entryUrl) {
    saveRuntimeDiscoveryCache(options.cacheDir, {
      entryUrl: options.entryUrl,
      bearerToken: discovered.bearerToken,
      guestActivatePath: discovered.guestActivatePath,
      castleSdkUrl: discovered.sdkUrl,
      castlePublicKey: discovered.publicKey,
      jfVersion: discovered.jfVersion,
    });
  }

  return discovered;
}

async function fetchJetfuel(
  session: VirtualSession,
  url: string,
  method: "GET" | "POST",
  headers: Readonly<Record<string, string>>,
  formBody?: Readonly<Record<string, string>>,
): Promise<JetfuelDecodedStep & { readonly status: number }> {
  const encodedBody = formBody ? new URLSearchParams(formBody).toString() : null;
  const raw = await session.eval<RawJetfuelFetchResult>(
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
    { maxWaitMs: 30_000, advanceClock: false },
  );
  const decoded = decodeJetfuelResponse(base64ToBytes(raw.bodyBase64));
  return { status: raw.status, ...decoded };
}

const PRELUDE_DIRECT_EXPORT_PATTERN =
  /\bexport\s*\{[^}]*\bas\s+dispatchSignals\b|\bexport\s+(?:async\s+)?function\s+dispatchSignals\b/;
const PRELUDE_LAZY_IMPORT_PATTERN =
  /(?:dispatchSignals[\s\S]{0,240}?\bimport\(\s*[`'"]([^`'"]+\.js)[`'"]\s*\)|\bimport\(\s*[`'"]([^`'"]+\.js)[`'"]\s*\)[\s\S]{0,180}?dispatchSignals)/;

function findPreludeUrlInSnapshot(snapshot: NetworkLogSnapshot): string | null {
  for (const entry of snapshot.entries) {
    const body = entry.responseBody;
    if (!body) continue;
    if (PRELUDE_DIRECT_EXPORT_PATTERN.test(body)) {
      return entry.url;
    }
  }
  for (const entry of snapshot.entries) {
    const body = entry.responseBody;
    if (!body || !body.includes("dispatchSignals")) continue;
    const m = PRELUDE_LAZY_IMPORT_PATTERN.exec(body);
    const spec = m?.[1] ?? m?.[2];
    if (spec) {
      try {
        return new URL(spec, entry.url).href;
      } catch {
        continue;
      }
    }
  }
  return null;
}

/**
 * Dynamically discover X's `@prelude.so/js-sdk` ES module chunk (`dispatchSignals`)
 * from loaded network scripts without hardcoding chunk hashes.
 */
export async function resolvePreludeSdkUrl(
  session: VirtualSession,
  initialSnapshot?: NetworkLogSnapshot | null,
): Promise<string | null> {
  if (initialSnapshot) {
    const direct = findPreludeUrlInSnapshot(initialSnapshot);
    if (direct) return direct;
  }
  const refreshed = await refreshNetworkSnapshot(session, initialSnapshot);
  return findPreludeUrlInSnapshot(refreshed);
}

function toFullJetfuelUrl(action: string): string {
  if (action.startsWith("http")) return action;
  const onboardingIdx = action.indexOf("/onboarding/");
  const normalized = onboardingIdx >= 0 ? action.slice(onboardingIdx) : action;
  return `https://jf.x.com${normalized.startsWith("/") ? "" : "/"}${normalized}`;
}

function defaultChallengeField(kind: AuthChallengeKind, fields: readonly string[]): string {
  if (kind === "identifier" && fields.includes("text")) return "text";
  if (kind === "arkose")
    return fields.includes("arkose_token") ? "arkose_token" : "challenge_response";
  if (kind === "prelude")
    return fields.includes("prelude_dispatch_id") ? "prelude_dispatch_id" : "text";
  if (kind === "passkey")
    return fields.includes("passkey_session_token") ? "passkey_session_token" : "text";
  if (fields.includes("challenge_response")) return "challenge_response";
  if (fields.includes("verification_code")) return "verification_code";
  if (fields.includes("code")) return "code";
  if (fields.includes("text")) return "text";
  return "challenge_response";
}

export function buildJetfuelHeaders(input: {
  readonly locale: string;
  readonly timezone: string;
  readonly bearerToken: string;
  readonly jfVersion: string;
  readonly guestToken: string;
  readonly txId: string;
  readonly method: "GET" | "POST";
}): Record<string, string> {
  // Matches X's live Jetfuel header builder `f$()` in `df0688c3f-*.js`:
  // both `accept-language` and `x-twitter-client-language` equal the exact lowercase locale (no q-values).
  const jfLang = input.locale.trim().toLowerCase() || "en-us";
  return {
    accept: "*/*",
    "accept-language": jfLang,
    authorization: input.bearerToken,
    ...(input.method === "GET" ? { "cache-control": "no-cache", pragma: "no-cache" } : {}),
    origin: "https://x.com",
    referer: "https://x.com/",
    timezone: input.timezone,
    "x-client-transaction-id": input.txId,
    "x-guest-token": input.guestToken,
    "x-jf-client-theme": "light",
    "x-jf-v": input.jfVersion,
    "x-twitter-active-user": "yes",
    "x-twitter-client-language": jfLang,
  };
}

/**
 * Activate a fresh guest token matching Chrome's SSR inline `script[1]` (`#207` in HAR):
 * `POST https://api.x.com/1.1/guest/activate.json` with `credentials: "omit"`,
 * `Authorization: Bearer ...`, `origin`/`referer`, and `content-length: 0` (no cookies or `x-client-transaction-id`).
 */
export async function activateGuestToken(
  session: VirtualSession,
  guestActivatePath: string,
  bearerToken: string,
): Promise<string> {
  const guestUrl = `https://api.x.com${guestActivatePath}`;
  const guestRes = await session.eval<{
    readonly status: number;
    readonly guest_token?: string;
  }>(
    `async (url, auth) => {
      const resp = await fetch(url, {
        method: "POST",
        credentials: "omit",
        headers: {
          authorization: auth,
        },
      });
      const json = await resp.json().catch(() => ({}));
      return { status: resp.status, guest_token: json.guest_token };
    }`,
    [guestUrl, bearerToken],
    { maxWaitMs: 30_000, advanceClock: false },
  );
  if (!guestRes.guest_token) {
    throw new TwitterAuthError(`Guest token activation failed (status=${guestRes.status})`);
  }
  await session.eval(
    '(gt) => { document.cookie = "gt=" + encodeURIComponent(gt) + "; domain=.x.com; path=/; secure"; }',
    [guestRes.guest_token],
  );
  return guestRes.guest_token;
}

/**
 * Issue a CORS preflight `OPTIONS` request to `jf.x.com` before `GET /onboarding/web/landing`
 * matching real Chrome (`#36` in HAR) so Cloudflare issues `__cf_bm` on `jf.x.com`.
 */
export async function warmJetfuelPreflight(
  session: VirtualSession,
  landingUrl: string,
): Promise<void> {
  if (typeof session.fetch === "function") {
    await session
      .fetch(landingUrl, {
        method: "OPTIONS",
        credentials: "omit",
        headers: {
          accept: "*/*",
          "access-control-request-headers":
            "authorization,timezone,x-client-transaction-id,x-guest-token,x-jf-client-theme,x-jf-v,x-twitter-active-user,x-twitter-client-language",
          "access-control-request-method": "GET",
          origin: "https://x.com",
          referer: "https://x.com/",
        },
        timeoutMs: 15_000,
      })
      .catch(() => null);
  }
}

/**
 * Wait one animation frame + macrotask (`q3e()` parity in `startup-dynamic-*.js`)
 * before invoking Castle's `createRequestToken()`.
 */
export async function awaitPaintBarrier(session: VirtualSession): Promise<void> {
  await session
    .eval(
      `() => new Promise((resolve) => {
        const done = () => resolve(true);
        const timer = setTimeout(done, 80);
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => {
            clearTimeout(timer);
            setTimeout(done, 0);
          });
        }
      })`,
      [],
      { stepMs: 20, maxWaitMs: 250 },
    )
    .catch(() => null);
}

/**
 * Execute X's dynamic Castle + Jetfuel SDUI login state machine inside `@drktgh/virtual`.
 * Never logs credentials, cookies, or minted tokens.
 */
export async function loginWithCastleJetfuel(input: {
  readonly session: VirtualSession;
  readonly tx: TxIdGenerator;
  readonly username: string;
  readonly password: string;
  readonly email?: string;
  readonly onChallenge?: AuthChallengeHandler;
  readonly timezone: string;
  readonly locale: string;
  readonly snapshot?: NetworkLogSnapshot | null;
  readonly cachedDiscovery?: RuntimeDiscoveryCacheEntry | null;
  readonly cacheDir?: string | null;
  readonly entryUrl?: string | null;
  readonly logger?: TwitterLogger;
}): Promise<CastleLoginResult> {
  const log = input.logger ?? noopLogger;
  const loginElapsed = startTimer();
  const { session, tx } = input;
  const initialCookies = (await session.debug.cookies()) as readonly CookieRecord[];
  const needsGuestIdWarmup = !initialCookies.some((c) => c.name === "guest_id");
  let guestToken = initialCookies.find((c) => c.name === "gt")?.value ?? "";

  const usedCachedCastle = Boolean(
    input.cachedDiscovery?.castleSdkUrl &&
    input.cachedDiscovery?.castlePublicKey &&
    input.cachedDiscovery?.bearerToken,
  );

  // Unified cold & warm discovery sequence (never race `/?mx=2` with `guest/activate.json`
  // or inject `gt` before Castle snapshots the DOM).
  const tCastleDiscover = performance.now();
  const discoveryOptions = usedCachedCastle
    ? { cachedDiscovery: input.cachedDiscovery }
    : {
        ...(input.snapshot ? { snapshot: input.snapshot } : {}),
        cacheDir: input.cacheDir,
        entryUrl: input.entryUrl,
      };
  let discovery: CastleDiscovery = await discoverCastleAndAuth(session, discoveryOptions);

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

  logTiming(
    "castle.discover+warmup",
    tCastleDiscover,
    `cached=${usedCachedCastle} warmup=${needsGuestIdWarmup}`,
  );
  const tSdk = performance.now();
  let sdk: JsHandle;
  if (usedCachedCastle) {
    try {
      sdk = await importCastleHandle(session, discovery.sdkUrl);
    } catch {
      const refreshed = await refreshNetworkSnapshot(session, input.snapshot);
      discovery = await discoverCastleAndAuth(session, {
        snapshot: refreshed,
        cacheDir: input.cacheDir,
        entryUrl: input.entryUrl,
      });
      sdk = await importCastleHandle(session, discovery.sdkUrl, discovery.sdkBody);
    }
  } else {
    sdk = await importCastleHandle(session, discovery.sdkUrl, discovery.sdkBody);
  }

  await using _sdkGuard: JsHandle = sdk;
  // Real Chrome stays on https://x.com/ throughout the Jetfuel landing -> passkey_one_fa -> begin_login flow.
  await sdk.call("configure", [{ pk: discovery.publicKey }]);

  // Sync virtual clock after SDK import/configure, then emit initial pointer telemetry before landing/passkey.
  const jitter = (base: number, spread: number): number =>
    Math.max(20, Math.round(base + (Math.random() * 2 - 1) * spread));
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  await session.clock.sync?.();
  log.debug({ phase: "pre-telemetry", elapsedMs: loginElapsed() }, "castle clock synced");
  await session.input.moveMouse({ to: [jitter(420, 24), jitter(310, 18)], organic: true });
  await session.clock.advance(jitter(200, 35));
  await session.input.moveMouse({ to: [jitter(540, 24), jitter(410, 18)], organic: true });
  await session.clock.advance(jitter(150, 30));
  await syncClockAligned(session);
  log.debug({ phase: "post-telemetry", elapsedMs: loginElapsed() }, "castle clock synced");

  logTiming("castle.import+configure+telemetry", tSdk);
  const mintCastleToken = async (): Promise<string> => {
    await awaitPaintBarrier(session);
    return sdk.callAsync<string>("createRequestToken", [], { stepMs: 50 });
  };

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

  const baseHeaders = async (
    url: string,
    method: "GET" | "POST",
  ): Promise<Record<string, string>> => {
    const txId = await tx.generateForUrl(url, method);
    return buildJetfuelHeaders({
      locale: input.locale,
      timezone: input.timezone,
      bearerToken: discovery.bearerToken,
      jfVersion: discovery.jfVersion,
      guestToken,
      txId,
      method,
    });
  };

  const tLanding = performance.now();
  const landingUrl = "https://jf.x.com/onboarding/web/landing";
  await warmJetfuelPreflight(session, landingUrl);
  const landing = await fetchJetfuel(
    session,
    landingUrl,
    "GET",
    await baseHeaders(landingUrl, "GET"),
  );
  logTiming("castle.landing", tLanding, `status=${landing.status}`);

  // Match real Chrome Jetfuel sequence: landing -> passkey_one_fa (form_id=landing) -> user typing -> begin_login.
  let passkeySessionToken: string | undefined;
  const passkeyAction = landing.actions.find((a) => a.includes("passkey_one_fa"));
  if (passkeyAction) {
    await sleep(jitter(1100, 150));
    await syncClockAligned(session);
    const tPasskey = performance.now();
    const passkeyUrl = toFullJetfuelUrl(passkeyAction);
    const passkeyHeaders = await baseHeaders(passkeyUrl, "POST");
    const passkeyCastleToken = await mintCastleToken();
    const passkey = await fetchJetfuel(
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
    passkeySessionToken = passkey.uuids[0];
    logTiming(
      "castle.passkey_one_fa",
      tPasskey,
      `status=${passkey.status} token=${Boolean(passkeySessionToken)}`,
    );
  }

  // Emit username focus/typing + pointer telemetry between passkey_one_fa and begin_login
  // so Castle's token accumulates interaction events between requests (matching Chrome HAR growth).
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
    await session.input.type('input[name="username_or_email"]', input.username, { organic: true });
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

  const tBegin = performance.now();
  const beginUrl = "https://jf.x.com/onboarding/web/actions/begin_login";
  const beginHeaders = await baseHeaders(beginUrl, "POST");
  const beginCastleToken = await mintCastleToken();
  const begin = await fetchJetfuel(
    session,
    beginUrl,
    "POST",
    {
      ...beginHeaders,
      "content-type": "application/x-www-form-urlencoded",
    },
    {
      username_or_email: input.username,
      ...(passkeySessionToken ? { passkey_session_token: passkeySessionToken } : {}),
      $castle_token: beginCastleToken,
    },
  );
  logTiming("castle.begin_login", tBegin, `status=${begin.status}`);

  const sessionToken = begin.uuids[0];
  if (!sessionToken) {
    return {
      ok: false,
      authToken: null,
      ct0: null,
      guestToken,
      storageState: await session.exportState(),
      failedStep: "begin_login",
      failedStatus: begin.status,
      error: `${begin.error ?? "begin_login did not return session_token"} [step=begin_login status=${begin.status}]`,
    };
  }

  let activeSessionToken = sessionToken;
  // Real Chrome pushes masked route `/i/jf/onboarding/web` right after `begin_login` succeeds
  // and accumulates password-input + pointer telemetry before `login_enter_password`.
  await session.eval(
    `(() => {
      try {
        history.pushState(null, "", "/i/jf/onboarding/web");
      } catch {}
      let pw = document.querySelector('input[name="password"]');
      if (!pw) {
        pw = document.createElement("input");
        pw.type = "password";
        pw.name = "password";
        document.body?.appendChild(pw);
      }
      pw.focus?.();
    })()`,
  );
  if (typeof session.input.type === "function") {
    await session.input.type('input[name="password"]', input.password, { organic: true });
  }
  await session.clock.advance(jitter(240, 40));
  await session.input.moveMouse({ to: [jitter(550, 24), jitter(510, 18)], organic: true });
  await session.clock.advance(jitter(120, 25));
  await sleep(jitter(1400, 200));
  await syncClockAligned(session);
  const pwUrl = "https://jf.x.com/onboarding/web/actions/login_enter_password";
  let lastStep = await fetchJetfuel(
    session,
    pwUrl,
    "POST",
    {
      ...(await baseHeaders(pwUrl, "POST")),
      "content-type": "application/x-www-form-urlencoded",
    },
    {
      username: input.username,
      password: input.password,
      session_token: activeSessionToken,
      $castle_token: await mintCastleToken(),
    },
  );
  activeSessionToken = lastStep.uuids[0] ?? activeSessionToken;

  let pendingChallenge: AuthChallenge | null = null;
  for (let step = 0; step < MAX_CHALLENGE_STEPS; step += 1) {
    const midCookies = (await session.debug.cookies()) as readonly CookieRecord[];
    if (midCookies.some((c) => c.name === "auth_token" && Boolean(c.value))) {
      break;
    }
    if (lastStep.error || lastStep.challengeKind === "error" || lastStep.challengeKind === "done") {
      break;
    }

    const nextAction =
      lastStep.actions.find((a) => a.includes("/actions/")) ?? lastStep.actions[0] ?? null;

    if (lastStep.challengeKind === "prelude" && lastStep.preludeSdkKey && nextAction) {
      const preludeUrl = await resolvePreludeSdkUrl(session, input.snapshot);
      if (preludeUrl) {
        try {
          const preludeMod = await session.importModule(preludeUrl);
          await using _preludeGuard: JsHandle = preludeMod;
          const dispatchId = await preludeMod.callAsync<string>(
            "dispatchSignals",
            [lastStep.preludeSdkKey],
            { stepMs: 50 },
          );
          if (dispatchId) {
            await sleep(jitter(350, 80));
            await syncClockAligned(session);
            const preludeActionUrl = toFullJetfuelUrl(nextAction);
            lastStep = await fetchJetfuel(
              session,
              preludeActionUrl,
              "POST",
              {
                ...(await baseHeaders(preludeActionUrl, "POST")),
                "content-type": "application/x-www-form-urlencoded",
              },
              {
                prelude_dispatch_id: dispatchId,
                ...(lastStep.formFields.includes("from_prelude_gate")
                  ? { from_prelude_gate: "true" }
                  : {}),
                session_token: activeSessionToken,
                $castle_token: await mintCastleToken(),
              },
            );
            activeSessionToken = lastStep.uuids[0] ?? activeSessionToken;
            continue;
          }
        } catch (err) {
          log.warn(
            { err: err instanceof Error ? err.message : String(err) },
            "prelude_gate auto-dispatch failed; falling back to onChallenge",
          );
        }
      }
    }

    if (lastStep.challengeKind === "identifier" && input.email && nextAction) {
      await sleep(jitter(450, 100));
      await syncClockAligned(session);
      const confirmUrl = toFullJetfuelUrl(nextAction);
      lastStep = await fetchJetfuel(
        session,
        confirmUrl,
        "POST",
        {
          ...(await baseHeaders(confirmUrl, "POST")),
          "content-type": "application/x-www-form-urlencoded",
        },
        {
          text: input.email,
          session_token: activeSessionToken,
          $castle_token: await mintCastleToken(),
        },
      );
      activeSessionToken = lastStep.uuids[0] ?? activeSessionToken;
      continue;
    }

    if (
      lastStep.challengeKind === "password" ||
      lastStep.challengeKind === "error" ||
      lastStep.challengeKind === "done" ||
      !nextAction
    ) {
      break;
    }

    const kind: AuthChallengeKind = lastStep.challengeKind;
    const actionUrl = toFullJetfuelUrl(nextAction);
    const challenge: AuthChallenge = {
      kind,
      prompt: lastStep.promptText,
      actionUrl,
      fields: lastStep.formFields,
      tokens: lastStep.tokens,
      ...(lastStep.preludeSdkKey ? { preludeSdkKey: lastStep.preludeSdkKey } : {}),
    };

    if (!input.onChallenge) {
      pendingChallenge = challenge;
      break;
    }

    const answer = await input.onChallenge(challenge);
    if (answer === null || answer === undefined) {
      pendingChallenge = challenge;
      break;
    }

    const payload: Record<string, string> =
      typeof answer === "string"
        ? { [defaultChallengeField(kind, lastStep.formFields)]: answer }
        : { ...answer };

    await sleep(jitter(350, 80));
    await syncClockAligned(session);
    lastStep = await fetchJetfuel(
      session,
      actionUrl,
      "POST",
      {
        ...(await baseHeaders(actionUrl, "POST")),
        "content-type": "application/x-www-form-urlencoded",
      },
      {
        ...payload,
        session_token: activeSessionToken,
        $castle_token: await mintCastleToken(),
      },
    );
    activeSessionToken = lastStep.uuids[0] ?? activeSessionToken;
  }

  // Warm `/home` as a full document navigation matching Chrome HAR `#61`
  // (`referer: https://x.com/i/jf/onboarding/web`, NO `x-client-transaction-id`).
  const postLoginCookies = (await session.debug.cookies()) as readonly CookieRecord[];
  const hasAuthCookie = postLoginCookies.some((c) => c.name === "auth_token" && Boolean(c.value));
  if (
    !pendingChallenge &&
    !lastStep.error &&
    (hasAuthCookie || lastStep.challengeKind === "done")
  ) {
    if (typeof session.fetch === "function") {
      await session
        .fetch("https://x.com/home", {
          method: "GET",
          destination: "document",
          credentials: "include",
          headers: { referer: "https://x.com/i/jf/onboarding/web" },
          timeoutMs: 15_000,
        })
        .catch(() => null);
    } else {
      await session.eval(
        `async () => {
          await fetch("https://x.com/home", {
            method: "GET",
            credentials: "include",
          }).catch(() => null);
        }`,
        [],
        { maxWaitMs: 15_000, advanceClock: false },
      );
    }
  }

  const cookies = (await session.debug.cookies()) as readonly CookieRecord[];
  const authToken = cookies.find((c) => c.name === "auth_token")?.value ?? null;
  const ct0 = cookies.find((c) => c.name === "ct0")?.value ?? null;
  const storageState = await session.exportState();

  return {
    ok: Boolean(authToken),
    authToken,
    ct0,
    guestToken,
    storageState,
    ...(pendingChallenge ? { challenge: pendingChallenge } : {}),
    ...(!authToken && !pendingChallenge
      ? { failedStep: "login_enter_password", failedStatus: lastStep.status }
      : {}),
    error: authToken
      ? null
      : pendingChallenge
        ? `Authentication challenge required: ${pendingChallenge.kind}`
        : `${lastStep.error ?? "auth_token cookie not issued"} [step=login_enter_password status=${lastStep.status}]`,
  };
}

export { bytesToBase64 };
