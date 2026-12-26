import { describe, expect, test } from "bun:test";
import type { VirtualSession } from "@drktgh/virtual";
import { TwitterClient, createTwitterClient } from "../src/client.ts";
import type { XApiCatalog } from "../src/discovery/catalog/index.ts";
import {
  decodeJetfuelResponse,
  loginWithCastleJetfuel,
  resolveCastleSdk,
} from "../src/runtime/castle.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRuntimeDiscoveryCache } from "../src/runtime/adaptive/index.ts";
import { VirtualRuntime, createSharedVirtualTransport } from "../src/runtime/session.ts";
import { discoverTxIdModuleUrl, type TxIdGenerator } from "../src/runtime/tx-id.ts";
import type { TransportResponse, TwitterTransport } from "../src/types.ts";

function encodeBinary(parts: readonly string[]): Uint8Array {
  const raw = parts.join("\x00\x01");
  return new TextEncoder().encode(raw);
}

describe("Jetfuel binary decoder", () => {
  test("classifies password, TOTP, email OTP, Arkose, and error responses", () => {
    const pw = decodeJetfuelResponse(
      encodeBinary([
        "/onboarding/web/actions/login_enter_password",
        "12345678-1234-1234-1234-123456789abc",
        "Enter your password",
        'name="password"',
      ]),
    );
    expect(pw.challengeKind).toBe("password");
    expect(pw.uuids).toEqual(["12345678-1234-1234-1234-123456789abc"]);
    expect(pw.formFields).toContain("password");

    const totp = decodeJetfuelResponse(
      encodeBinary([
        "/onboarding/web/actions/login_two_factor",
        "Enter code from your authenticator app",
        "challenge_response",
      ]),
    );
    expect(totp.challengeKind).toBe("totp");
    expect(totp.formFields).toContain("challenge_response");

    const otp = decodeJetfuelResponse(
      encodeBinary(["/onboarding/web/actions/email_otp", "Enter email verification code", "code"]),
    );
    expect(otp.challengeKind).toBe("email_otp");

    const arkose = decodeJetfuelResponse(
      encodeBinary([
        "/onboarding/web/actions/arkose_challenge",
        "Complete verification",
        "arkose_token",
      ]),
    );
    expect(arkose.challengeKind).toBe("arkose");

    const err = decodeJetfuelResponse(encodeBinary(["/onboarding/web/errors?Wrong password"]));
    expect(err.challengeKind).toBe("error");
    expect(err.error).toBe("Wrong password");
  });

  test("decodes length-prefixed Jetfuel SDUI errors and login_success packets without false positives", () => {
    const lp = (s: string): Uint8Array => {
      const encoded = new TextEncoder().encode(s);
      const out = new Uint8Array(1 + encoded.length);
      out[0] = encoded.length;
      out.set(encoded, 1);
      return out;
    };
    const concat = (...chunks: Uint8Array[]): Uint8Array => {
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
      }
      return out;
    };

    const fakeAccount = decodeJetfuelResponse(
      concat(
        lp("page"),
        lp("onboarding"),
        lp("component"),
        lp("begin_login"),
        lp("errors"),
        lp("We couldn't find an active X account with that username."),
        new Uint8Array([0x13, 0x02, 0x01, 0x0a]),
        lp("error"),
        lp("username_or_email"),
        lp("We couldn't find an active X account with that username."),
      ),
    );
    expect(fakeAccount.challengeKind).toBe("error");
    expect(fakeAccount.error).toBe("We couldn't find an active X account with that username.");

    const wrongPw = decodeJetfuelResponse(
      concat(
        lp("page"),
        lp("onboarding"),
        lp("component"),
        lp("login_enter_password"),
        lp("errors"),
        lp("The password you entered is incorrect."),
        new Uint8Array([0x13, 0x02, 0x01, 0x0a]),
        lp("error"),
        lp("password"),
        lp("The password you entered is incorrect."),
      ),
    );
    expect(wrongPw.challengeKind).toBe("error");
    expect(wrongPw.error).toBe("The password you entered is incorrect.");

    const shortErr = decodeJetfuelResponse(concat(lp("errors"), lp("Invalid credentials")));
    expect(shortErr.challengeKind).toBe("error");
    expect(shortErr.error).toBe("Invalid credentials");

    const success = decodeJetfuelResponse(
      concat(
        lp("user_id"),
        lp("1000000000000000001"),
        lp("username"),
        lp("example_user"),
        lp("component"),
        lp("login_success"),
        lp("complete"),
      ),
    );
    expect(success.challengeKind).toBe("done");
    expect(success.error).toBeNull();

    const pwPromptWithFieldErrors = decodeJetfuelResponse(
      encodeBinary([
        "/onboarding/web/actions/login_enter_password",
        "12345678-1234-1234-1234-123456789abc",
        "password",
        "__$anyFieldErrors",
        "__$anyFieldErrorsFS",
      ]),
    );
    expect(pwPromptWithFieldErrors.challengeKind).toBe("password");
    expect(pwPromptWithFieldErrors.error).toBeNull();

    const preludeGate = decodeJetfuelResponse(
      concat(
        lp("/onboarding/web#/s/prelude_gate/r-1964je"),
        new Uint8Array([0x00, 0x01]),
        lp("/onboarding/web/actions/begin_login_acid"),
        lp("prelude_dispatch_id"),
        lp("from_prelude_gate"),
        new Uint8Array([0x00]),
        lp("session_token$ee4397f2-310a-4e2f-bbde-7c498829e097"),
        lp("component"),
        lp("prelude_gate"),
        lp("Something went wrong"),
        lp("Preparing verification"),
        lp("prelude_dispatch_id"),
        lp("sdk_xsRhlDo8aszYizt2cKTmPZhn0O58kyeIKKGG"),
      ),
    );
    expect(preludeGate.challengeKind).toBe("prelude");
    expect(preludeGate.actions).toEqual([
      "/onboarding/web#/s/prelude_gate/r-1964je",
      "/onboarding/web/actions/begin_login_acid",
    ]);
    expect(preludeGate.formFields).toContain("prelude_dispatch_id");
    expect(preludeGate.formFields).toContain("from_prelude_gate");
    expect(preludeGate.preludeSdkKey).toBe("sdk_xsRhlDo8aszYizt2cKTmPZhn0O58kyeIKKGG");
    expect(preludeGate.promptText).toBe("Preparing verification");

    const finishAcidEmail = decodeJetfuelResponse(
      concat(
        lp("/onboarding/web#/s/verify_code/r-rktpfq"),
        new Uint8Array([0x00]),
        lp("/onboarding/web/actions/finish_login_acid"),
        new Uint8Array([0x00]),
        lp("code"),
        new Uint8Array([0x00]),
        lp("destination_type"),
        new Uint8Array([0x00]),
        lp("email"),
        new Uint8Array([0x00]),
        lp("session_token$90150d5c-ff21-4610-a0d8-6f815acafce2"),
        new Uint8Array([0x00]),
        lp("component"),
        new Uint8Array([0x00]),
        lp("verifycode"),
        new Uint8Array([0x00]),
        lp("We sent a security code to your email"),
      ),
    );
    expect(finishAcidEmail.challengeKind).toBe("email_otp");
    expect(finishAcidEmail.actions).toEqual([
      "/onboarding/web#/s/verify_code/r-rktpfq",
      "/onboarding/web/actions/finish_login_acid",
    ]);
    expect(finishAcidEmail.formFields).toContain("code");
    expect(finishAcidEmail.promptText).toBe("We sent a security code to your email");
  });
});

