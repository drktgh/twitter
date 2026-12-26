import type { StorageState } from "@drktgh/virtual";
import { TwitterAuthError, parseRateLimitHeaders } from "../errors.ts";
import { noopLogger, startTimer, type TwitterLogger } from "../logger.ts";
import type {
  TransportMultipartField,
  TransportRequest,
  TransportResponse,
  TwitterTransport,
} from "../types.ts";
import { normalizeClientLanguage, type VirtualRuntime } from "./session.ts";

interface SerializedMultipartField {
  readonly name: string;
  readonly isBinary: boolean;
  readonly text?: string;
  readonly base64?: string;
  readonly filename?: string;
  readonly contentType?: string;
}

/** Encode arbitrary bytes to base64 without corrupting non-UTF-8 sequences. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Merge headers case-insensitively (normalizing all keys to lowercase). */
export function mergeHeaders(
  base: Readonly<Record<string, string>>,
  overrides?: Readonly<Record<string, string>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) {
    out[k.toLowerCase()] = v;
  }
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      out[k.toLowerCase()] = v;
    }
  }
  return out;
}

function hasGuestExpiredErrorCode(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const errors = (body as { readonly errors?: unknown }).errors;
  if (!Array.isArray(errors)) return false;
  return errors.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const code = (entry as { readonly code?: unknown }).code;
    return code === 88 || code === 239;
  });
}

const TEXT_ENCODER = new TextEncoder();

function sanitizeMultipartToken(value: string): string {
  return value.replace(/[\r\n\0]+/g, "").replace(/\\/g, "\\\\").replace(/"/g, "%22");
}

function sanitizeMultipartContentType(value: string): string {
  return value.replace(/[\r\n\0]+/g, "").trim() || "application/octet-stream";
}

function randomBoundaryHex(byteLen = 16): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
  let hex = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return hex;
}

function buildMultipartBody(
  fields: readonly TransportMultipartField[],
): { readonly contentType: string; readonly body: Uint8Array } {
  const boundary = `----WebKitFormBoundary${randomBoundaryHex(12)}`;
  const chunks: Uint8Array[] = [];
  for (const field of fields) {
    const safeName = sanitizeMultipartToken(field.name);
    let header = `--${boundary}\r\nContent-Disposition: form-data; name="${safeName}"`;
    if (typeof field.value === "string") {
      if (field.filename) {
        header += `; filename="${sanitizeMultipartToken(field.filename)}"`;
      }
      if (field.contentType) {
        header += `\r\nContent-Type: ${sanitizeMultipartContentType(field.contentType)}`;
      }
      header += `\r\n\r\n${field.value}\r\n`;
      chunks.push(TEXT_ENCODER.encode(header));
    } else {
      const filename = sanitizeMultipartToken(field.filename || "file");
      const contentType = sanitizeMultipartContentType(
        field.contentType || "application/octet-stream",
      );
      header += `; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`;
      chunks.push(TEXT_ENCODER.encode(header));
      chunks.push(field.value);
      chunks.push(TEXT_ENCODER.encode("\r\n"));
    }
  }
  chunks.push(TEXT_ENCODER.encode(`--${boundary}--\r\n`));
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const body = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    body.set(c, offset);
    offset += c.byteLength;
  }
  return { contentType: `multipart/form-data; boundary=${boundary}`, body };
}

function serializeMultipart(
  fields: readonly TransportMultipartField[],
): SerializedMultipartField[] {
  return fields.map((field) => {
    if (typeof field.value === "string") {
      return {
        name: field.name,
        isBinary: false,
        text: field.value,
        ...(field.filename ? { filename: field.filename } : {}),
        ...(field.contentType ? { contentType: field.contentType } : {}),
      };
    }
    return {
      name: field.name,
      isBinary: true,
      base64: bytesToBase64(field.value),
      ...(field.filename ? { filename: field.filename } : {}),
      ...(field.contentType ? { contentType: field.contentType } : {}),
    };
  });
}

/**
 * {@link TwitterTransport} executing requests inside `@drktgh/virtual` with automatic
 * Bearer auth, `x-csrf-token` / `x-guest-token`, guest rotation, binary-safe marshaling,
 * and live `x-client-transaction-id` signing.
 */
export class VirtualTwitterTransport implements TwitterTransport {
  readonly runtime: VirtualRuntime;
  private readonly logger: TwitterLogger;

  constructor(runtime: VirtualRuntime, logger?: TwitterLogger) {
    this.runtime = runtime;
    this.logger = (logger ?? runtime.logger ?? noopLogger).child({ module: "transport" });
  }

  get isAuthenticated(): boolean {
    return this.runtime.isAuthenticated;
  }

