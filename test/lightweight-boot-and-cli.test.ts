import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import {
  loadLatestRuntimeDiscoveryCache,
  saveRuntimeDiscoveryCache,
} from "../src/runtime/adaptive/index.ts";
import { extractLightweightBootHtml } from "../src/runtime/session.ts";

describe("lightweight saved-session boot", () => {
  test("extractLightweightBootHtml strips scripts and keeps verification meta + anim SVGs", () => {
    const html = `<!doctype html><html><head>
      <meta content="abc123verify==" name="twitter-site-verification" />
      <link rel="modulepreload" href="https://abs.twimg.com/x-web/x-web/assets/entry-client-deadbeef.js" />
      <script src="https://abs.twimg.com/x-web/x-web/assets/startup-huge.js"></script>
    </head><body>
      <svg id="loading-x-anim-0"><path d="M0 0"/></svg>
      <svg id="loading-x-anim-1"><path d="M1 1"/></svg>
      <svg id="loading-x-anim-0"><path d="M9 9"/></svg>
    </body></html>`;

    const res = extractLightweightBootHtml(html, "https://x.com");
    expect(res.entryUrl).toBe(
      "https://abs.twimg.com/x-web/x-web/assets/entry-client-deadbeef.js",
    );
    expect(res.verificationMeta).toBe("abc123verify==");
    expect(res.animSvgs).toHaveLength(2);
    expect(res.minimalHtml).not.toBeNull();
    expect(res.minimalHtml!).toContain('name="twitter-site-verification"');
    expect(res.minimalHtml!).toContain('content="abc123verify=="');
    expect(res.minimalHtml!).toContain('id="loading-x-anim-0"');
    expect(res.minimalHtml!).toContain('id="loading-x-anim-1"');
    expect(res.minimalHtml!).not.toContain("<script");
  });

  test("extractLightweightBootHtml returns null minimalHtml when SVGs or meta are absent", () => {
    const html = `<!doctype html><html><head><meta name="twitter-site-verification" content="onlymeta"></head><body></body></html>`;
    const res = extractLightweightBootHtml(html, "https://x.com");
    expect(res.verificationMeta).toBe("onlymeta");
    expect(res.animSvgs).toHaveLength(0);
    expect(res.minimalHtml).toBeNull();
  });

  test("loadLatestRuntimeDiscoveryCache reads persisted warm discovery without entryUrl", () => {
    const dir = mkdtempSync(join(tmpdir(), "twitter-discovery-test-"));
    try {
      expect(loadLatestRuntimeDiscoveryCache(dir)).toBeNull();
      saveRuntimeDiscoveryCache(dir, {
        entryUrl: "https://abs.twimg.com/x-web/x-web/assets/entry-client-1234.js",
        txModuleUrl: "https://abs.twimg.com/x-web/x-web/assets/ondemand.s.abcd.js",
        bearerToken: "Bearer AAAAAAAAAAAAAAAAAAAAtesttoken",
        guestActivatePath: "/1.1/guest/activate.json",
      });
      const loaded = loadLatestRuntimeDiscoveryCache(dir);
      expect(loaded?.entryUrl).toBe(
        "https://abs.twimg.com/x-web/x-web/assets/entry-client-1234.js",
      );
      expect(loaded?.txModuleUrl).toBe(
        "https://abs.twimg.com/x-web/x-web/assets/ondemand.s.abcd.js",
      );
      expect(loaded?.bearerToken).toBe("Bearer AAAAAAAAAAAAAAAAAAAAtesttoken");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("twitter CLI catalog commands", () => {
  test("catalog status, find, and show work offline against a cache dir", () => {
    const dir = mkdtempSync(join(tmpdir(), "twitter-cli-test-"));
    const cliPath = resolve(import.meta.dir, "../src/cli/index.ts");
    try {
      const sampleCatalog = {
        generatedAt: new Date().toISOString(),
        origin: "https://x.com",
        build: "test-build",
        entry: "https://abs.twimg.com/x-web/x-web/assets/entry-client-test.js",
        graphql: {
          endpoint: "https://api.x.com/graphql",
          operations: [
            {
              id: "sUuqkmiut_Gy0VhiipdyZw",
              name: "viewerQuery",
              kind: "query",
              url: "https://api.x.com/graphql/sUuqkmiut_Gy0VhiipdyZw/viewerQuery",
              chunk: "main.js",
              request: { method: "GET" },
              metadata: { headers: {} },
              requiredArguments: [],
              providedVariables: ["__relay_internal__pv__isLoggedIn"],
            },
          ],
        },
        rest: [{ path: "/1.1/guest/activate.json", url: "https://api.x.com/1.1/guest/activate.json", templated: false, chunk: "main.js", request: { method: "POST" } }],
      };
      writeFileSync(join(dir, "x-apis.json"), JSON.stringify(sampleCatalog, null, 2));
      saveRuntimeDiscoveryCache(dir, {
        entryUrl: sampleCatalog.entry,
        txModuleUrl: "https://abs.twimg.com/x-web/x-web/assets/ondemand.s.test.js",
        bearerToken: "Bearer test",
        guestActivatePath: "/1.1/guest/activate.json",
      });

      const statusRes = spawnSync(
        process.execPath,
        ["run", cliPath, "catalog", "status", "--cache-dir", dir, "--json"],
        { encoding: "utf8" },
      );
      expect(statusRes.status).toBe(0);
      const parsedStatus = JSON.parse(statusRes.stdout);
      expect(parsedStatus.catalog.fresh).toBe(true);
      expect(parsedStatus.catalog.graphqlCount).toBe(1);
      expect(parsedStatus.runtimeDiscovery.warm).toBe(true);

      const findRes = spawnSync(
        process.execPath,
        ["run", cliPath, "catalog", "find", "viewer", "--cache-dir", dir, "--json"],
        { encoding: "utf8" },
      );
      expect(findRes.status).toBe(0);
      const parsedFind = JSON.parse(findRes.stdout);
      expect(parsedFind.graphql).toHaveLength(1);
      expect(parsedFind.graphql[0].name).toBe("viewerQuery");

      const showRes = spawnSync(
        process.execPath,
        ["run", cliPath, "catalog", "show", "viewerQuery", "--cache-dir", dir, "--json"],
        { encoding: "utf8" },
      );
      expect(showRes.status).toBe(0);
      const parsedShow = JSON.parse(showRes.stdout);
      expect(parsedShow.id).toBe("sUuqkmiut_Gy0VhiipdyZw");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
