import { describe, expect, test } from "bun:test";
import {
  CatalogIndex,
  discoverEntryUrl,
  extractChunkRefs,
  parseRelayOperations,
  parseRestEndpoints,
} from "../src/discovery/catalog/index.ts";

describe("discovery/catalog", () => {
  test("discoverEntryUrl resolves absolute and relative entry bundles", () => {
    const abs = discoverEntryUrl(
      '<script type="module" src="https://abs.twimg.com/x-web/x-web/assets/entry-client-abc123.js"></script>',
    );
    expect(abs).toBe("https://abs.twimg.com/x-web/x-web/assets/entry-client-abc123.js");

    const rel = discoverEntryUrl('<script src="./assets/entry-client-logged-out-9f.js"></script>');
    expect(rel).toBe("https://abs.twimg.com/x-web/x-web/assets/entry-client-logged-out-9f.js");

    const rootAbs = discoverEntryUrl(
      '<script type="module" src="https://abs.twimg.com/x-web/x-web/entry-client-xyz99.js"></script>',
    );
    expect(rootAbs).toBe("https://abs.twimg.com/x-web/x-web/entry-client-xyz99.js");

    const rootRel = discoverEntryUrl('<script src="entry-client.v2.js"></script>');
    expect(rootRel).toBe("https://abs.twimg.com/x-web/x-web/entry-client.v2.js");

    expect(discoverEntryUrl("<html><body>no bundle</body></html>")).toBeNull();
  });

  test("extractChunkRefs gathers assets, absolute URLs, and relative imports", () => {
    const src = `
      import "./peer.js";
      import("../shared/util.js");
      const m = ["assets/a1b2.js", "https://abs.twimg.com/x-web/x-web/assets/c3d4.js"];
    `;
    const refs = extractChunkRefs(src, "assets/nested/main.js");
    expect(refs).toContain("assets/nested/peer.js");
    expect(refs).toContain("assets/shared/util.js");
    expect(refs).toContain("assets/a1b2.js");
    expect(refs).toContain("assets/c3d4.js");
  });

  test("parseRelayOperations extracts ids, kinds, metadata, variables, and providedVariables", () => {
    const chunk = `
      const req = {
        fragment: {
          argumentDefinitions: [
            { kind: "LocalArgument", name: "screenName" },
            { kind: "LocalArgument", name: "count" },
            { kind: "LocalArgument", name: "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider" },
          ],
          name: "UserTweets",
        },
        params: {
          id: "XYZ123",
          metadata: { forcePost: false, asLoggedInAccount: false },
          name: "UserTweets",
          operationKind: "query",
          providedVariables: {
            __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: fn,
            __relay_internal__pv__replydownvoteenabledrelayprovider: fn2,
          },
        },
      };
    `;
    const ops = parseRelayOperations(chunk, "assets/users.js");
    expect(ops).toHaveLength(1);
    const op = ops[0];
    expect(op?.name).toBe("UserTweets");
    expect(op?.id).toBe("XYZ123");
    expect(op?.kind).toBe("query");
    expect(op?.request.method).toBe("GET");
    expect(op?.variables).toEqual(["count", "screenName"]);
    expect(op?.providedVariables).toEqual([
      "__relay_internal__pv__replydownvoteenabledrelayprovider",
      "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider",
    ]);
  });

  test("parseRestEndpoints extracts /1.1 and /2 paths and nearby HTTP method", () => {
    const src = `
      fetch("/1.1/friendships/create.json", { method: "POST" });
      fetch("/1.1/account/settings.json", { method: "GET" });
    `;
    const eps = parseRestEndpoints(src, "assets/rest.js");
    expect(eps).toHaveLength(2);
    expect(eps.find((e) => e.path === "/1.1/friendships/create.json")?.request.method).toBe("POST");
    expect(eps.find((e) => e.path === "/1.1/account/settings.json")?.request.method).toBe("GET");
  });

  test("CatalogIndex supports aliases, search, and suggestions on missing ops", () => {
    const index = new CatalogIndex({
      generatedAt: "2026-12-20T00:00:00.000Z",
      origin: "https://x.com",
      build: "test-build",
      entry: null,
      graphql: {
        endpoint: "https://api.x.com/graphql",
        operations: [
          {
            name: "FavoriteTweet",
            id: "fav1",
            kind: "mutation",
            url: "https://api.x.com/graphql/fav1/FavoriteTweet",
            chunk: "assets/fav.js",
            metadata: {
              forcePost: false,
              keepalive: false,
              asLoggedInAccount: false,
              getSendVariables: false,
              headers: {},
            },
            request: {
              method: "POST",
              url: "https://api.x.com/graphql/fav1/FavoriteTweet",
              headers: [],
            },
          },
        ],
      },
      rest: [
        {
          path: "/1.1/friendships/create.json",
          url: "https://api.x.com/1.1/friendships/create.json",
          templated: false,
          chunk: "assets/f.js",
          request: {
            method: "POST",
            url: "https://api.x.com/1.1/friendships/create.json",
            headers: [],
          },
        },
      ],
    });

    expect(index.getOperation(["MissingOp", "FavoriteTweet"])?.id).toBe("fav1");
    expect(index.search("favorite").graphql).toHaveLength(1);
    expect(index.search("friendships").rest).toHaveLength(1);
    expect(() => index.requireOperation("FavoriteMissing")).toThrow(/FavoriteTweet|not found/i);
  });
});
