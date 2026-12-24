import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import type { VirtualSession } from "@drktgh/virtual";
import {
  deriveAssetBase,
  discoverEntryFromSession,
  discoverEntryUrl,
  extractChunkRefs,
  isStartupBundleSource,
} from "../src/discovery/catalog/index.ts";
import {
  captureNetworkSnapshot,
  detectEntryUrlFromSnapshot,
  extractModuleSpecifiersFromAst,
  loadRuntimeDiscoveryCache,
  refreshNetworkSnapshot,
  saveRuntimeDiscoveryCache,
  resolveWithStrategies,
  rewriteDefaultExportToGlobal,
  type AdaptiveDiagnostic,
} from "../src/runtime/adaptive/index.ts";
import { importCastleHandle, resolveCastleSdk } from "../src/runtime/castle.ts";
import { createTxIdGenerator, discoverTxIdModuleUrl } from "../src/runtime/tx-id.ts";
import { syncClockAligned, VirtualRuntime } from "../src/runtime/session.ts";

describe("adaptable runtime & AST-first discovery", () => {
  test("resolveWithStrategies emits degradation diagnostics when a fallback rescues resolution", async () => {
    const diagnostics: AdaptiveDiagnostic[] = [];
    const res = await resolveWithStrategies<string>(
      "testCapability",
      [
        {
          name: "primary",
          async tryResolve() {
            return null;
          },
        },
        {
          name: "secondary",
          async tryResolve() {
            throw new Error("boom");
          },
        },
        {
          name: "fallback",
          async tryResolve() {
            return "ok";
          },
        },
      ],
      { onDiagnostic: (d) => diagnostics.push(d) },
    );

    expect(res.value).toBe("ok");
    expect(res.strategy).toBe("fallback");
    expect(res.degraded).toBe(true);
    expect(res.failedStrategies).toEqual([
      { name: "primary", reason: "returned null" },
      { name: "secondary", reason: "boom" },
    ]);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]?.succeededStrategy).toBe("fallback");
  });

  test("extractChunkRefs handles root-level chunks, assets/ chunks, __vitePreload, and blocks traversal", () => {
    const rootEntry = `
      import { a } from "./startup-B3k_x9Z.js";
      export { b } from "./shared-01.js";
      const load = () => __vitePreload(() => import("./castle-lazy_9.js"), []);
      const bad = () => import("../escape.js");
      const asset = "assets/timeline-ff00.js";
    `;
    expect(extractChunkRefs(rootEntry, "entry-client-abc.js")).toEqual([
      "assets/timeline-ff00.js",
      "castle-lazy_9.js",
      "shared-01.js",
      "startup-B3k_x9Z.js",
    ]);

    const nestedChunk = `
      import "./sibling.js";
      import "../root-shared.js";
    `;
    expect(extractChunkRefs(nestedChunk, "assets/entry-client-abc.js")).toEqual([
      "assets/sibling.js",
      "root-shared.js",
    ]);
  });

  test("discoverEntryUrl and deriveAssetBase adapt to custom CDN/versioned paths and modulepreload", () => {
    const htmlV2 = `<link rel="modulepreload" href="https://cdn.x.com/x-web/v2/entry-client-99z.js">`;
    const entry = discoverEntryUrl(htmlV2);
    if (!entry) throw new Error("expected discovered entry URL");
    expect(entry).toBe("https://cdn.x.com/x-web/v2/entry-client-99z.js");
    expect(deriveAssetBase(entry)).toBe("https://cdn.x.com/x-web/v2/");

    expect(deriveAssetBase("https://abs.twimg.com/x-web/x-web/assets/entry-client-123.js")).toBe(
      "https://abs.twimg.com/x-web/x-web/",
    );
    expect(deriveAssetBase("https://abs.twimg.com/x-web/x-web/entry-client-123.js")).toBe(
      "https://abs.twimg.com/x-web/x-web/",
    );
  });

  test("isStartupBundleSource identifies startup chunks by content even if renamed", () => {
    expect(
      isStartupBundleSource(
        `const cfg = { featureSwitch: { responsive_web_castle_public_key: "pk_123" } };`,
      ),
    ).toBe(true);
    expect(
      isStartupBundleSource(
        `const errs = { BAD_AUTHENTICATION_DATA: 215, RATE_LIMIT_EXCEEDED: 88 };`,
      ),
    ).toBe(true);
    expect(isStartupBundleSource(`export const hello = "world";`)).toBe(false);
  });

  test("discoverEntryFromSession falls back cleanly from DOM to network log", async () => {
    const session = {
      async eval() {
        return null;
      },
      network: {
        async log() {
          return [
            { url: "https://x.com/", responseBody: "<html/>" },
            { url: "https://abs.twimg.com/x-web/x-web/entry-client-live99.js", responseBody: "" },
          ];
        },
      },
    } as unknown as VirtualSession;

    expect(await discoverEntryFromSession(session)).toBe(
      "https://abs.twimg.com/x-web/x-web/entry-client-live99.js",
    );
  });

  test("discoverTxIdModuleUrl handles adaptive stack, async/await import, and __vitePreload", async () => {
    // Tier 1: adaptive stack capture
    const stackSession = {
      async eval() {
        return {
          bearerToken: null,
          txIdScriptUrls: ["https://abs.twimg.com/x-web/v2/ondemand-tx-99.js"],
          castleScriptUrls: [],
          verificationMetaContent: null,
          animSvgs: [],
        };
      },
      network: {
        async log() {
          return [
            {
              url: "https://abs.twimg.com/x-web/v2/ondemand-tx-99.js",
              responseBody: 'document.querySelector("meta[name=twitter-site-verification]")',
            },
          ];
        },
      },
    } as unknown as VirtualSession;
    expect(await discoverTxIdModuleUrl(stackSession)).toBe(
      "https://abs.twimg.com/x-web/v2/ondemand-tx-99.js",
    );

    // Tier 3: AST dynamic import inside __vitePreload + async/await (breaks legacy regex)
    const diagnostics: AdaptiveDiagnostic[] = [];
    const astSession = {
      async eval() {
        return null;
      },
      network: {
        async findScript() {
          return null;
        },
        async grep() {
          return [];
        },
        async log() {
          return [
            {
              url: "https://abs.twimg.com/x-web/x-web/startup-Z9a.js",
              responseBody: `
                async function getTxHeader() {
                  const mod = await __vitePreload(() => import("./tx-gen-v3.js"), []);
                  return { "x-client-transaction-id": await mod.default()() };
                }
              `,
            },
          ];
        },
      },
    } as unknown as VirtualSession;

    expect(
      await discoverTxIdModuleUrl(astSession, { onDiagnostic: (d) => diagnostics.push(d) }),
    ).toBe("https://abs.twimg.com/x-web/x-web/tx-gen-v3.js");
    expect(diagnostics[0]?.succeededStrategy).toBe("ast-dynamic-import");
  });

  test("rewriteDefaultExportToGlobal handles both export default and export { x as default }", () => {
    const esmNamed = `const a = { createRequestToken: () => "tok" }; export { a as default };`;
    const rewrittenNamed = rewriteDefaultExportToGlobal(esmNamed, "__castleSdk");
    expect(rewrittenNamed).toContain("window.__castleSdk=a;");
    expect(rewrittenNamed).not.toContain("export");

    const esmDefault = `const x = 1; export default { createRequestToken: () => "tok" };`;
    const rewrittenDefault = rewriteDefaultExportToGlobal(esmDefault, "__castleSdk");
    expect(rewrittenDefault).toContain("window.__castleSdk=({ createRequestToken");
    expect(rewrittenDefault).not.toContain("export default");
  });

  test("resolveCastleSdk and importCastleHandle work with __vitePreload and export { x as default }", async () => {
    const castleBody =
      'const c={createRequestToken:()=>"tok",e:()=>new TextEncoder().encode("x")};export{c as default};';
    let loadedScript = "";

    const session = {
      async eval(_fn: string, args: unknown[]) {
        if (args[0] === "https://abs.twimg.com/x-web/x-web/castle-v3.js") {
          return { status: 200, body: castleBody };
        }
        return { status: 404, body: "" };
      },
      async importModule() {
        throw new Error("module not cached");
      },
      async loadScript(code: string) {
        loadedScript = code;
      },
      async handle(expr: string) {
        return { expr };
      },
      network: {
        async findScript() {
          return null;
        },
        async log() {
          return [
            {
              url: "https://abs.twimg.com/x-web/x-web/startup-dynamic-B9.js",
              responseBody: `
                async function initCastle(flags) {
                  const pk = flags.responsive_web_castle_public_key;
                  const sdk = await __vitePreload(() => import("./castle-v3.js"), []);
                  return sdk.default.configure({ pk });
                }
              `,
            },
          ];
        },
      },
    } as unknown as VirtualSession;

    const resolved = await resolveCastleSdk(session);
    if (!resolved) throw new Error("expected resolved Castle SDK");
    expect(resolved.url).toBe("https://abs.twimg.com/x-web/x-web/castle-v3.js");

    const handle = await importCastleHandle(session, resolved.url, resolved.body);
    expect(loadedScript).toContain("window.__castleSdk=c;");
    expect(handle).toEqual({ expr: "window.__castleSdk" } as never);
  });

  test("extractModuleSpecifiersFromAst parses static, re-export, and dynamic imports", () => {
    const specs = extractModuleSpecifiersFromAst(`
      import a from "./a.js";
      export * from "./b.js";
      const c = () => import("./c.js");
      const d = () => import(\`./d.js\`);
    `);
    expect(specs.staticImports).toEqual(["./a.js", "./b.js"]);
    expect(specs.dynamicImports).toEqual(["./c.js", "./d.js"]);
  });
  test("captureNetworkSnapshot invokes session.network.log() only once across multiple searches", async () => {
    let logCalls = 0;
    const session = {
      async eval() {
        return null;
      },
      network: {
        async log() {
          logCalls += 1;
          return [
            {
              url: "https://abs.twimg.com/x-web/x-web/startup-1.js",
              responseBody:
                'const x=()=>import("./tx-9.js").then(e=>e.default()); const h={"Authorization":"Bearer ' +
                "A".repeat(48) +
                '"};',
            },
          ];
        },
        async grep() {
          throw new Error("should not call remote grep when snapshot has entries");
        },
        async findScript() {
          throw new Error("should not call remote findScript when snapshot has entries");
        },
      },
    } as unknown as VirtualSession;

    const snapshot = await captureNetworkSnapshot(session);
    const txUrl = await discoverTxIdModuleUrl(session, { snapshot });
    const bearerHits = await snapshot.grep(
      /Authorization["':=\s]+(Bearer\s+[A-Za-z0-9%_=-]{40,})/i,
    );
    expect(txUrl).toBe("https://abs.twimg.com/x-web/x-web/tx-9.js");
    expect(bearerHits).toHaveLength(1);
    expect(logCalls).toBe(1);
  });

  test("VirtualRuntime.settleHydration waits for DOM/stylesheet stability and exits early", async () => {
    let ticks = 0;
    let timerRuns = 0;
    const session = {
      clock: {
        async runAllTimers() {
          timerRuns += 1;
        },
        async advance(ms: number) {
          expect(ms).toBe(350);
          ticks += 1;
        },
      },
      async eval() {
        return "3:2:42:100:5000";
      },
    } as unknown as VirtualSession;

    const rt = new VirtualRuntime({
      browser: "chrome-desktop",
      locale: "en-GB",
      timezone: "UTC",
      timeoutMs: 5000,
    });
    await rt.settleHydration(session, 12);
    expect(ticks).toBe(3);
    expect(timerRuns).toBe(0);
  });

  test("build-hash RuntimeDiscoveryCache hits on matching entryUrl and auto-invalidates on deploy", () => {
    const dir = mkdtempSync(join(tmpdir(), "twitter-rt-cache-"));
    try {
      const entryV1 = "https://abs.twimg.com/x-web/x-web/entry-client-v1.js";
      const entryV2 = "https://abs.twimg.com/x-web/x-web/entry-client-v2.js";

      saveRuntimeDiscoveryCache(dir, {
        entryUrl: entryV1,
        txModuleUrl: "https://abs.twimg.com/x-web/x-web/tx-v1.js",
        bearerToken: "Bearer " + "B".repeat(48),
      });

      const hit = loadRuntimeDiscoveryCache(dir, entryV1);
      expect(hit?.txModuleUrl).toBe("https://abs.twimg.com/x-web/x-web/tx-v1.js");
      expect(hit?.bearerToken).toContain("Bearer ");

      // Auto-invalidates when X deploys a new entry-client hash
      expect(loadRuntimeDiscoveryCache(dir, entryV2)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("createTxIdGenerator uses cachedModuleUrl fast-path and skips scanning on hit", async () => {
    let importedUrl = "";
    const session = {
      async eval(expr: string) {
        if (expr.includes("twitter-site-verification")) return true;
        if (expr.includes("loading-x-anim-")) return 4;
        return null;
      },
      async importModule(url: string) {
        importedUrl = url;
        return {
          async callAsync() {
            return "tx-token-123";
          },
          async dispose() {},
        };
      },
      network: {
        async log() {
          return [
            { url: "https://abs.twimg.com/x-web/x-web/entry-client-v1.js", responseBody: "" },
          ];
        },
        async grep() {
          throw new Error("should not grep when cachedModuleUrl succeeds");
        },
      },
    } as unknown as VirtualSession;

    const snap = await captureNetworkSnapshot(session);
    expect(detectEntryUrlFromSnapshot(snap)).toBe(
      "https://abs.twimg.com/x-web/x-web/entry-client-v1.js",
    );

    await using tx = await createTxIdGenerator(session, {
      snapshot: snap,
      cachedModuleUrl: "https://abs.twimg.com/x-web/x-web/tx-cached.js",
    });
    expect(importedUrl).toBe("https://abs.twimg.com/x-web/x-web/tx-cached.js");
    expect(tx.moduleUrl).toBe("https://abs.twimg.com/x-web/x-web/tx-cached.js");
    expect(await tx.generate("/", "GET")).toBe("tx-token-123");
  });

  test("refreshNetworkSnapshot fetches only delta entries via sinceSeq and preserves prior entries", async () => {
    const seenFilters: unknown[] = [];
    const session = {
      network: {
        async log(filter?: { sinceSeq?: number }) {
          seenFilters.push(filter);
          if (!filter?.sinceSeq) {
            return [
              { seq: 1, url: "https://x.com/", responseBody: "<html>boot</html>" },
              { seq: 5, url: "https://abs.twimg.com/entry-client-1.js", responseBody: "entry" },
            ];
          }
          return [{ seq: 8, url: "https://abs.twimg.com/castle-1.js", responseBody: "castle" }];
        },
      },
    } as unknown as VirtualSession;

    const first = await captureNetworkSnapshot(session);
    expect(first.maxSeq).toBe(5);
    expect(first.entries).toHaveLength(2);

    const refreshed = await refreshNetworkSnapshot(session, first);
    expect(seenFilters[1]).toEqual({ sinceSeq: 5 });
    expect(refreshed.maxSeq).toBe(8);
    expect(refreshed.entries).toHaveLength(3);
    expect(refreshed.byUrl.get("https://abs.twimg.com/entry-client-1.js")).toBe("entry");
    expect(refreshed.byUrl.get("https://abs.twimg.com/castle-1.js")).toBe("castle");
  });

  test("VirtualRuntime.settleHydration avoids outerHTML serialization and reaches stable hydration", async () => {
    let ticks = 0;
    const evalExprs: string[] = [];
    const session = {
      clock: {
        async runAllTimers() {},
        async advance() {
          ticks += 1;
        },
      },
      debug: {
        async timers() {
          return [];
        },
      },
      async eval(expr: string) {
        evalExprs.push(expr);
        return "3:2:42:5:2:1:1";
      },
    } as unknown as VirtualSession;

    const rt = new VirtualRuntime({
      browser: "chrome-desktop",
      locale: "en-GB",
      timezone: "UTC",
      timeoutMs: 5000,
    });
    await rt.settleHydration(session, 12);
    expect(ticks).toBe(3);
    expect(
      evalExprs.every((e) => !e.includes("outerHTML") && !e.includes('querySelectorAll("*")')),
    ).toBe(true);
  });

  test("syncClockAligned waits for wall clock to catch up when virtual clock overshoots", async () => {
    let syncCalls = 0;
    const futureMs = Date.now() + 60;
    const session = {
      clock: {
        async sync() {
          syncCalls += 1;
          return {
            nowMs: syncCalls === 1 ? futureMs : Math.max(futureMs, Date.now()),
            timersFired: 0,
          };
        },
      },
    } as unknown as VirtualSession;

    const t0 = Date.now();
    await syncClockAligned(session);
    const elapsed = Date.now() - t0;
    expect(syncCalls).toBe(2);
    expect(elapsed).toBeGreaterThanOrEqual(55);
  });
});
