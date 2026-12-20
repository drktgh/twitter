import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { TransportRequest, TransportResponse, TwitterTransport } from "../types.ts";

export type ExchangeKind = "graphql" | "rest" | "grpc-web";

export interface RecordedExchange {
  readonly id: number;
  readonly scenario: string;
  readonly actor: string;
  readonly kind: ExchangeKind;
  readonly key: string;
  readonly method: string;
  readonly url: string;
  readonly requestHeaders: Readonly<Record<string, string>>;
  readonly requestVariables?: unknown;
  readonly requestQuery?: Readonly<Record<string, string>>;
  readonly requestBody?: unknown;
  readonly status: number;
  readonly ok: boolean;
  readonly responseHeaders: Readonly<Record<string, string>>;
  readonly responseBody: unknown;
  readonly errorCodes: readonly number[];
  readonly durationMs: number;
  readonly capturedAt: string;
}

const REDACTED = "[REDACTED]";
const REDACTED_EMAIL = "[REDACTED_EMAIL]";

const SENSITIVE_HEADER_KEYS = new Set<string>([
  "authorization",
  "cookie",
  "set-cookie",
  "x-csrf-token",
  "x-guest-token",
  "x-xp-auth-token",
  "x-xp-forwarded-with",
  "x-twitter-session-signature",
  "x-client-transaction-id",
]);

const SENSITIVE_BODY_KEYS = new Set<string>([
  "password",
  "auth_token",
  "ct0",
  "token",
  "secret",
  "email",
  "email_address",
  "phone",
  "phone_number",
  "ip",
  "ip_address",
  "stream_jwt",
  "ice_credential",
  "cookie",
  "oauth_token",
  "jwt",
  "session_token",
  "access_token",
  "refresh_token",
  "janus_jwt",
]);

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

/** Redact sensitive HTTP header values while preserving header names. */
export function redactHeaders(
  headers: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    out[lower] = SENSITIVE_HEADER_KEYS.has(lower) ? REDACTED : v.replace(EMAIL_RE, REDACTED_EMAIL);
  }
  return out;
}

/** Recursively redact sensitive keys, tokens, credentials, and email strings from any JSON value. */
export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.replace(EMAIL_RE, REDACTED_EMAIL);
  }
  if (typeof value !== "object") return value;
  if (value instanceof Uint8Array) {
    return `[BINARY:${value.byteLength}B]`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_BODY_KEYS.has(k.toLowerCase()) ? REDACTED : redactValue(v, depth + 1);
  }
  return out;
}

function normalizeRestKey(urlObj: URL): string {
  const parts = urlObj.pathname
    .split("/")
    .map((seg) => (/^\d{5,}$/.test(seg) ? ":id" : seg));
  return parts.join("/") || "/";
}

function classifyRequest(req: TransportRequest): {
  readonly kind: ExchangeKind;
  readonly key: string;
  readonly requestQuery?: Readonly<Record<string, string>>;
  readonly requestVariables?: unknown;
  readonly requestBody?: unknown;
} {
  let urlObj: URL;
  try {
    urlObj = new URL(req.url);
  } catch {
    return { kind: "rest", key: req.url.split("?")[0] ?? req.url };
  }

  const headerEntries = Object.entries(req.headers ?? {});
  const isGrpcWeb = headerEntries.some(
    ([k, v]) => k.toLowerCase() === "x-grpc-web" && v === "1",
  );
  if (isGrpcWeb) {
    return {
      kind: "grpc-web",
      key: urlObj.pathname.replace(/^\/+/, ""),
      requestBody: req.body ? redactValue(req.body) : undefined,
    };
  }

  const gqlMatch = /\/graphql\/[^/]+\/([A-Za-z0-9_]+)/.exec(urlObj.pathname);
  if (gqlMatch?.[1]) {
    let vars: unknown;
    const rawVarParam = urlObj.searchParams.get("variables");
    if (rawVarParam) {
      try {
        vars = JSON.parse(rawVarParam);
      } catch {
        vars = rawVarParam;
      }
    } else if (typeof req.body === "string" && req.body.trim().startsWith("{")) {
      try {
        const bodyObj = JSON.parse(req.body) as Record<string, unknown>;
        vars = bodyObj.variables;
      } catch {
        vars = undefined;
      }
    }
    return {
      kind: "graphql",
      key: gqlMatch[1],
      ...(vars !== undefined ? { requestVariables: redactValue(vars) } : {}),
    };
  }

  const query: Record<string, string> = {};
  for (const [k, v] of urlObj.searchParams.entries()) {
    query[k] = SENSITIVE_BODY_KEYS.has(k.toLowerCase()) ? REDACTED : v.replace(EMAIL_RE, REDACTED_EMAIL);
  }
  let parsedBody: unknown;
  if (req.formFields) {
    parsedBody = redactValue(req.formFields);
  } else if (typeof req.body === "string" && req.body.trim().startsWith("{")) {
    try {
      parsedBody = redactValue(JSON.parse(req.body));
    } catch {
      parsedBody = undefined;
    }
  } else if (req.body instanceof Uint8Array) {
    parsedBody = `[BINARY:${req.body.byteLength}B]`;
  }

  return {
    kind: "rest",
    key: normalizeRestKey(urlObj),
    ...(Object.keys(query).length > 0 ? { requestQuery: query } : {}),
    ...(parsedBody !== undefined ? { requestBody: parsedBody } : {}),
  };
}