describe("HAR-style offline contract test", () => {
  test("parses recorded X GraphQL timeline and disclosure payloads cleanly offline", async () => {
    const catalog: XApiCatalog = {
      generatedAt: new Date().toISOString(),
      origin: "https://x.com",
      build: "har-fixture",
      entry: null,
      graphql: {
        endpoint: "https://api.x.com/graphql",
        operations: [
          {
            name: "HomeTimeline",
            id: "har_home_id",
            kind: "query",
            url: "https://api.x.com/graphql/har_home_id/HomeTimeline",
            chunk: "assets/har.js",
            metadata: {
              forcePost: false,
              keepalive: false,
              asLoggedInAccount: false,
              getSendVariables: false,
              headers: {},
            },
            request: {
              method: "GET",
              url: "https://api.x.com/graphql/har_home_id/HomeTimeline",
              headers: [],
            },
          },
        ],
      },
      rest: [],
    };

    const recordedBody = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: "TimelineAddEntries",
                entries: [
                  {
                    entryId: "tweet-500",
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            rest_id: "500",
                            core: {
                              user_results: {
                                result: {
                                  rest_id: "12",
                                  core: { screen_name: "tigerman", name: "Tiger Man" },
                                },
                              },
                            },
                            legacy: { full_text: "Contract check", favorite_count: 7 },
                            content_disclosure: {
                              advertising_disclosure: { is_paid_promotion: true },
                            },
                          },
                        },
                      },
                    },
                  },
                  {
                    entryId: "cursor-bottom-1",
                    content: { cursorType: "Bottom", value: "NEXT_CURSOR" },
                  },
                ],
              },
            ],
          },
        },
      },
    };

    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req): Promise<TransportResponse> {
        return {
          ok: true,
          status: 200,
          url: req.url,
          headers: { "x-rate-limit-remaining": "49" },
          text: JSON.stringify(recordedBody),
          json: recordedBody,
        };
      },
    };

    const client = createTwitterClient({ catalog, transport, featureFlags: {} });
    const page = await client.timelines.home({ count: 1 });
    expect(page.items.length).toBe(1);
    expect(page.items[0]?.author?.username).toBe("tigerman");
    expect(page.items[0]?.disclosure?.isPaidPromotion).toBe(true);
    expect(page.cursorBottom).toBe("NEXT_CURSOR");
  });
});

