import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  extractOperationArgsFromSource,
  extractProviderBindings,
  parseRelayOperations,
} from "../src/discovery/catalog/index.ts";
import {
  extractFeatureSwitchDefaults,
  loadFeatureFlagsFile,
} from "../src/discovery/feature-flags.ts";
import { resolveProvidedVariables } from "../src/discovery/providers.ts";

const LIVE_BUNDLES_DIR =
  "/home/drktgh/github/drktgh/virtual/apps/com/x/www/.cache/api-bundles/assets";

describe("extractFeatureSwitchDefaults", () => {
  test("evaluates templates, .split(), binary +/-, unary !/-/+, null, and computed keys", () => {
    const keys = Array.from({ length: 55 }, (_, i) => `flag_item_${i}`);
    const entries = keys.map((k, i) => {
      if (i === 0) return `[("flag_" + "item_0")]: \`hello_\${"world"}\``;
      if (i === 1) return `${k}: "a.b.c".split(".")`;
      if (i === 2) return `${k}: 10 + 5`;
      if (i === 3) return `${k}: 20 - 3`;
      if (i === 4) return `${k}: +"42"`;
      if (i === 5) return `${k}: -7`;
      if (i === 6) return `${k}: !0`;
      if (i === 7) return `${k}: !1`;
      if (i === 8) return `${k}: null`;
      if (i === 9) return `${k}: \`x.y\`.split(\`.\`)`;
      return `${k}: !0`;
    });
    const src = `
      const list = \`${keys.join(".")}\`;
      const defs = { ${entries.join(", ")} };
    `;

    const result = extractFeatureSwitchDefaults(src);
    expect(result.keys.length).toBeGreaterThanOrEqual(55);
    expect(result.defaults.flag_item_0).toBe("hello_world");
    expect(result.defaults.flag_item_1).toEqual(["a", "b", "c"]);
    expect(result.defaults.flag_item_2).toBe(15);
    expect(result.defaults.flag_item_3).toBe(17);
    expect(result.defaults.flag_item_4).toBe(42);
    expect(result.defaults.flag_item_5).toBe(-7);
    expect(result.defaults.flag_item_6).toBe(true);
    expect(result.defaults.flag_item_7).toBe(false);
    expect(result.defaults.flag_item_8).toBe(null);
    expect(result.defaults.flag_item_9).toEqual(["x", "y"]);
  });

  test("loadFeatureFlagsFile accepts both bundleUrl and nested bundle.url shapes", () => {
    const dir = mkdtempSync(join(tmpdir(), "twitter-ff-"));
    try {
      const flatPath = join(dir, "flat.json");
      writeFileSync(
        flatPath,
        JSON.stringify({
          bundleUrl: "https://abs.twimg.com/flat.js",
          flags: { a: { value: true, source: "default" } },
        }),
      );
      expect(loadFeatureFlagsFile(flatPath)?.bundleUrl).toBe("https://abs.twimg.com/flat.js");

      const nestedPath = join(dir, "nested.json");
      writeFileSync(
        nestedPath,
        JSON.stringify({
          bundle: { url: "https://abs.twimg.com/nested.js" },
          flags: { b: { value: false, source: "default" } },
        }),
      );
      expect(loadFeatureFlagsFile(nestedPath)?.bundleUrl).toBe("https://abs.twimg.com/nested.js");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test.skipIf(!existsSync(LIVE_BUNDLES_DIR))(
    "extracts >= 420 defaults including strings and arrays from live startup bundle",
    () => {
      const startupFile = readdirSync(LIVE_BUNDLES_DIR).find((f) =>
        /^startup-[0-9a-f]+\.js$/i.test(f),
      );
      expect(startupFile).toBeTruthy();
      const src = readFileSync(join(LIVE_BUNDLES_DIR, startupFile ?? ""), "utf8");
      const defs = extractFeatureSwitchDefaults(src);
      expect(Object.keys(defs.defaults).length).toBeGreaterThanOrEqual(420);
      const values = Object.values(defs.defaults);
      expect(values.some((v) => typeof v === "string")).toBe(true);
      expect(values.some((v) => Array.isArray(v))).toBe(true);
    },
  );
});

describe("extractProviderBindings & resolveProvidedVariables", () => {
  test("resolves ES imports, Rolldown shared chunks, default=true, flag_any, flag_gt, viewer helpers", () => {
    const helperChunk = `
      var d = Object.create(null), f = Object.create(null);
      var p = (e, t) => { e in d || (d[e] = t) };
      var m = e => { var t = f[e]; if (!t) throw Error(\`Shared chunk "\` + e + \`" was not registered before it was required.\`); return t.exports };
      var h = (e, n) => { for (var r in n) Object.defineProperty(e, r, { get: n[r], enumerable: !0 }) };
      export { p as a, h as o, m as s };
    `;
    const startupChunk = `
      function ps(e, t = !1, n) {
        let i = ms()?.getValueWithoutImpression(e);
        if (typeof i !== typeof t) i = t;
        return n ? n(i) : i;
      }
      var fTrue = ps(\`grok_translated_post_enabled\`, !0);
      var fOther = ps(\`bio_search_enabled\`);
      var fAny = ps(\`bio_followers_enabled\`, !1, e => e || fOther.get());
      var fGt = ps(\`clip_lookback_sec\`, 0, e => e > 0);
      var fLogged = { get() { return checkAuth(); } };
      function checkAuth() { return cookies.get(\`auth_token\`) != null; }
      var fMoney = { get() { return env().canAccessPayments === !0; } };
      export { ps as OB, fTrue as FT, fAny as FA, fGt as FG, fLogged as FL, fMoney as FM };
    `;
    const consumerChunk = `
      import { a as reg, o as defExp, s as req } from "./helpers.js";
      import { OB as mk, FT as pTrue, FA as pAny, FG as pGt, FL as pLog, FM as pPay } from "./startup.js";
      reg(\`shared-pv\`, (e => {
        var r = mk(\`shared_flag_enabled\`);
        defExp(e, { i: () => r });
      }));
      var mod = req(\`shared-pv\`);
      var op = {
        params: {
          name: \`TestOp\`,
          providedVariables: {
            __relay_internal__pv__t: pTrue,
            __relay_internal__pv__any: pAny,
            __relay_internal__pv__gt: pGt,
            __relay_internal__pv__log: pLog,
            __relay_internal__pv__pay: pPay,
            __relay_internal__pv__shared: mod.i,
          }
        }
      };
    `;

    const chunks = new Map([
      ["assets/helpers.js", helperChunk],
      ["assets/startup.js", startupChunk],
      ["assets/consumer.js", consumerChunk],
    ]);
    const bindings = extractProviderBindings(chunks);
    expect(bindings.__relay_internal__pv__t).toEqual({
      kind: "flag",
      flag: "grok_translated_post_enabled",
      defaultValue: true,
    });
    expect(bindings.__relay_internal__pv__any).toEqual({
      kind: "flag_any",
      flags: ["bio_followers_enabled", "bio_search_enabled"],
      defaultValue: false,
    });
    expect(bindings.__relay_internal__pv__gt).toEqual({
      kind: "flag_gt",
      flag: "clip_lookback_sec",
      threshold: 0,
      defaultValue: false,
    });
    expect(bindings.__relay_internal__pv__log).toEqual({ kind: "viewer_logged_in" });
    expect(bindings.__relay_internal__pv__pay).toEqual({
      kind: "viewer_can_send_money",
      defaultValue: false,
    });
    expect(bindings.__relay_internal__pv__shared).toEqual({
      kind: "flag",
      flag: "shared_flag_enabled",
      defaultValue: false,
    });

    const resolved = resolveProvidedVariables(Object.keys(bindings), {
      isLoggedIn: true,
      canSendMoney: false,
      flags: {
        bio_search_enabled: true,
        clip_lookback_sec: 30,
        shared_flag_enabled: true,
      },
      bindings,
    });
    expect(resolved.__relay_internal__pv__t).toBe(true);
    expect(resolved.__relay_internal__pv__any).toBe(true);
    expect(resolved.__relay_internal__pv__gt).toBe(true);
    expect(resolved.__relay_internal__pv__log).toBe(true);
    expect(resolved.__relay_internal__pv__pay).toBe(false);
    expect(resolved.__relay_internal__pv__shared).toBe(true);
  });

  test.skipIf(!existsSync(LIVE_BUNDLES_DIR))(
    "resolves all 29/29 live Relay providers accurately from cached X bundles",
    () => {
      const files = readdirSync(LIVE_BUNDLES_DIR).filter((f) => f.endsWith(".js"));
      const chunks = new Map<string, string>();
      for (const f of files) {
        const s = readFileSync(join(LIVE_BUNDLES_DIR, f), "utf8");
        if (
          s.includes("__relay_internal__pv__") ||
          s.includes("Relay feature-switch provider for ") ||
          s.includes("getValueWithoutImpression") ||
          s.includes("canAccessPayments") ||
          s.includes("relay-provider") ||
          s.includes("x-tfe-user-id") ||
          (s.includes("Shared chunk ") && s.includes("was not registered"))
        ) {
          chunks.set(`assets/${f}`, s);
        }
      }

      const bindings = extractProviderBindings(chunks);
      expect(Object.keys(bindings).length).toBe(29);
      expect(
        bindings.__relay_internal__pv__xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider,
      ).toEqual({
        kind: "flag",
        flag: "responsive_web_grok_show_grok_translated_post",
        defaultValue: true,
      });
      expect(
        bindings.__relay_internal__pv__xclientsfeaturestranslationnoteautotranslationenabledrelayprovider,
      ).toEqual({
        kind: "flag",
        flag: "responsive_web_grok_community_note_auto_translation_is_enabled",
        defaultValue: false,
      });
      expect(
        bindings.__relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider,
      ).toEqual({
        kind: "flag",
        flag: "rweb_sports_post_context_enabled",
        defaultValue: false,
      });
      expect(
        bindings.__relay_internal__pv__xclientsfeaturestweetliveeventpostcontextliveeventpostcontextenabledrelayprovider,
      ).toEqual({
        kind: "flag",
        flag: "x_elections_post_context_enabled",
        defaultValue: false,
      });
      expect(
        bindings.__relay_internal__pv__xclientsfeaturestweetcomponentsgrokanalyzepostrelayprovider,
      ).toEqual({
        kind: "flag",
        flag: "grok_xweb_analyze_post_enabled",
        defaultValue: false,
      });
      expect(bindings.__relay_internal__pv__timelineuserbioautotranslationrelayprovider).toEqual({
        kind: "flag_any",
        flags: [
          "responsive_web_grok_bio_auto_translation_in_followers_enabled",
          "responsive_web_grok_bio_auto_translation_in_search_is_enabled",
        ],
        defaultValue: false,
      });
    },
    30_000,
  );
});

describe("parseRelayOperations & extractOperationArgsFromSource", () => {
  test("extracts metadata.headers, non-persisted text ops, and isolates adjacent operations", () => {
    const src = `
      const opA = (function() {
        var e = [{ kind: "LocalArgument", name: "alphaId" }];
        return {
          kind: "Request",
          operation: { name: "OpA", argumentDefinitions: e },
          params: {
            id: "id_a",
            name: "OpA",
            operationKind: "query",
            metadata: {
              forcePost: true,
              keepalive: true,
              headers: { "x-twitter-polling": "true" },
              ...cond && { headers: { "x-xp-forwarded-with": "v1" } }
            },
            providedVariables: { __relay_internal__pv__onlyA: a }
          }
        };
      })();
      const opB = (function() {
        var e = [{ kind: "LocalArgument", name: "betaId" }];
        return {
          kind: "Request",
          operation: { name: "OpB", argumentDefinitions: e },
          params: {
            id: null,
            name: "OpB",
            operationKind: "query",
            text: "query OpB($betaId: ID!) { node(id: $betaId) { id } }",
            metadata: {},
            providedVariables: { __relay_internal__pv__onlyB: b }
          }
        };
      })();
    `;

    const ops = parseRelayOperations(src, "assets/multi.js");
    expect(ops.length).toBe(2);

    const a = ops.find((o) => o.name === "OpA");
    expect(a?.metadata.forcePost).toBe(true);
    expect(a?.metadata.keepalive).toBe(true);
    expect(a?.metadata.headers).toEqual({
      "x-twitter-polling": "true",
      "x-xp-forwarded-with": "v1",
    });
    expect(a?.variables).toEqual(["alphaId"]);
    expect(a?.providedVariables).toEqual(["__relay_internal__pv__onlyA"]);

    const b = ops.find((o) => o.name === "OpB");
    expect(b?.id).toBe("");
    expect(b?.text).toContain("query OpB");
    expect(b?.request.method).toBe("POST");
    expect(b?.variables).toEqual(["betaId"]);
    expect(b?.providedVariables).toEqual(["__relay_internal__pv__onlyB"]);

    const argsA = extractOperationArgsFromSource(src, "OpA");
    expect(argsA.variables).toEqual(["alphaId"]);
    expect(argsA.providedVariables).toEqual(["__relay_internal__pv__onlyA"]);
  });
});