function extractErrorCodes(body: unknown): readonly number[] {
  if (!body || typeof body !== "object") return [];
  const rawErrors = (body as { readonly errors?: unknown }).errors;
  if (!Array.isArray(rawErrors)) return [];
  const codes = new Set<number>();
  for (const item of rawErrors) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const ext =
      rec.extensions && typeof rec.extensions === "object"
        ? (rec.extensions as Record<string, unknown>)
        : undefined;
    const code =
      typeof rec.code === "number"
        ? rec.code
        : typeof ext?.code === "number"
          ? ext.code
          : undefined;
    if (code !== undefined) codes.add(code);
  }
  return [...codes].sort((a, b) => a - b);
}

function safeFileSegment(key: string): string {
  return key.replace(/^\/+/, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 100) || "root";
}

/**
 * Auto-redacting Flight Recorder persisting sanitized GraphQL, REST, and gRPC-Web
 * exchanges for schema inference, drift detection, and offline regression fixtures.
 */
export class FlightRecorder {
  readonly capturesDir: string | null;
  readonly exchanges: RecordedExchange[] = [];
  private activeScenario = "default";
  private seq = 0;

  constructor(options?: { readonly capturesDir?: string | null }) {
    this.capturesDir = options?.capturesDir ? resolve(options.capturesDir) : null;
  }

  setScenario(name: string): void {
    this.activeScenario = name;
  }

  record(
    actor: string,
    req: TransportRequest,
    resp: TransportResponse,
    durationMs: number,
  ): RecordedExchange {
    this.seq += 1;
    const cls = classifyRequest(req);
    const bodyPayload = resp.json ?? (resp.text.length > 0 && resp.text.length < 65_536 ? resp.text : null);
    const redactedBody = redactValue(bodyPayload);

    const exchange: RecordedExchange = {
      id: this.seq,
      scenario: this.activeScenario,
      actor,
      kind: cls.kind,
      key: cls.key,
      method: req.method,
      url: req.url.split("?")[0] ?? req.url,
      requestHeaders: redactHeaders(req.headers),
      ...(cls.requestVariables !== undefined ? { requestVariables: cls.requestVariables } : {}),
      ...(cls.requestQuery ? { requestQuery: cls.requestQuery } : {}),
      ...(cls.requestBody !== undefined ? { requestBody: cls.requestBody } : {}),
      status: resp.status,
      ok: resp.ok,
      responseHeaders: redactHeaders(resp.headers),
      responseBody: redactedBody,
      errorCodes: extractErrorCodes(resp.json),
      durationMs: Math.round(durationMs),
      capturedAt: new Date().toISOString(),
    };

    this.exchanges.push(exchange);
    if (this.capturesDir) {
      const target = join(
        this.capturesDir,
        exchange.kind,
        safeFileSegment(exchange.key),
        `${exchange.status}-${exchange.id}.json`,
      );
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, JSON.stringify(exchange, null, 2));
    }
    return exchange;
  }
}

/** Recursively load all sanitized {@link RecordedExchange} JSON files from disk. */
export function loadRecordedExchanges(capturesDir: string): RecordedExchange[] {
  const root = resolve(capturesDir);
  if (!existsSync(root)) return [];
  const out: RecordedExchange[] = [];

  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        try {
          const parsed = JSON.parse(readFileSync(full, "utf8")) as RecordedExchange;
          if (parsed && typeof parsed.kind === "string" && typeof parsed.key === "string") {
            out.push(parsed);
          }
        } catch {
          // ignore malformed file
        }
      }
    }
  };

  walk(root);
  out.sort((a, b) => a.id - b.id || a.key.localeCompare(b.key));
  return out;
}

/** Wrap a {@link TwitterTransport} so every exchange is sanitized and recorded. */
export function wrapRecordingTransport(
  transport: TwitterTransport,
  recorder: FlightRecorder,
  actor: string,
): TwitterTransport {
  return {
    get isAuthenticated(): boolean {
      return transport.isAuthenticated;
    },
    async request(req) {
      const start = performance.now();
      const resp = await transport.request(req);
      recorder.record(actor, req, resp, performance.now() - start);
      return resp;
    },
    ...(transport.signRequestHeaders
      ? { signRequestHeaders: (req) => transport.signRequestHeaders?.(req) ?? Promise.resolve({}) }
      : {}),
    ...(transport.stream ? { stream: (req) => transport.stream?.(req) as AsyncIterable<Uint8Array> } : {}),
    ...(transport.exportStorageState
      ? { exportStorageState: () => transport.exportStorageState?.() as ReturnType<NonNullable<TwitterTransport["exportStorageState"]>> }
      : {}),
    ...(transport.close ? { close: () => transport.close?.() ?? Promise.resolve() } : {}),
  };
}