describe("resolveCastleSdk lazy chunk discovery", () => {
  test("follows responsive_web_castle_public_key lazy import() and validates TextEncoder evidence", async () => {
    const fakeSession = {
      network: {
        findScript: async () => null,
        log: async () => [
          {
            url: "https://abs.twimg.com/x-web/x-web/assets/startup-dynamic-123.js",
            responseBody:
              'const k = responsive_web_castle_public_key; const load = () => import("./castle-99a.js");',
          },
        ],
      },
      eval: async (_expr: string, args: unknown[]) => ({
        status: 200,
        body: `const enc = new TextEncoder().encode("x"); export default { createRequestToken: async () => "${String(args[0])}" };`,
      }),
    } as unknown as Parameters<typeof resolveCastleSdk>[0];

    const sdk = await resolveCastleSdk(fakeSession);
    expect(sdk?.url).toBe("https://abs.twimg.com/x-web/x-web/assets/castle-99a.js");
    expect(sdk?.body).toContain("createRequestToken");
  });
});

describe("tx-id module discovery", () => {
  test("resolves the JS loader chunk and never returns the HTML document fallback", async () => {
    const html = '<!doctype html><meta name="twitter-site-verification" content="tok">';
    const loader = 'const x=()=>import("./c3f960068bd89.js").then(e=>e.default());';
    const entries = [
      { url: "https://x.com/", responseBody: html },
      { url: "https://abs.twimg.com/x-web/x-web/assets/startup-dynamic.js", responseBody: loader },
    ];
    const fakeSession = {
      network: {
        log: async () => entries,
        findScript: async () => entries[0],
        grep: async (pattern: RegExp | string) => {
          const re = typeof pattern === "string" ? new RegExp(pattern) : pattern;
          const hits: {
            url: string;
            captures: string[];
            entry: (typeof entries)[number];
            match: string;
          }[] = [];
          for (const entry of entries) {
            const m = re.exec(entry.responseBody);
            if (m) hits.push({ url: entry.url, captures: m.slice(1), entry, match: m[0] });
          }
          return hits;
        },
      },
      eval: async () => null,
    } as unknown as Parameters<typeof discoverTxIdModuleUrl>[0];

    await expect(discoverTxIdModuleUrl(fakeSession)).resolves.toBe(
      "https://abs.twimg.com/x-web/x-web/assets/c3f960068bd89.js",
    );

    const htmlEntry = entries[0];
    if (!htmlEntry) throw new Error("expected html fixture entry");
    const htmlOnlySession = {
      network: {
        log: async () => [htmlEntry],
        findScript: async () => htmlEntry,
        grep: async (pattern: RegExp | string) => {
          const re = typeof pattern === "string" ? new RegExp(pattern) : pattern;
          const m = re.exec(html);
          return m
            ? [{ url: htmlEntry.url, captures: m.slice(1), entry: htmlEntry, match: m[0] }]
            : [];
        },
      },
      eval: async () => null,
    } as unknown as Parameters<typeof discoverTxIdModuleUrl>[0];
    await expect(discoverTxIdModuleUrl(htmlOnlySession)).rejects.toThrow(
      /Adaptive resolution failed for txIdModule/,
    );
  });
});

