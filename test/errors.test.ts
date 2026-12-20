import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  TwitterApiError,
  TwitterClient,
  XErrorCode,
  extractErrorCodesFromSource,
  getXErrorName,
  type BounceInfo,
  type TransportRequest,
  type TwitterTransport,
  type XApiCatalog,
} from "../src/index.ts";

const STARTUP_CACHE =
  "/home/drktgh/github/drktgh/virtual/apps/com/x/www/.cache/api-bundles/assets/startup-cf99aa928033f.js";

const mockCatalog: XApiCatalog = {
  generatedAt: new Date().toISOString(),
  origin: "https://x.com",
  build: "test",
  entry: null,
  graphql: {
    endpoint: "https://api.x.com/graphql",
    operations: [
      {
        name: "SensitiveMutation",
        id: "id_sensitive",
        kind: "mutation",
        url: "https://api.x.com/graphql/id_sensitive/SensitiveMutation",
        chunk: "assets/test.js",
        metadata: {
          forcePost: true,
          keepalive: false,
          asLoggedInAccount: false,
          getSendVariables: false,
          headers: {},
        },
        request: { method: "POST", url: "", headers: [] },
      },
    ],
  },
  rest: [],
};

describe("error-codes: 498-code taxonomy & live extraction", () => {
  test("canonical key codes map cleanly", () => {
    expect(XErrorCode.AccessDeniedByBouncer).toBe(326);
    expect(XErrorCode.PasswordVerificationRequired).toBe(410);
    expect(XErrorCode.ContributionNotPermitted).toBe(90);
    expect(XErrorCode.ReadOnlyTokenAuthenticationNotAllowed).toBe(445);
    expect(XErrorCode.DailyPostLimitExceeded).toBe(501);
    expect(getXErrorName(326)).toBe("AccessDeniedByBouncer");
    expect(getXErrorName(410)).toBe("PasswordVerificationRequired");
    expect(getXErrorName(485)).toBe("ConversationHasBeenUpgradedToXchat");
  });

  test("extractErrorCodesFromSource extracts all codes from live cached startup bundle", () => {
    if (!existsSync(STARTUP_CACHE)) return;
    const src = readFileSync(STARTUP_CACHE, "utf8");
    const extracted = extractErrorCodesFromSource(src);
    expect(Object.keys(extracted).length).toBeGreaterThanOrEqual(490);
    expect(extracted.AccessDeniedByBouncer).toBe(326);
    expect(extracted.PasswordVerificationRequired).toBe(410);
    expect(extracted.ContributionNotPermitted).toBe(90);
  });

  test("TwitterApiError exposes structured standing/auth/bounce/edit getters", () => {
    const bounce = new TwitterApiError("bounced", {
      status: 403,
      url: "https://api.x.com/graphql/x/y",
      errors: [
        {
          message: "Locked",
          code: 326,
          bounceLocation: "/i/bouncer/static?view=teams_contributee_bounced",
          bounceNotSuppressible: true,
        },
      ],
    });
    expect(bounce.isBounced).toBe(true);
    expect(bounce.bounceLocation).toBe("/i/delegate/not-supported?reason=locked");
    expect(bounce.bounceNotSuppressible).toBe(true);
    expect(bounce.primaryCode).toBe(326);
    expect(bounce.errorName).toBe("AccessDeniedByBouncer");

    const auth = new TwitterApiError("bad token", {
      status: 401,
      url: "https://api.x.com/1.1/test.json",
      errors: [{ message: "Bad token", code: 89 }],
    });
    expect(auth.requiresLogout).toBe(true);
    expect(auth.isFatalAuth).toBe(true);

    const editErr = new TwitterApiError("too late", {
      status: 403,
      url: "https://api.x.com/graphql/x/y",
      errors: [{ message: "Too late", code: 275 }],
    });
    expect(editErr.isEditIneligible).toBe(true);

    const clientValidation = new TwitterApiError("bad req", {
      status: 400,
      url: "https://api.x.com/graphql/x/y",
      errors: [{ message: "bad", source: "Client", kind: "Validation" }],
    });
    expect(clientValidation.isClientValidationError).toBe(true);
  });
});

describe("client hooks: 410 password auto-elevate & 326 bounce notification", () => {
  test("410 triggers onPasswordRequired -> elevate() -> retry once", async () => {
    const calls: TransportRequest[] = [];
    let sensitiveAttempts = 0;
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req) {
        calls.push(req);
        if (req.url.includes("verify_password.json")) {
          return {
            ok: true,
            status: 200,
            url: req.url,
            headers: {},
            text: "",
            json: { status: "ok" },
          };
        }
        sensitiveAttempts += 1;
        if (sensitiveAttempts === 1) {
          return {
            ok: false,
            status: 403,
            url: req.url,
            headers: {},
            text: "",
            json: { errors: [{ message: "Verify password", extensions: { code: 410 } }] },
          };
        }
        return {
          ok: true,
          status: 200,
          url: req.url,
          headers: {},
          text: "",
          json: { data: { ok: true } },
        };
      },
    };

    const client = new TwitterClient({
      transport,
      catalog: mockCatalog,
      onPasswordRequired: () => "secret-pass",
    });

    const result = await client.graphql("SensitiveMutation");
    expect(result).toEqual({ data: { ok: true } });
    expect(calls.some((c) => c.url.includes("verify_password.json"))).toBe(true);
    expect(sensitiveAttempts).toBe(2);
  });

  test("326 invokes onBounce unless deferBounceCheck is true", async () => {
    const bounces: BounceInfo[] = [];
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req) {
        return {
          ok: false,
          status: 403,
          url: req.url,
          headers: {},
          text: "",
          json: {
            errors: [
              {
                message: "Bounced",
                extensions: {
                  code: 326,
                  bounce: { bounce_location: "/account/access", bounce_not_suppressible: false },
                },
              },
            ],
          },
        };
      },
    };

    const client = new TwitterClient({
      transport,
      catalog: mockCatalog,
      onBounce: (info) => {
        bounces.push(info);
      },
    });

    await expect(client.graphql("SensitiveMutation", { deferBounceCheck: true })).rejects.toThrow();
    expect(bounces).toHaveLength(0);

    await expect(client.graphql("SensitiveMutation")).rejects.toThrow();
    expect(bounces).toHaveLength(1);
    expect(bounces[0]?.location).toBe("/account/access");
  });
});
