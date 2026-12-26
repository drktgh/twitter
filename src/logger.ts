import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

/** Log severity levels ordered from quietest to most verbose. */
export type LogLevel = "silent" | "error" | "warn" | "info" | "debug" | "trace";

/** Output format used by {@link createLogger} when writing to a stream or stdout. */
export type LogFormat = "json" | "pretty";

/** Structured fields attached to every log record. */
export type LogBindings = Readonly<Record<string, unknown>>;

/**
 * Pino-compatible structured logger interface accepted by `TwitterClientOptions.logger`.
 * Callers can pass either {@link createLogger} output or a real `pino` instance directly.
 */
export interface TwitterLogger {
  trace(obj: unknown, msg?: string): void;
  trace(msg: string): void;
  debug(obj: unknown, msg?: string): void;
  debug(msg: string): void;
  info(obj: unknown, msg?: string): void;
  info(msg: string): void;
  warn(obj: unknown, msg?: string): void;
  warn(msg: string): void;
  error(obj: unknown, msg?: string): void;
  error(msg: string): void;
  child(bindings: LogBindings): TwitterLogger;
}

/** Options for {@link createLogger}. */
export interface CreateLoggerOptions {
  /** Minimum severity emitted. Defaults to `TWITTER_LOG_LEVEL` env or `"silent"`. */
  readonly level?: LogLevel;
  /** Output format for stdout (`"json"` or `"pretty"`). Defaults to `TWITTER_LOG_FORMAT` env or `"pretty"`. */
  readonly format?: LogFormat;
  /** Optional NDJSON/JSONL file path to append every emitted record to. Defaults to `TWITTER_LOG_FILE` env. */
  readonly filePath?: string;
  /** Whether to write formatted logs to stdout/stderr. @defaultValue `true` when `level !== "silent"` */
  readonly console?: boolean;
  /** Default structured fields merged into every log record. */
  readonly bindings?: LogBindings;
  /** Optional custom sink invoked for every emitted structured record (useful for tests/collectors). */
  readonly onRecord?: (record: Record<string, unknown>) => void;
}

/** Numeric severity ranking (lower is more verbose). */
export const LOG_LEVEL_WEIGHT: Readonly<Record<LogLevel, number>> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  silent: 100,
};

export const REDACTED = "[REDACTED]";
export const REDACTED_EMAIL = "[REDACTED_EMAIL]";
export const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9%._~+/=-]{16,}/gi;
const COOKIE_SECRET_RE =
  /\b(auth_token|ct0|kdt|att|twid|oauth_token|password|passwd|secret|access_token|refresh_token)=[^;\s&"']+/gi;

function redactFreeText(text: string): string {
  return text
    .replace(EMAIL_RE, REDACTED_EMAIL)
    .replace(BEARER_RE, `Bearer ${REDACTED}`)
    .replace(COOKIE_SECRET_RE, `$1=${REDACTED}`);
}

/** Header names whose values are always redacted in structured logs and recordings. */
export const SENSITIVE_HEADER_KEYS: ReadonlySet<string> = new Set<string>([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-csrf-token",
  "x-guest-token",
  "x-xp-auth-token",
  "x-xp-forwarded-with",
  "x-twitter-auth-type",
  "x-twitter-session-signature",
  "x-twitter-session-tokenhash",
  "x-client-transaction-id",
]);

/** Object/JSON keys whose values are always redacted in structured logs and recordings. */
export const SENSITIVE_BODY_KEYS: ReadonlySet<string> = new Set<string>([
  "password",
  "passwd",
  "pwd",
  "auth_token",
  "ct0",
  "kdt",
  "att",
  "twid",
  "guest_id",
  "personalization_id",
  "token",
  "flow_token",
  "$castle_token",
  "castle_token",
  "passkey_session_token",
  "secret",
  "email",
  "email_address",
  "phone",
  "phone_number",
  "verification_code",
  "otp",
  "pin",
  "recovery_code",
  "backup_code",
  "ip",
  "ip_address",
  "stream_jwt",
  "ice_credential",
  "turn_password",
  "turn_username",
  "cookie",
  "oauth_token",
  "csrf_token",
  "bearer",
  "api_key",
  "apikey",
  "credential",
  "credentials",
  "jwt",
  "session_token",
  "access_token",
  "refresh_token",
  "janus_jwt",
  "authorization",
  "privatekey",
  "private_key",
]);

/** Redact sensitive HTTP header values while preserving header names. */
export function redactHeaders(
  headers: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    out[lower] = SENSITIVE_HEADER_KEYS.has(lower) ? REDACTED : redactFreeText(v);
  }
  return out;
}

