import type { CookieRecord, JsHandle, StorageState, VirtualSession } from "@drktgh/virtual";
import { TwitterAuthError } from "../errors.ts";
import type { TxIdGenerator } from "./tx-id.ts";

export interface CastleDiscovery {
  readonly sdkUrl: string;
  readonly publicKey: string;
  readonly bearerToken: string;
  readonly guestActivatePath: string;
}

export interface CastleLoginResult {
  readonly ok: boolean;
  readonly authToken: string | null;
  readonly ct0: string | null;
  readonly guestToken: string;
  readonly storageState: StorageState;
  readonly error: string | null;
}

interface JetfuelStepResult {
  readonly status: number;
  readonly actions: readonly string[];
  readonly uuids: readonly string[];
  readonly tokens: readonly string[];
}

/**
 * Dynamically discover X's Castle SDK script (`createRequestToken`), public key (`pk_*`),
 * Bearer token, and guest activation path from loaded bundles / initial page state.
 */
export async function discoverCastleAndAuth(session: VirtualSession): Promise<CastleDiscovery> {
  const [sdkScript, pkHits, bearerHits, guestHits, overridePk] = await Promise.all([
    session.network.findScript(/createRequestToken\s*[:=]/),
    session.network.grep(/responsive_web_castle_public_key\s*:\s*[`'"](pk_[A-Za-z0-9]+)[`'"]/i),
    session.network.grep(/Authorization[`'",\s:=]+(Bearer\s+[A-Za-z0-9%_=-]{40,})/i),
    session.network.grep(/[`'"](\/1\.1\/guest\/activate\.json)[`'"]/),
    session.eval<string | null>(
      "window.__INITIAL_DATA__?.featureSwitchPayload?.features?.responsive_web_castle_public_key ?? null",
    ),
  ]);

  const bearerToken = bearerHits[0]?.captures[0] ?? null;
  const publicKey = overridePk ?? pkHits[0]?.captures[0] ?? null;
  const guestActivatePath = guestHits[0]?.captures[0] ?? "/1.1/guest/activate.json";

  if (!sdkScript || !publicKey || !bearerToken) {
    throw new TwitterAuthError(
      `Dynamic auth discovery incomplete (sdk=${Boolean(sdkScript)}, pk=${Boolean(publicKey)}, bearer=${Boolean(bearerToken)})`,
    );
  }

  return {
    sdkUrl: sdkScript.url,
    publicKey,
    bearerToken,
    guestActivatePath,
  };
}

async function fetchJetfuel(
  session: VirtualSession,
  url: string,
  method: "GET" | "POST",
  headers: Readonly<Record<string, string>>,
  formBody?: Readonly<Record<string, string>>,
): Promise<JetfuelStepResult> {
  const encodedBody = formBody ? new URLSearchParams(formBody).toString() : null;
  return session.evalAsync<JetfuelStepResult>(
    `async (targetUrl, reqMethod, reqHeaders, reqBody) => {
      const resp = await fetch(targetUrl, {
        method: reqMethod,
        credentials: "include",
        headers: reqHeaders,
        ...(reqBody !== null ? { body: reqBody } : {}),
      });
      const buf = new Uint8Array(await resp.arrayBuffer());
      const strings = [];
      let cur = [];
      for (let i = 0; i < buf.length; i++) {
        const b = buf[i];
        const isUtf8Curly =
          b === 0xe2 && buf[i + 1] === 0x80 && (buf[i + 2] === 0x98 || buf[i + 2] === 0x99);
        if (isUtf8Curly) {
          cur.push(0x27);
          i += 2;
        } else if (b >= 0x20 && b <= 0x7e) {
          cur.push(b);
        } else if (cur.length > 0) {
          if (cur.length >= 3) strings.push(String.fromCharCode(...cur).trim());
          cur = [];
        }
      }
      if (cur.length >= 3) strings.push(String.fromCharCode(...cur).trim());
      const actions = [];
      const uuids = [];
      const tokens = [];
      const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ig;
      for (const s of strings) {
        if (!s) continue;
        if (s.includes("/onboarding/")) actions.push(s);
        const um = s.match(uuidRe);
        if (um) for (const u of um) if (!uuids.includes(u)) uuids.push(u);
        if (tokens.length < 80) tokens.push(s);
      }
      return { status: resp.status, actions, uuids, tokens };
    }`,
    [url, method, headers, encodedBody],
    { maxWaitMs: 30_000 },
  );
}

function extractJetfuelError(tokens: readonly string[]): string | null {
  const hit = tokens.find(
    (t) =>
      t.includes("temporarily limited") ||
      t.includes("Incorrect") ||
      t.includes("Wrong password") ||
      t.includes("error?") ||
      t.includes("errors?"),
  );
  if (!hit) return null;
  const qIdx = hit.indexOf("?");
  return qIdx >= 0 ? hit.slice(qIdx + 1) : hit;
}

/**
 * Execute X's dynamic Castle + Jetfuel SDUI login flow inside `@drktgh/virtual`.
 * Never logs credentials, cookies, or minted tokens.
 */
export async function loginWithCastleJetfuel(input: {
  readonly session: VirtualSession;
  readonly tx: TxIdGenerator;
  readonly username: string;
  readonly password: string;
  readonly email?: string;
  readonly timezone: string;
  readonly locale: string;
}): Promise<CastleLoginResult> {
  const { session, tx } = input;
  const discovery = await discoverCastleAndAuth(session);

  await using sdk: JsHandle = await session.importModule(discovery.sdkUrl);
  await sdk.callAsync("configure", [{ pk: discovery.publicKey }]);

  const mintCastleToken = async (): Promise<string> => {
    await session.clock.advance(420);
    return sdk.callAsync<string>("createRequestToken");
  };

  const existingCookies = (await session.debug.cookies()) as readonly CookieRecord[];
  let guestToken = existingCookies.find((c) => c.name === "gt")?.value ?? "";
  if (!guestToken) {
    const guestUrl = `https://api.x.com${discovery.guestActivatePath}`;
    const guestTx = await tx.generateForUrl(guestUrl, "POST");
    const guestRes = await session.evalAsync<{ readonly status: number; readonly guest_token?: string }>(
      `async (url, auth, txId) => {
        const resp = await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: {
            authorization: auth,
            "x-client-transaction-id": txId,
            "x-twitter-active-user": "yes",
            "x-twitter-client-language": "en",
          },
        });
        const json = await resp.json().catch(() => ({}));
        return { status: resp.status, guest_token: json.guest_token };
      }`,
      [guestUrl, discovery.bearerToken, guestTx],
      { maxWaitMs: 30_000 },
    );
    if (!guestRes.guest_token) {
      throw new TwitterAuthError(`Guest token activation failed (status=${guestRes.status})`);
    }
    guestToken = guestRes.guest_token;
    await session.eval(
      '(gt) => { document.cookie = "gt=" + encodeURIComponent(gt) + "; domain=.x.com; path=/; secure"; }',
      [guestToken],
    );
  }

  const baseHeaders = async (url: string, method: "GET" | "POST"): Promise<Record<string, string>> => {
    const cookiesNow = (await session.debug.cookies()) as readonly CookieRecord[];
    const ct0Now = cookiesNow.find((c) => c.name === "ct0")?.value;
    return {
      accept: "*/*",
      "accept-language": input.locale.toLowerCase(),
      authorization: discovery.bearerToken,
      ...(method === "GET" ? { "cache-control": "no-cache", pragma: "no-cache" } : {}),
      origin: "https://x.com",
      referer: "https://x.com/",
      timezone: input.timezone,
      "x-client-transaction-id": await tx.generateForUrl(url, method),
      ...(ct0Now ? { "x-csrf-token": ct0Now } : {}),
      "x-guest-token": guestToken,
      "x-jf-client-theme": "light",
      "x-jf-v": "JP-5",
      "x-twitter-active-user": "yes",
      "x-twitter-client-language": input.locale.toLowerCase(),
    };
  };

  const landingUrl = "https://jf.x.com/onboarding/web/landing";
  const landing = await fetchJetfuel(session, landingUrl, "GET", await baseHeaders(landingUrl, "GET"));

  let passkeySessionToken: string | undefined;
  if (landing.actions.some((a) => a.includes("passkey_one_fa")) || landing.status === 200) {
    const passkeyUrl = "https://jf.x.com/onboarding/web/actions/passkey_one_fa";
    const passkey = await fetchJetfuel(
      session,
      passkeyUrl,
      "POST",
      {
        ...(await baseHeaders(passkeyUrl, "POST")),
        "content-type": "application/x-www-form-urlencoded",
      },
      {
        form_id: "landing",
        $castle_token: await mintCastleToken(),
      },
    );
    passkeySessionToken = passkey.uuids[0];
  }

  await session.clock.advance(450);

  const beginUrl = "https://jf.x.com/onboarding/web/actions/begin_login";
  const begin = await fetchJetfuel(
    session,
    beginUrl,
    "POST",
    {
      ...(await baseHeaders(beginUrl, "POST")),
      "content-type": "application/x-www-form-urlencoded",
    },
    {
      username_or_email: input.username,
      ...(passkeySessionToken ? { passkey_session_token: passkeySessionToken } : {}),
      $castle_token: await mintCastleToken(),
    },
  );

  const sessionToken = begin.uuids[0];
  if (!sessionToken) {
    return {
      ok: false,
      authToken: null,
      ct0: null,
      guestToken,
      storageState: await session.exportState(),
      error:
        extractJetfuelError(begin.tokens) ??
        `begin_login did not return session_token (status=${begin.status})`,
    };
  }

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
      session_token: sessionToken,
      $castle_token: await mintCastleToken(),
    },
  );

  // Optional alternate-identifier verification challenge if X requests email confirmation.
  const confirmAction = lastStep.actions.find((a) => a.includes("alternate_identifier"));
  if (confirmAction && input.email) {
    const confirmUrl = confirmAction.startsWith("http")
      ? confirmAction
      : `https://jf.x.com${confirmAction.startsWith("/") ? "" : "/"}${confirmAction}`;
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
        session_token: lastStep.uuids[0] ?? sessionToken,
        $castle_token: await mintCastleToken(),
      },
    );
  }

  // Warm `/home` so `ct0` / `twid` CSRF cookies are issued if needed.
  const homeTx = await tx.generateForUrl("https://x.com/home", "GET");
  await session.evalAsync(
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
    error: authToken ? null : (extractJetfuelError(lastStep.tokens) ?? "auth_token cookie not issued"),
  };
}