  async request(req: TransportRequest): Promise<TransportResponse> {
    const elapsed = startTimer();
    const resp = await this.execute(req, true);
    this.logger.trace(
      {
        method: req.method,
        url: req.url,
        status: resp.status,
        ok: resp.ok,
        elapsedMs: elapsed(),
      },
      "transport request complete",
    );
    return resp;
  }

  /** Sign headers (Bearer, CSRF/guest, `x-client-transaction-id`, `cookie`) for native streaming/WS. */
  async signRequestHeaders(
    req: Pick<TransportRequest, "method" | "url" | "headers" | "signTransactionId" | "requireAuth">,
  ): Promise<Record<string, string>> {
    const { tx } = await this.runtime.ensureBooted();
    if (req.requireAuth && !this.runtime.isAuthenticated) {
      throw new TwitterAuthError(`Request requires authentication: ${req.method} ${req.url}`);
    }
    const identity = this.runtime.identity;
    const headers = mergeHeaders(
      {
        accept: "*/*",
        authorization: this.runtime.requireBearerToken(),
        origin: identity.origin,
        referer: identity.referer,
        timezone: this.runtime.timezone,
        "x-twitter-active-user": "yes",
        "x-twitter-client-language": normalizeClientLanguage(this.runtime.locale),
        ...identity.extraHeaders,
      },
      req.headers,
    );
    if (this.runtime.isAuthenticated) {
      const ct0 = await this.runtime.ensureCsrfToken();
      headers["x-twitter-auth-type"] = "OAuth2Session";
      headers["x-csrf-token"] = ct0;
    } else if (!headers["x-guest-token"]) {
      headers["x-guest-token"] = await this.runtime.ensureGuestToken();
    }
    const signedTxId = req.signTransactionId !== false && !headers["x-client-transaction-id"];
    if (signedTxId) {
      headers["x-client-transaction-id"] = await tx.generateForUrl(req.url, req.method);
    }
    if (!headers.cookie) {
      const cookieHeader = await this.runtime.getCookieHeaderForUrl(req.url);
      if (cookieHeader) headers.cookie = cookieHeader;
    }
    this.logger.trace(
      {
        method: req.method,
        url: req.url,
        authMode: this.runtime.isAuthenticated ? "oauth2" : "guest",
        signedTxId,
        hasCookieHeader: Boolean(headers.cookie),
      },
      "request headers signed",
    );
    return headers;
  }