/** Recursively redact sensitive keys, tokens, credentials, and email strings from any JSON-like value. */
export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    return redactFreeText(value);
  }
  if (typeof value !== "object") return value;
  if (value instanceof Uint8Array) {
    return `[BINARY:${value.byteLength}B]`;
  }
  if (value instanceof Error) {
    return serializeError(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const lower = k.toLowerCase();
    if (lower === "headers" || lower === "requestheaders" || lower === "responseheaders") {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        out[k] = redactHeaders(v as Readonly<Record<string, string>>);
        continue;
      }
    }
    out[k] = SENSITIVE_BODY_KEYS.has(lower) ? REDACTED : redactValue(v, depth + 1);
  }
  return out;
}

/** Serialize an Error (including TwitterApiError fields if present) without leaking secrets. */
export function serializeError(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) {
    return { message: String(redactValue(err)) };
  }
  const extra = err as Error & {
    readonly code?: unknown;
    readonly status?: unknown;
    readonly url?: unknown;
    readonly rateLimit?: unknown;
    readonly cause?: unknown;
  };
  const out: Record<string, unknown> = {
    name: err.name,
    message: redactFreeText(err.message),
  };
  if (extra.code !== undefined) out.code = extra.code;
  if (extra.status !== undefined) out.status = extra.status;
  if (typeof extra.url === "string") out.url = redactFreeText(extra.url.split("?")[0] ?? extra.url);
  if (extra.rateLimit !== undefined) out.rateLimit = redactValue(extra.rateLimit);
  if (err.stack) out.stack = redactFreeText(err.stack);
  if (extra.cause !== undefined) out.cause = serializeError(extra.cause);
  return out;
}

/** Parse a log level string safely, falling back to `fallback`. */
export function parseLogLevel(raw: string | undefined, fallback: LogLevel = "silent"): LogLevel {
  if (!raw) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized in LOG_LEVEL_WEIGHT) {
    return normalized as LogLevel;
  }
  return fallback;
}

function parseLogFormat(raw: string | undefined): LogFormat {
  if (!raw) return "pretty";
  return raw.trim().toLowerCase() === "json" ? "json" : "pretty";
}

function ensureParentDir(filePath: string): void {
  const dir = dirname(filePath);
  if (dir && dir !== ".") {
    mkdirSync(dir, { recursive: true });
  }
}

function formatPrettyLine(record: Record<string, unknown>): string {
  const { ts, level, msg, slot, module: mod, namespace: ns, ...rest } = record;
  const scopeParts: string[] = [];
  if (typeof slot === "string") scopeParts.push(`slot=${slot}`);
  if (typeof mod === "string") scopeParts.push(mod);
  if (typeof ns === "string") scopeParts.push(`ns:${ns}`);
  const scope = scopeParts.length > 0 ? ` [${scopeParts.join(" ")}]` : "";
  const time = typeof ts === "string" ? ts.slice(11, 23) : "";
  const lvl = (typeof level === "string" ? level : "info").toUpperCase().padEnd(5);
  const restKeys = Object.keys(rest);
  const tail = restKeys.length > 0 ? ` ${JSON.stringify(rest)}` : "";
  const msgText = typeof msg === "string" ? msg : msg == null ? "" : JSON.stringify(msg);
  return `${time} ${lvl}${scope} ${msgText}${tail}`;
}

function safeStringify(obj: Record<string, unknown>): string {
  try {
    return JSON.stringify(obj);
  } catch {
    return JSON.stringify({
      ts: obj.ts,
      level: obj.level,
      msg: obj.msg,
      serializationError: true,
    });
  }
}

