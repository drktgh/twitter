import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSync } from "oxc-parser";
import { createTwitterClient } from "../src/client.ts";
import {
  loadCatalogFile,
  parseRestEndpoints,
  type XApiCatalog,
} from "../src/discovery/catalog/index.ts";
import { generateCatalogTypes, generateCatalogTypesToFile } from "../src/discovery/codegen.ts";
import { resolveClientIdentity } from "../src/runtime/identities.ts";

const LIVE_CATALOG = "/home/drktgh/github/drktgh/virtual/apps/com/x/www/.cache/x-apis.json";

describe("Milestone 6 multi-method crawler, identities & codegen", () => {
  test("parseRestEndpoints preserves multi-method requests[] and multi-host surfaces", () => {
    const src = `
      fetch("/1.1/account/settings.json", { method: "GET" });
      fetch("/1.1/account/settings.json", { method: "POST" });
      fetch("https://upload.x.com/i/media/upload2.json", { method: "POST" });
      fetch("https://jf.x.com/onboarding/web/actions/begin_login", { method: "POST" });
      fetch("/fleets/v1/fleetline", { method: "GET" });
      fetch("https://proxsee.pscp.tv/api/v1/audiospace/metadata", { method: "GET" });
    `;
    const eps = parseRestEndpoints(src, "assets/multi-rest.js");

    const settings = eps.find((e) => e.path === "/1.1/account/settings.json");
    expect(settings?.requests?.map((r) => r.method).sort()).toEqual(["GET", "POST"]);

    expect(eps.find((e) => e.path === "/i/media/upload2.json")?.url).toBe(
      "https://upload.x.com/i/media/upload2.json",
    );
    expect(eps.find((e) => e.path === "/onboarding/web/actions/begin_login")?.url).toBe(
      "https://jf.x.com/onboarding/web/actions/begin_login",
    );
    expect(eps.find((e) => e.path === "/fleets/v1/fleetline")).toBeTruthy();
    expect(eps.find((e) => e.path === "/api/v1/audiospace/metadata")?.url).toBe(
      "https://proxsee.pscp.tv/api/v1/audiospace/metadata",
    );
  });

  test("resolveClientIdentity and client.capabilities report accurate profiles", () => {
    expect(resolveClientIdentity("web").origin).toBe("https://x.com");
    expect(resolveClientIdentity("mobile-web").origin).toBe("https://mobile.x.com");
    expect(resolveClientIdentity("x-pro").origin).toBe("https://pro.x.com");

    const client = createTwitterClient({
      identity: "mobile-web",
      tlsProfile: "boringssl-ja4",
      transport: {
        isAuthenticated: false,
        async request(req) {
          return { ok: true, status: 200, url: req.url, headers: {}, text: "{}", json: {} };
        },
      },
    });
    const caps = client.capabilities();
    expect(caps.identity).toBe("mobile-web");
    expect(caps.origin).toBe("https://mobile.x.com");
    expect(caps.tlsBackend).toBe("custom-transport");
    expect(caps.streaming).toEqual({ ndjson: true, sse: true, websocket: true });
  });

  test("generateCatalogTypes emits valid strict TypeScript for fragments, ops, providers, and Valibot REST", () => {
    const sample: XApiCatalog = {
      generatedAt: "2026-12-20T00:00:00.000Z",
      origin: "https://x.com",
      build: "test-build",
      entry: null,
      providers: {
        __relay_internal__pv__example: { kind: "viewer_logged_in" },
      },
      graphql: {
        endpoint: "https://api.x.com/graphql",
        fragments: {
          UserCore_user: {
            type: "User",
            fields: {
              rest_id: "scalar",
              screen_name: "scalar",
            },
          },
        },
        operations: [
          {
            name: "UserByScreenName",
            id: "abc",
            kind: "query",
            url: "https://api.x.com/graphql/abc/UserByScreenName",
            chunk: "assets/u.js",
            metadata: {
              forcePost: false,
              keepalive: false,
              asLoggedInAccount: false,
              getSendVariables: false,
              headers: {},
            },
            request: {
              method: "GET",
              url: "https://api.x.com/graphql/abc/UserByScreenName",
              headers: [],
            },
            variables: ["screenName"],
            response: {
              type: "Query",
              fields: {
                user_result_by_screen_name: {
                  type: "UserResults",
                  plural: false,
                  fields: {
                    result: {
                      type: null,
                      plural: false,
                      fields: { "...": ["UserCore_user"] },
                    },
                  },
                },
              },
            },
          },
        ],
      },
      rest: [
        {
          path: "/1.1/account/backup_code.json",
          url: "https://api.x.com/1.1/account/backup_code.json",
          templated: false,
          chunk: "assets/a.js",
          request: {
            method: "GET",
            url: "https://api.x.com/1.1/account/backup_code.json",
            headers: [],
          },
          response: {
            type: "object",
            fields: {
              codes: { type: "nullish", wrapped: { type: "array", item: { type: "string" } } },
            },
          },
        },
      ],
    };

    const code = generateCatalogTypes(sample);
    expect(code).toContain('export type GraphQLOperationName = "UserByScreenName";');
    expect(code).toContain('Partial<GraphQLFragments["UserCore_user"]>');
    expect(code).toContain("readonly codes: (readonly (string)[]) | null | undefined");
    expect(code).not.toMatch(/:\s*any\b|\bas\s+any\b/);
    const parsed = parseSync("sample.d.ts", code, { sourceType: "module" });
    expect(parsed.errors.length).toBe(0);
  });

  test.skipIf(!existsSync(LIVE_CATALOG))(
    "generates parseable, any-free TypeScript declarations for full live x-apis.json",
    () => {
      const live = loadCatalogFile(LIVE_CATALOG);
      expect(live).not.toBeNull();
      if (!live) return;

      const dir = mkdtempSync(join(tmpdir(), "twitter-codegen-"));
      try {
        const outPath = join(dir, "x-catalog.d.ts");
        generateCatalogTypesToFile(live, outPath);
        const generated = readFileSync(outPath, "utf8");
        expect(generated).toContain("export interface GraphQLFragments");
        expect(generated).toContain("export interface GraphQLResponseMap");
        expect(generated).toContain("export interface RestResponseMap");
        expect(generated).not.toMatch(/:\s*any\b|\bas\s+any\b/);
        const parsed = parseSync("x-catalog.d.ts", generated, { sourceType: "module" });
        expect(parsed.errors.length).toBe(0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    30_000,
  );
});
