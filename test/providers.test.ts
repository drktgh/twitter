import { describe, expect, test } from "bun:test";
import { resolveProvidedVariables } from "../src/discovery/providers.ts";

describe("discovery/providers", () => {
  test("resolves viewer-logged-in, matching feature flags, defaults, and overrides", () => {
    const out = resolveProvidedVariables(
      [
        "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider",
        "__relay_internal__pv__replydownvoteenabledrelayprovider",
        "__relay_internal__pv__xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider",
        "__relay_internal__pv__someunknownflagrelayprovider",
      ],
      {
        isLoggedIn: true,
        flags: {
          reply_downvote_enabled: { value: true, source: "remote" },
          grok_translated_post_enabled: true,
        },
        overrides: {
          __relay_internal__pv__someunknownflagrelayprovider: true,
        },
      },
    );

    expect(out.__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider).toBe(true);
    expect(out.__relay_internal__pv__replydownvoteenabledrelayprovider).toBe(true);
    expect(
      out.__relay_internal__pv__xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider,
    ).toBe(true);
    expect(out.__relay_internal__pv__someunknownflagrelayprovider).toBe(true);
  });

  test("defaults unresolved provider flags to false", () => {
    const out = resolveProvidedVariables(["__relay_internal__pv__brandnewflagrelayprovider"], {
      isLoggedIn: false,
      flags: {},
    });
    expect(out.__relay_internal__pv__brandnewflagrelayprovider).toBe(false);
  });
});