/** Shared silent logger used by default when callers do not supply a logger. */
export const noopLogger: TwitterLogger = {
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  child() {
    return noopLogger;
  },
};

/**
 * Create a zero-dependency, pino-compatible structured logger with built-in
 * secret redaction, optional NDJSON file output, and pretty/JSON console output.
 */
export function createLogger(options: CreateLoggerOptions = {}): TwitterLogger {
  const level = options.level ?? parseLogLevel(process.env.TWITTER_LOG_LEVEL, "silent");
  const threshold = LOG_LEVEL_WEIGHT[level];
  const format = options.format ?? parseLogFormat(process.env.TWITTER_LOG_FORMAT);
  const filePath = options.filePath ?? process.env.TWITTER_LOG_FILE;
  const emitConsole = options.console ?? level !== "silent";
  const onRecord = options.onRecord;

  if (filePath) {
    ensureParentDir(filePath);
  }

  const makeLogger = (bindings: LogBindings): TwitterLogger => {
    const emit = (lvl: Exclude<LogLevel, "silent">, first: unknown, second?: string): void => {
      if (LOG_LEVEL_WEIGHT[lvl] < threshold) return;

      let msg = "";
      let fields: Record<string, unknown> = {};
      if (typeof first === "string") {
        msg = first;
      } else if (first && typeof first === "object") {
        const redacted = redactValue(first);
        if (redacted && typeof redacted === "object" && !Array.isArray(redacted)) {
          fields = redacted as Record<string, unknown>;
        }
        msg = second ?? "";
      } else if (first !== undefined) {
        msg =
          first === null
            ? "null"
            : typeof first === "function"
              ? first.name || "[Function]"
              : String(first as number | boolean | bigint | symbol);
        if (second) msg = `${msg} ${second}`;
      }

      const record: Record<string, unknown> = {
        ts: new Date().toISOString(),
        level: lvl,
        ...(redactValue(bindings) as Record<string, unknown>),
        ...fields,
        msg,
      };

      if (onRecord) {
        onRecord(record);
      }
      if (filePath) {
        try {
          appendFileSync(filePath, `${safeStringify(record)}\n`, { encoding: "utf8", mode: 0o600 });
        } catch {
          // Never crash runtime requests because a log file failed to append.
        }
      }
      if (emitConsole) {
        const line = format === "json" ? safeStringify(record) : formatPrettyLine(record);
        if (lvl === "error" || lvl === "warn") {
          process.stderr.write(`${line}\n`);
        } else {
          process.stdout.write(`${line}\n`);
        }
      }
    };

    return {
      trace(first: unknown, second?: string) {
        emit("trace", first, second);
      },
      debug(first: unknown, second?: string) {
        emit("debug", first, second);
      },
      info(first: unknown, second?: string) {
        emit("info", first, second);
      },
      warn(first: unknown, second?: string) {
        emit("warn", first, second);
      },
      error(first: unknown, second?: string) {
        emit("error", first, second);
      },
      child(extra: LogBindings): TwitterLogger {
        return makeLogger({ ...bindings, ...extra });
      },
    };
  };

  if (level === "silent" && !onRecord && !filePath) {
    return noopLogger;
  }

  return makeLogger(options.bindings ?? {});
}

/** Resolve the effective logger for a client or helper, defaulting to {@link noopLogger}. */
export function resolveLogger(
  logger: TwitterLogger | undefined,
  logLevel: LogLevel | undefined,
  bindings?: LogBindings,
): TwitterLogger {
  const base =
    logger ??
    (logLevel !== undefined || process.env.TWITTER_LOG_LEVEL || process.env.TWITTER_LOG_FILE
      ? createLogger({ level: logLevel })
      : noopLogger);
  return bindings ? base.child(bindings) : base;
}

/** Lightweight timing helper that returns elapsed milliseconds since creation. */
export function startTimer(): () => number {
  const started = performance.now();
  return () => Math.round((performance.now() - started) * 10) / 10;
}
