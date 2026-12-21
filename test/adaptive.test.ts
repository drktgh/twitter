import { describe, expect, test } from "bun:test";
import type { VirtualSession } from "@drktgh/virtual";
import {
  deriveAssetBase,
  discoverEntryFromSession,
  discoverEntryUrl,
  extractChunkRefs,
  isStartupBundleSource,
} from "../src/discovery/catalog.ts";
import {
  extractModuleSpecifiersFromAst,
  resolveWithStrategies,
  rewriteDefaultExportToGlobal,
  type AdaptiveDiagnostic,
} from "../src/runtime/adaptive.ts";
import { importCastleHandle, resolveCastleSdk } from "../src/runtime/castle.ts";
import { discoverTxIdModuleUrl } from "../src/runtime/tx-id.ts";

describe("adaptable runtime & AST-first discovery", () => {
  test("resolveWithStrategies emits degradation diagnostics when a fallback rescues resolution", async () => {
    const diagnostics: AdaptiveDiagnostic[] = [];
    const res = await resolveWithStrategies<string>(
      "testCapability",
      [
        { name: "primary", async tryResolve() { return null; } },
        { name: "secondary", async tryResolve() { throw new Error("boom"); } },
        { name: "fallback", async tryResolve() { return "ok"; } },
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
    expect(entry).toBe("https://cdn.x.com/x-web/v2/entry-client-99z.js");
    expect(deriveAssetBase(entry!)).toBe("https://cdn.x.com/x-web/v2/");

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
      isStartupBundleSource(`const errs = { BAD_AUTHENTICATION_DATA: 215, RATE_LIMIT_EXCEEDED: 88 };`),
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
            { url: "https://x.com/", response_body: "<html/>" },
            { url: "https://abs.twimg.com/x-web/x-web/entry-client-live99.js", response_body: "" },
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
              response_body: 'document.querySelector("meta[name=twitter-site-verification]")',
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
              response_body: `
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
      async eval() {
        return null;
      },
      async evalAsync(_fn: string, args: unknown[]) {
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
              response_body: `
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
    expect(resolved?.url).toBe("https://abs.twimg.com/x-web/x-web/castle-v3.js");

    const handle = await importCastleHandle(session, resolved!.url, resolved!.body);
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
});