  private async execute(
    req: TransportRequest,
    allowGuestRotate: boolean,
  ): Promise<TransportResponse> {
    const { session, tx } = await this.runtime.ensureBooted();

    if (req.requireAuth && !this.runtime.isAuthenticated) {
      throw new TwitterAuthError(`Request requires authentication: ${req.method} ${req.url}`);
    }

    const identity = this.runtime.identity;
    const headers = mergeHeaders(
      {
        accept: "*/*",
        authorization: this.runtime.requireBearerToken(),
        origin: identity.origin,
        referer: identity.referer,
        timezone: this.runtime.timezone,
        "x-twitter-active-user": "yes",
        "x-twitter-client-language": normalizeClientLanguage(this.runtime.locale),
        ...identity.extraHeaders,
      },
      req.headers,
    );

    if (this.runtime.isAuthenticated) {
      const ct0 = await this.runtime.ensureCsrfToken();
      headers["x-twitter-auth-type"] = "OAuth2Session";
      headers["x-csrf-token"] = ct0;
    } else if (!headers["x-guest-token"]) {
      const gt = await this.runtime.ensureGuestToken();
      headers["x-guest-token"] = gt;
    }

    const debugTiming = process.env.DEBUG_TIMING === "1";
    if (req.signTransactionId !== false && !headers["x-client-transaction-id"]) {
      const tTx = performance.now();
      headers["x-client-transaction-id"] = await tx.generateForUrl(req.url, req.method);
      if (debugTiming) {
        process.stderr.write(`[timing] transport.txId: ${Math.round(performance.now() - tTx)}ms\n`);
      }
    }

    let textBody: string | null = null;
    if (req.formFields) {
      textBody = new URLSearchParams(req.formFields).toString();
      if (!headers["content-type"]) {
        headers["content-type"] = "application/x-www-form-urlencoded";
      }
    } else if (typeof req.body === "string") {
      textBody = req.body;
    }

    const timeoutMs = req.timeoutMs ?? this.runtime.timeoutMs;
    const keepalive = Boolean(req.keepalive);
    const includeCookies = req.includeCookies !== false;

    let result: {
      readonly ok: boolean;
      readonly status: number;
      readonly url: string;
      readonly headers: Record<string, string>;
      readonly text: string;
      readonly bytes?: Uint8Array;
    };

    if (typeof session.fetch === "function") {
      let directBody: string | Uint8Array | undefined;
      if (req.multipart && req.multipart.length > 0) {
        const encoded = buildMultipartBody(req.multipart);
        headers["content-type"] = encoded.contentType;
        directBody = encoded.body;
      } else if (textBody !== null) {
        directBody = textBody;
      } else if (req.body instanceof Uint8Array) {
        directBody = req.body;
      }
      const tFetch = performance.now();
      const resp = await session.fetch(req.url, {
        method: req.method,
        headers,
        ...(directBody !== undefined ? { body: directBody } : {}),
        credentials: includeCookies ? "include" : "omit",
        timeoutMs,
      });
      if (debugTiming) {
        process.stderr.write(
          `[timing] transport.fetch: ${Math.round(performance.now() - tFetch)}ms (status=${resp.status})\n`,
        );
      }
      const respHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(resp.headers)) {
        respHeaders[k.toLowerCase()] = String(v);
      }
      const respBytes = typeof resp.bytes === "function" ? resp.bytes() : undefined;
      result = {
        ok: resp.ok,
        status: resp.status,
        url: resp.url || req.url,
        headers: respHeaders,
        text: resp.body,
        ...(respBytes ? { bytes: respBytes } : {}),
      };
    } else {
      const multipart =
        req.multipart && req.multipart.length > 0 ? serializeMultipart(req.multipart) : null;
      const binaryBase64 =
        !multipart && req.body instanceof Uint8Array ? bytesToBase64(req.body) : null;
      result = await session.eval<{
        readonly ok: boolean;
        readonly status: number;
        readonly url: string;
        readonly headers: Record<string, string>;
        readonly text: string;
      }>(
      `async (url, method, reqHeaders, bodyStr, bodyB64, parts, includeCookies, reqTimeoutMs, reqKeepalive) => {
        let body = undefined;
        if (parts && parts.length > 0) {
          const fd = new FormData();
          for (const part of parts) {
            if (part.isBinary && part.base64) {
              const raw = atob(part.base64);
              const bytes = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
              const blob = new Blob([bytes], { type: part.contentType || "application/octet-stream" });
              fd.append(part.name, blob, part.filename || "file");
            } else {
              fd.append(part.name, part.text ?? "");
            }
          }
          body = fd;
        } else if (bodyB64 !== null) {
          const raw = atob(bodyB64);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          body = bytes;
        } else if (bodyStr !== null) {
          body = bodyStr;
        }
        const init = {
          method,
          credentials: includeCookies ? "include" : "omit",
          headers: reqHeaders,
          ...(body !== undefined ? { body } : {}),
          ...(reqKeepalive ? { keepalive: true } : {}),
        };
        if (reqTimeoutMs > 0 && typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
          init.signal = AbortSignal.timeout(reqTimeoutMs);
        }
        const resp = await fetch(url, init);
        const respHeaders = {};
        if (resp.headers && typeof resp.headers.forEach === "function") {
          resp.headers.forEach((v, k) => {
            respHeaders[String(k).toLowerCase()] = String(v);
          });
        }
        const text = await resp.text();
        return { ok: resp.ok, status: resp.status, url: resp.url || url, headers: respHeaders, text };
      }`,
        [
          req.url,
          req.method,
          headers,
          textBody,
          binaryBase64,
          multipart,
          includeCookies,
          timeoutMs,
          keepalive,
        ],
        { maxWaitMs: timeoutMs + 2_000, advanceClock: false },
      );
    }

    let json: unknown = null;
    if (result.text) {
      try {
        json = JSON.parse(result.text);
      } catch {
        json = null;
      }
    }

    const setCookieHeader = result.headers["set-cookie"] ?? "";
    const touchesSessionCookie = /(?:^|[;,\s])(?:ct0|auth_token|gt|twid|guest_id|kdt|att)=/i.test(
      setCookieHeader,
    );
    const shouldSyncCookies =
      touchesSessionCookie ||
      req.url.includes("/guest/activate") ||
      req.url.includes("/account/") ||
      req.url.includes("/logout");
    if (shouldSyncCookies) {
      await this.runtime.syncCookies();
    }

    // Rotate expired guest tokens once on 401/429 or explicit guest-expired API codes (88 / 239).
    if (
      allowGuestRotate &&
      !this.runtime.isAuthenticated &&
      (result.status === 401 || result.status === 429 || hasGuestExpiredErrorCode(json))
    ) {
      this.runtime.invalidateGuestToken();
      await this.runtime.ensureGuestToken();
      return this.execute(req, false);
    }

    const rateLimit = parseRateLimitHeaders(result.headers);
    return {
      ok: result.ok,
      status: result.status,
      url: result.url,
      headers: result.headers,
      text: result.text,
      ...(result.bytes ? { bytes: result.bytes } : {}),
      json,
      rateLimit,
    };
  }

  exportStorageState(): Promise<StorageState> {
    return this.runtime.exportStorageState();
  }

  close(): Promise<void> {
    return this.runtime.close();
  }
}
