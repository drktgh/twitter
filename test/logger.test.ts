import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TwitterApiError } from "../src/errors.ts";
import {
  createLogger,
  noopLogger,
  parseLogLevel,
  redactHeaders,
  redactValue,
  resolveLogger,
  serializeError,
} from "../src/logger.ts";
import { TwitterClient } from "../src/client.ts";
import type { TwitterTransport } from "../src/types.ts";

describe("structured logger", () => {
  test("noopLogger is silent and chainable", () => {
    const child = noopLogger.child({ slot: "A" });
    expect(child).toBe(noopLogger);
    expect(() => child.info({ hello: "world" }, "ignored")).not.toThrow();
    expect(() => child.error("ignored")).not.toThrow();
  });

  test("parseLogLevel falls back cleanly", () => {
    expect(parseLogLevel("DEBUG")).toBe("debug");
    expect(parseLogLevel("trace")).toBe("trace");
    expect(parseLogLevel("invalid", "warn")).toBe("warn");
    expect(parseLogLevel(undefined, "silent")).toBe("silent");
  });

  test("filters below threshold and inherits child bindings", () => {
    const records: Record<string, unknown>[] = [];
    const log = createLogger({
      level: "info",
      console: false,
      bindings: { module: "root" },
      onRecord: (r) => records.push(r),
    });

    log.debug("should drop");
    log.trace({ step: 1 }, "should drop");
    const slotLog = log.child({ slot: "B", username: "wikifigures" });
    slotLog.info({ elapsedMs: 12.3 }, "slot ready");
    slotLog.warn("rate limit low");

    expect(records.length).toBe(2);
    expect(records[0]).toMatchObject({
      level: "info",
      module: "root",
      slot: "B",
      username: "wikifigures",
      elapsedMs: 12.3,
      msg: "slot ready",
    });
    expect(records[1]).toMatchObject({
      level: "warn",
      module: "root",
      slot: "B",
      msg: "rate limit low",
    });
  });

  test("redacts headers, sensitive keys, emails, and binary buffers", () => {
    const headers = redactHeaders({
      Authorization: "Bearer super-secret",
      Cookie: "auth_token=abc; ct0=xyz",
      "X-Csrf-Token": "csrf123",
      "Content-Type": "application/json",
      "X-Note": "contact user@example.com",
    });
    expect(headers.authorization).toBe("[REDACTED]");
    expect(headers.cookie).toBe("[REDACTED]");
    expect(headers["x-csrf-token"]).toBe("[REDACTED]");
    expect(headers["content-type"]).toBe("application/json");
    expect(headers["x-note"]).toBe("contact [REDACTED_EMAIL]");

    const redacted = redactValue({
      password: "secret",
      nested: { auth_token: "tok", email: "me@example.com", ok: true },
      bytes: new Uint8Array([1, 2, 3, 4]),
      headers: { authorization: "Bearer hidden", "x-test": "visible" },
    }) as Record<string, unknown>;

    expect(redacted.password).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).auth_token).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).email).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).ok).toBe(true);
    expect(redacted.bytes).toBe("[BINARY:4B]");
    expect((redacted.headers as Record<string, unknown>).authorization).toBe("[REDACTED]");
    expect((redacted.headers as Record<string, unknown>)["x-test"]).toBe("visible");
  });

  test("serializes TwitterApiError without exposing headers", () => {
    const err = new TwitterApiError("Login failed for a@b.com", {
      status: 403,
      url: "https://x.com/i/api/test",
      rateLimit: { limit: 50, remaining: 49, resetAt: null, retryAfterMs: null },
    });
    const obj = serializeError(err);
    expect(obj.name).toBe("TwitterApiError");
    expect(obj.status).toBe(403);
    expect(obj.message).toBe("Login failed for [REDACTED_EMAIL]");
    expect(obj.rateLimit).toEqual({ limit: 50, remaining: 49, resetAt: null, retryAfterMs: null });
  });

  test("writes valid NDJSON records to filePath", () => {
    const dir = mkdtempSync(join(tmpdir(), "twitter-log-"));
    const filePath = join(dir, "run.jsonl");
    try {
      const log = createLogger({ level: "debug", filePath, console: false });
      log.child({ slot: "C" }).debug({ driftMs: 0 }, "clock synced");
      const lines = readFileSync(filePath, "utf8").trim().split("\n");
      expect(lines.length).toBe(1);
      const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(parsed.slot).toBe("C");
      expect(parsed.driftMs).toBe(0);
      expect(parsed.msg).toBe("clock synced");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("TwitterClient emits structured logs on init, rest, and close", async () => {
    const records: Record<string, unknown>[] = [];
    const logger = createLogger({
      level: "debug",
      console: false,
      onRecord: (r) => records.push(r),
    });

    const mockTransport: TwitterTransport = {
      isAuthenticated: true,
      async request(req) {
        return {
          ok: true,
          status: 200,
          url: req.url,
          headers: { "x-rate-limit-remaining": "49", "x-rate-limit-limit": "50" },
          text: JSON.stringify({ ok: true }),
          json: { ok: true },
        };
      },
      async close() {},
    };

    const client = new TwitterClient({
      transport: mockTransport,
      logger,
    });
    await client.rest("/1.1/account/verify_credentials.json");
    await client.close();

    const msgs = records.map((r) => r.msg);
    expect(msgs).toContain("twitter client initialized");
    expect(msgs).toContain("rest request");
    expect(msgs).toContain("rest response");
    expect(msgs).toContain("client closing");

    const resolved = resolveLogger(undefined, undefined);
    expect(resolved).toBe(noopLogger);
  });
});
