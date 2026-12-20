import { describe, expect, test } from "bun:test";
import { parseRateLimitHeaders } from "../src/errors.ts";
import { normalizeClientLanguage, resolveDefaultBridgeBinary } from "../src/runtime/session.ts";
import { bytesToBase64, mergeHeaders } from "../src/runtime/transport.ts";

describe("transport & runtime helpers", () => {
  test("bytesToBase64 preserves arbitrary non-UTF-8 byte sequences", () => {
    const raw = new Uint8Array([0xff, 0x00, 0xfe, 0x80, 0x01, 0x7f, 0xc3, 0x28]);
    const encoded = bytesToBase64(raw);
    const decoded = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    expect(Array.from(decoded)).toEqual(Array.from(raw));
  });

  test("mergeHeaders merges case-insensitively and normalizes keys to lowercase", () => {
    const merged = mergeHeaders(
      { Authorization: "Bearer old", "X-Custom": "1" },
      { authorization: "Bearer new", "Content-Type": "application/json" },
    );
    expect(merged).toEqual({
      authorization: "Bearer new",
      "x-custom": "1",
      "content-type": "application/json",
    });
  });

  test("normalizeClientLanguage extracts primary language subtag", () => {
    expect(normalizeClientLanguage("en-US")).toBe("en");
    expect(normalizeClientLanguage("en-GB")).toBe("en");
    expect(normalizeClientLanguage("JA-jp")).toBe("ja");
    expect(normalizeClientLanguage("")).toBe("en");
  });

  test("parseRateLimitHeaders handles case-insensitive headers and retry-after seconds/date", () => {
    const secs = parseRateLimitHeaders({
      "X-Rate-Limit-Limit": "150",
      "x-rate-limit-remaining": "0",
      "X-RATE-LIMIT-RESET": "1700000000",
      "Retry-After": "12",
    });
    expect(secs).toEqual({
      limit: 150,
      remaining: 0,
      resetAt: 1700000000,
      retryAfterMs: 12_000,
    });

    const futureIso = new Date(Date.now() + 5_000).toUTCString();
    const byDate = parseRateLimitHeaders({ "retry-after": futureIso });
    expect(byDate.retryAfterMs).not.toBeNull();
    expect(byDate.retryAfterMs ?? 0).toBeGreaterThanOrEqual(0);
    expect(byDate.retryAfterMs ?? 0).toBeLessThanOrEqual(6_000);
  });

  test("resolveDefaultBridgeBinary respects VIRTUAL_BRIDGE_BIN override", () => {
    const prev = process.env.VIRTUAL_BRIDGE_BIN;
    process.env.VIRTUAL_BRIDGE_BIN = "/custom/virtual_bridge";
    try {
      expect(resolveDefaultBridgeBinary()).toBeUndefined();
    } finally {
      if (prev === undefined) delete process.env.VIRTUAL_BRIDGE_BIN;
      else process.env.VIRTUAL_BRIDGE_BIN = prev;
    }
  });
});