describe("login hygiene & step-level errors", () => {
  test("loginWithCastleJetfuel warms guest_id before Castle import and surfaces step=begin_login on failure", async () => {
    const events: string[] = [];
    const seenHeaders: Record<string, string>[] = [];
    const session = {
      debug: {
        async cookies() {
          return [{ name: "gt", value: "guest-123" }];
        },
      },
      network: {
        async log() {
          return [
            {
              url: "https://abs.twimg.com/x-web/x-web/assets/castle-1.js",
              responseBody:
                'const enc = new TextEncoder().encode("x"); export default { createRequestToken: async () => "ctok" };',
            },
            {
              url: "https://abs.twimg.com/x-web/x-web/assets/startup.js",
              responseBody: `responsive_web_castle_public_key: "pk_test123", Authorization: "Bearer ${"A".repeat(48)}"`,
            },
          ];
        },
      },
      async importModule() {
        events.push("importModule");
        return {
          async call(name: string) {
            events.push(`sdk.${name}`);
            return null;
          },
          async callAsync() {
            return "ctok";
          },
          async dispose() {},
          async [Symbol.asyncDispose]() {},
        };
      },
      input: {
        async moveMouse() {},
      },
      clock: {
        async advance() {},
      },
      async eval(fn: string, args: unknown[] = []) {
        if (fn.includes("https://x.com/?mx=2")) {
          events.push("warmGuest");
          return null;
        }
        const url = typeof args[0] === "string" ? args[0] : "";
        const hdrs = args[2] as Record<string, string> | undefined;
        if (hdrs) seenHeaders.push(hdrs);
        if (url.includes("/onboarding/web/actions/begin_login")) {
          return {
            status: 400,
            bodyBase64: btoa("/onboarding/web/errors?We've temporarily limited your login."),
          };
        }
        return { status: 200, bodyBase64: btoa("/onboarding/web/actions/passkey_one_fa") };
      },
      async exportState() {
        return { cookies: { entries: [] }, storage: {} };
      },
    } as unknown as VirtualSession;

    const tx = {
      moduleUrl: "https://abs.twimg.com/x-web/x-web/assets/tx.js",
      async generate() {
        return "tx-1";
      },
      async generateForUrl() {
        return "tx-1";
      },
      async [Symbol.asyncDispose]() {},
    } as TxIdGenerator;

    const result = await loginWithCastleJetfuel({
      session,
      tx,
      username: "tigerman",
      password: "secret",
      timezone: "UTC",
      locale: "en-US",
    });

    expect(events.indexOf("warmGuest")).toBeGreaterThanOrEqual(0);
    expect(events.indexOf("warmGuest")).toBeLessThan(events.indexOf("importModule"));
    expect(seenHeaders[0]?.["accept-language"]).toBe("en-us");
    expect(seenHeaders[0]?.["x-twitter-client-language"]).toBe("en-us");
    expect(result.ok).toBe(false);
    expect(result.failedStep).toBe("begin_login");
    expect(result.failedStatus).toBe(400);
    expect(result.error).toContain("[step=begin_login status=400]");
  });

  test("TwitterClient.login() does not eagerly call ensureCatalog()", async () => {
    let ensureCatalogCalls = 0;
    const rt = {
      timezone: "UTC",
      locale: "en-GB",
      isAuthenticated: false,
      hasCsrfToken: false,
      hasGuestToken: true,
      async ensureBooted() {
        return { session: {}, tx: {} };
      },
      async ensureGuestToken() {
        return "gt-1";
      },
      async readRuntimeFeatureFlags() {
        return {};
      },
    } as unknown as VirtualRuntime;

    const client = new TwitterClient({ browser: "chrome-desktop" }, rt);
    client.ensureCatalog = async () => {
      ensureCatalogCalls += 1;
      throw new Error("ensureCatalog should not be called by login()");
    };

    const res = await client.login({ guest: true });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe("guest");
    expect(ensureCatalogCalls).toBe(0);
  });

  test("loginWithCastleJetfuel uses warm Castle cache, warms mx=2 and activates guest token sequentially, and persists on cold miss", async () => {
    const dir = mkdtempSync(join(tmpdir(), "twitter-castle-cache-"));
    try {
      const entryUrl = "https://abs.twimg.com/x-web/x-web/entry-client-v9.js";
      const bearer = `Bearer ${"C".repeat(48)}`;
      let logCalls = 0;
      let warmedGuest = false;
      let activatedGuest = false;
      let importedUrl = "";

      const warmSession = {
        debug: {
          async cookies() {
            return [];
          },
        },
        network: {
          async log() {
            logCalls += 1;
            throw new Error("network.log should not be called on warm Castle cache hit");
          },
        },
        async importModule(url: string) {
          importedUrl = url;
          return {
            async call() {
              return null;
            },
            async callAsync() {
              return "ctok";
            },
            async dispose() {},
            async [Symbol.asyncDispose]() {},
          };
        },
        input: { async moveMouse() {} },
        clock: { async advance() {} },
        async eval(fn: string, args: unknown[] = []) {
          const url = typeof args[0] === "string" ? args[0] : "";
          if (fn.includes("https://x.com/?mx=2") || url.includes("?mx=2")) {
            warmedGuest = true;
            return { status: 200 };
          }
          if (url.includes("/guest/activate")) {
            activatedGuest = true;
            return { status: 200, guest_token: "gt-warm-99" };
          }
          if (url.includes("begin_login")) {
            return { status: 400, bodyBase64: btoa("/onboarding/web/errors?stop") };
          }
          return { status: 200, bodyBase64: btoa("/onboarding/web/actions/passkey_one_fa") };
        },
        async exportState() {
          return { cookies: { entries: [] }, storage: {} };
        },
      } as unknown as VirtualSession;

      const tx = {
        moduleUrl: "https://abs.twimg.com/x-web/x-web/assets/tx.js",
        async generate() {
          return "tx-1";
        },
        async generateForUrl() {
          return "tx-1";
        },
        async [Symbol.asyncDispose]() {},
      } as TxIdGenerator;

      const res = await loginWithCastleJetfuel({
        session: warmSession,
        tx,
        username: "tigerman",
        password: "secret",
        timezone: "UTC",
        locale: "en-US",
        cacheDir: dir,
        entryUrl,
        cachedDiscovery: {
          entryUrl,
          bearerToken: bearer,
          guestActivatePath: "/1.1/guest/activate.json",
          castleSdkUrl: "https://abs.twimg.com/x-web/x-web/assets/castle-cached.js",
          castlePublicKey: "pk_cached123",
          jfVersion: "JP-5",
          updatedAt: new Date().toISOString(),
        },
      });

      expect(logCalls).toBe(0);
      expect(warmedGuest).toBe(true);
      expect(activatedGuest).toBe(true);
      expect(importedUrl).toBe("https://abs.twimg.com/x-web/x-web/assets/castle-cached.js");
      expect(res.guestToken).toBe("gt-warm-99");
      expect(typeof createSharedVirtualTransport).toBe("function");

      // Cold discovery persists castleSdkUrl, castlePublicKey, and jfVersion into runtime-discovery.json
      const coldSession = {
        debug: {
          async cookies() {
            return [
              { name: "guest_id", value: "gid-1" },
              { name: "gt", value: "gt-cold-1" },
            ];
          },
        },
        network: {
          async log() {
            return [
              {
                seq: 1,
                url: "https://abs.twimg.com/x-web/x-web/assets/castle-cold.js",
                responseBody:
                  'const enc = new TextEncoder().encode("x"); export default { createRequestToken: async () => "ctok" };',
              },
              {
                seq: 2,
                url: "https://abs.twimg.com/x-web/x-web/assets/startup.js",
                responseBody: `responsive_web_castle_public_key: "pk_cold999", Authorization: "${bearer}", "x-jf-v": "JP-7"`,
              },
            ];
          },
        },
        async importModule() {
          return {
            async call() {
              return null;
            },
            async callAsync() {
              return "ctok";
            },
            async dispose() {},
            async [Symbol.asyncDispose]() {},
          };
        },
        input: { async moveMouse() {} },
        clock: { async advance() {} },
        async eval(_fn: string, args: unknown[] = []) {
          if (!args || args.length === 0) return null;
          const url = typeof args[0] === "string" ? args[0] : "";
          if (url.includes("begin_login")) {
            return { status: 400, bodyBase64: btoa("/onboarding/web/errors?stop") };
          }
          return { status: 200, bodyBase64: btoa("/onboarding/web/actions/passkey_one_fa") };
        },
        async exportState() {
          return { cookies: { entries: [] }, storage: {} };
        },
      } as unknown as VirtualSession;

      await loginWithCastleJetfuel({
        session: coldSession,
        tx,
        username: "tigerman",
        password: "secret",
        timezone: "UTC",
        locale: "en-US",
        cacheDir: dir,
        entryUrl,
      });

      const persisted = loadRuntimeDiscoveryCache(dir, entryUrl);
      expect(persisted?.castleSdkUrl).toBe(
        "https://abs.twimg.com/x-web/x-web/assets/castle-cold.js",
      );
      expect(persisted?.castlePublicKey).toBe("pk_cold999");
      expect(persisted?.jfVersion).toBe("JP-7");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("loginWithCastleJetfuel matches diagnose-login baseline flow and skips /home on wrong password", async () => {
    const requests: { url: string; method: string; body: string | null }[] = [];
    let homeFetched = false;
    let replaceStateCalled = false;

    const passkeyUuid = "4ad22adc-700d-415d-9c09-4b2f76cb3bee";
    const sessionUuid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

    const lp = (s: string): Uint8Array => {
      const encoded = new TextEncoder().encode(s);
      const out = new Uint8Array(1 + encoded.length);
      out[0] = encoded.length;
      out.set(encoded, 1);
      return out;
    };
    const toB64 = (...chunks: Uint8Array[]): string => {
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
      }
      return Buffer.from(out).toString("base64");
    };

    const session = {
      debug: {
        async cookies() {
          return [
            { name: "guest_id", value: "gid-1" },
            { name: "gt", value: "gt-1" },
          ];
        },
      },
      network: {
        async log() {
          return [
            {
              url: "https://abs.twimg.com/x-web/x-web/assets/castle-1.js",
              responseBody:
                'const enc = new TextEncoder().encode("x"); export default { createRequestToken: async () => "ctok" };',
            },
            {
              url: "https://abs.twimg.com/x-web/x-web/assets/startup.js",
              responseBody: `responsive_web_castle_public_key: "pk_test123", Authorization: "Bearer ${"A".repeat(48)}"`,
            },
          ];
        },
      },
      async importModule() {
        return {
          async call() {
            return null;
          },
          async callAsync() {
            return "ctok";
          },
          async dispose() {},
          async [Symbol.asyncDispose]() {},
        };
      },
      input: { async moveMouse() {} },
      clock: { async advance() {}, async sync() {} },
      async eval(fn: string, args: unknown[] = []) {
        if (fn.includes("history.replaceState")) {
          replaceStateCalled = true;
          return null;
        }
        if (fn.includes("https://x.com/home")) {
          homeFetched = true;
          return null;
        }
        if (!args || args.length === 0) return null;
        const url = typeof args[0] === "string" ? args[0] : "";
        const method = typeof args[1] === "string" ? args[1] : "GET";
        const body = typeof args[3] === "string" ? args[3] : null;
        requests.push({ url, method, body });

        if (url === "https://jf.x.com/onboarding/web/landing") {
          return {
            status: 200,
            bodyBase64: toB64(
              lp("/onboarding/web/actions/begin_login"),
              new Uint8Array([0x00]),
              lp("/onboarding/web/actions/passkey_one_fa"),
            ),
          };
        }
        if (url === "https://jf.x.com/onboarding/web/actions/passkey_one_fa") {
          return {
            status: 200,
            bodyBase64: toB64(lp("passkey_session_token"), lp(passkeyUuid)),
          };
        }
        if (url === "https://jf.x.com/onboarding/web/actions/begin_login") {
          return {
            status: 200,
            bodyBase64: toB64(
              lp("/onboarding/web/actions/login_enter_password"),
              lp("session_token"),
              lp(sessionUuid),
              lp("password"),
            ),
          };
        }
        if (url === "https://jf.x.com/onboarding/web/actions/login_enter_password") {
          return {
            status: 200,
            bodyBase64: toB64(
              lp("component"),
              lp("login_enter_password"),
              lp("errors"),
              lp("The password you entered is incorrect."),
              lp("error"),
              lp("password"),
              lp("The password you entered is incorrect."),
            ),
          };
        }
        return { status: 200, bodyBase64: "" };
      },
      async exportState() {
        return { cookies: { entries: [] }, storage: {} };
      },
    } as unknown as VirtualSession;

    const tx = {
      moduleUrl: "https://abs.twimg.com/x-web/x-web/assets/tx.js",
      async generate() {
        return "tx-1";
      },
      async generateForUrl() {
        return "tx-1";
      },
      async [Symbol.asyncDispose]() {},
    } as TxIdGenerator;

    const res = await loginWithCastleJetfuel({
      session,
      tx,
      username: "example_user",
      password: "wrong_password",
      timezone: "UTC",
      locale: "en-US",
    });

    expect(replaceStateCalled).toBe(false);
    expect(homeFetched).toBe(false);
    expect(requests.map((r) => r.url)).toEqual([
      "https://jf.x.com/onboarding/web/landing",
      "https://jf.x.com/onboarding/web/actions/passkey_one_fa",
      "https://jf.x.com/onboarding/web/actions/begin_login",
      "https://jf.x.com/onboarding/web/actions/login_enter_password",
    ]);
    expect(requests[1]?.body).toContain("form_id=landing");
    expect(requests[2]?.body).toContain(`passkey_session_token=${passkeyUuid}`);
    expect(requests[3]?.body).toContain(`session_token=${sessionUuid}`);
    expect(res.ok).toBe(false);
    expect(res.failedStep).toBe("login_enter_password");
    expect(res.error).toContain("The password you entered is incorrect.");
  });

  test("loginWithCastleJetfuel auto-solves prelude_gate via discovered dispatchSignals chunk and surfaces email_otp", async () => {
    const requests: { url: string; body: string | null }[] = [];
    const importedUrls: string[] = [];
    const sessionUuid1 = "11111111-1111-1111-1111-111111111111";
    const sessionUuid2 = "22222222-2222-2222-2222-222222222222";
    const sessionUuid3 = "33333333-3333-3333-3333-333333333333";

    const lp = (s: string): Uint8Array => {
      const encoded = new TextEncoder().encode(s);
      const out = new Uint8Array(1 + encoded.length);
      out[0] = encoded.length;
      out.set(encoded, 1);
      return out;
    };
    const toB64 = (...chunks: Uint8Array[]): string => {
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
      }
      return Buffer.from(out).toString("base64");
    };
    const sep = new Uint8Array([0x00]);

    let authed = false;
    const session = {
      debug: {
        async cookies() {
          return authed
            ? [
                { name: "guest_id", value: "gid-1" },
                { name: "auth_token", value: "auth-ok" },
                { name: "ct0", value: "ct0-ok" },
              ]
            : [
                { name: "guest_id", value: "gid-1" },
                { name: "gt", value: "gt-1" },
              ];
        },
      },
      network: {
        async log() {
          return [
            {
              url: "https://abs.twimg.com/x-web/x-web/assets/castle-1.js",
              responseBody:
                'const enc = new TextEncoder().encode("x"); export default { createRequestToken: async () => "ctok" };',
            },
            {
              url: "https://abs.twimg.com/x-web/x-web/assets/startup.js",
              responseBody:
                `responsive_web_castle_public_key: "pk_test123", Authorization: "Bearer ${"A".repeat(48)}"; ` +
                'const run = () => import("./prelude-abc123.js").then(m => m.dispatchSignals);',
            },
          ];
        },
      },
      async importModule(url: string) {
        importedUrls.push(url);
        return {
          async call() {
            return null;
          },
          async callAsync(name: string, args: unknown[] = []) {
            if (name === "dispatchSignals") {
              expect(args[0]).toBe("sdk_xsRhlDo8aszYizt2cKTmPZhn0O58kyeIKKGG");
              return "01a2a794-0000-0000-0000-000000000000";
            }
            return "ctok";
          },
          async dispose() {},
          async [Symbol.asyncDispose]() {},
        };
      },
      input: { async moveMouse() {} },
      clock: { async advance() {}, async sync() {} },
      async eval(fn: string, args: unknown[] = []) {
        if (fn.includes("https://x.com/home")) return null;
        if (!args || args.length === 0) return null;
        const url = typeof args[0] === "string" ? args[0] : "";
        const body = typeof args[3] === "string" ? args[3] : null;
        requests.push({ url, body });

        if (url === "https://jf.x.com/onboarding/web/landing") {
          return { status: 200, bodyBase64: toB64(lp("/onboarding/web/actions/begin_login")) };
        }
        if (url === "https://jf.x.com/onboarding/web/actions/begin_login") {
          return {
            status: 200,
            bodyBase64: toB64(
              lp("/onboarding/web/actions/login_enter_password"),
              sep,
              lp("session_token"),
              sep,
              lp(sessionUuid1),
              sep,
              lp("password"),
            ),
          };
        }
        if (url === "https://jf.x.com/onboarding/web/actions/login_enter_password") {
          return {
            status: 200,
            bodyBase64: toB64(
              lp("/onboarding/web#/s/prelude_gate/r-1964je"),
              sep,
              lp("/onboarding/web/actions/begin_login_acid"),
              sep,
              lp("prelude_dispatch_id"),
              sep,
              lp("from_prelude_gate"),
              sep,
              lp(`session_token$${sessionUuid2}`),
              sep,
              lp("component"),
              sep,
              lp("prelude_gate"),
              sep,
              lp("sdk_xsRhlDo8aszYizt2cKTmPZhn0O58kyeIKKGG"),
            ),
          };
        }
        if (url === "https://jf.x.com/onboarding/web/actions/begin_login_acid") {
          return {
            status: 200,
            bodyBase64: toB64(
              lp("/onboarding/web#/s/verify_code/r-rktpfq"),
              sep,
              lp("/onboarding/web/actions/finish_login_acid"),
              sep,
              lp("code"),
              sep,
              lp("destination_type"),
              sep,
              lp("email"),
              sep,
              lp(`session_token$${sessionUuid3}`),
              sep,
              lp("We sent a security code to your email"),
            ),
          };
        }
        if (url === "https://jf.x.com/onboarding/web/actions/finish_login_acid") {
          authed = true;
          return {
            status: 200,
            bodyBase64: toB64(lp("component"), sep, lp("login_success"), sep, lp("complete")),
          };
        }
        return { status: 200, bodyBase64: "" };
      },
      async exportState() {
        return { cookies: { entries: [] }, storage: {} };
      },
    } as unknown as VirtualSession;

    const tx = {
      moduleUrl: "https://abs.twimg.com/x-web/x-web/assets/tx.js",
      async generate() {
        return "tx-1";
      },
      async generateForUrl() {
        return "tx-1";
      },
      async [Symbol.asyncDispose]() {},
    } as TxIdGenerator;

    const seenChallenges: string[] = [];
    const res = await loginWithCastleJetfuel({
      session,
      tx,
      username: "example_user",
      password: "good_password",
      timezone: "UTC",
      locale: "en-US",
      onChallenge: async (c) => {
        seenChallenges.push(`${c.kind}:${c.prompt}`);
        return "123456";
      },
    });

    expect(res.ok).toBe(true);
    expect(importedUrls).toContain("https://abs.twimg.com/x-web/x-web/assets/prelude-abc123.js");
    expect(seenChallenges).toEqual(["email_otp:We sent a security code to your email"]);
    expect(requests.map((r) => r.url)).toEqual([
      "https://jf.x.com/onboarding/web/landing",
      "https://jf.x.com/onboarding/web/actions/begin_login",
      "https://jf.x.com/onboarding/web/actions/login_enter_password",
      "https://jf.x.com/onboarding/web/actions/begin_login_acid",
      "https://jf.x.com/onboarding/web/actions/finish_login_acid",
    ]);
    expect(requests[3]?.body).toContain("prelude_dispatch_id=01a2a794-0000-0000-0000-000000000000");
    expect(requests[3]?.body).toContain("from_prelude_gate=true");
    expect(requests[4]?.body).toContain("code=123456");
    expect(requests[4]?.body).toContain(`session_token=${sessionUuid3}`);
  });
});
