import { describe, expect, test } from "bun:test";
import { createTwitterClient } from "../src/client.ts";
import type { XApiCatalog } from "../src/discovery/catalog.ts";
import { decodeJetfuelResponse, resolveCastleSdk } from "../src/runtime/castle.ts";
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
      encodeBinary(["/onboarding/web/actions/arkose_challenge", "Complete verification", "arkose_token"]),
    );
    expect(arkose.challengeKind).toBe("arkose");

    const err = decodeJetfuelResponse(
      encodeBinary(["/onboarding/web/errors?Wrong password"]),
    );
    expect(err.challengeKind).toBe("error");
    expect(err.error).toBe("Wrong password");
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
            request: { method: "GET", url: "https://api.x.com/graphql/har_home_id/HomeTimeline", headers: [] },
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
                            core: { user_results: { result: { rest_id: "12", core: { screen_name: "tigerman", name: "Tiger Man" } } } },
                            legacy: { full_text: "Contract check", favorite_count: 7 },
                            content_disclosure: {
                              advertising_disclosure: { is_paid_promotion: true },
                            },
                          },
                        },
                      },
                    },
                  },
                  { entryId: "cursor-bottom-1", content: { cursorType: "Bottom", value: "NEXT_CURSOR" } },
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

    const client = createTwitterClient({ catalog, transport });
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
            response_body:
              'const k = responsive_web_castle_public_key; const load = () => import("./castle-99a.js");',
          },
        ],
      },
      evalAsync: async (_expr: string, args: unknown[]) => ({
        status: 200,
        body: `const enc = new TextEncoder().encode("x"); export default { createRequestToken: async () => "${String(args[0])}" };`,
      }),
    } as unknown as Parameters<typeof resolveCastleSdk>[0];

    const sdk = await resolveCastleSdk(fakeSession);
    expect(sdk?.url).toBe("https://abs.twimg.com/x-web/x-web/assets/castle-99a.js");
    expect(sdk?.body).toContain("createRequestToken");
  });
});
