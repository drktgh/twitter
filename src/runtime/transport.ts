import type { StorageState } from "@drktgh/virtual";
import { TwitterAuthError } from "../errors.ts";
import type {
  TransportMultipartField,
  TransportRequest,
  TransportResponse,
  TwitterTransport,
} from "../types.ts";
import type { VirtualRuntime } from "./session.ts";

interface SerializedMultipartField {
  readonly name: string;
  readonly isBinary: boolean;
  readonly text?: string;
  readonly base64?: string;
  readonly filename?: string;
  readonly contentType?: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function serializeMultipart(fields: readonly TransportMultipartField[]): SerializedMultipartField[] {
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
 * Bearer auth, `x-csrf-token` / `x-guest-token`, and live `x-client-transaction-id` signing.
 */
export class VirtualTwitterTransport implements TwitterTransport {
  readonly runtime: VirtualRuntime;

  constructor(runtime: VirtualRuntime) {
    this.runtime = runtime;
  }

  get isAuthenticated(): boolean {
    return this.runtime.isAuthenticated;
  }

  async request(req: TransportRequest): Promise<TransportResponse> {
    const { session, tx } = await this.runtime.ensureBooted();
    await this.runtime.syncCookies();

    if (req.requireAuth && !this.runtime.isAuthenticated) {
      throw new TwitterAuthError(`Request requires authentication: ${req.method} ${req.url}`);
    }

    const headers: Record<string, string> = {
      accept: "*/*",
      authorization: this.runtime.requireBearerToken(),
      origin: "https://x.com",
      referer: "https://x.com/",
      "x-twitter-active-user": "yes",
      "x-twitter-client-language": this.runtime.locale.toLowerCase(),
      ...req.headers,
    };

    if (this.runtime.isAuthenticated) {
      const ct0 = await this.runtime.ensureCsrfToken();
      headers["x-twitter-auth-type"] = "OAuth2Session";
      headers["x-csrf-token"] = ct0;
    } else if (!headers["x-guest-token"]) {
      const gt = await this.runtime.ensureGuestToken();
      headers["x-guest-token"] = gt;
    }

    if (req.signTransactionId !== false && !headers["x-client-transaction-id"]) {
      headers["x-client-transaction-id"] = await tx.generateForUrl(req.url, req.method);
    }

    let textBody: string | null = null;
    let multipart: SerializedMultipartField[] | null = null;
    if (req.multipart && req.multipart.length > 0) {
      multipart = serializeMultipart(req.multipart);
    } else if (req.formFields) {
      textBody = new URLSearchParams(req.formFields).toString();
      if (!headers["content-type"]) {
        headers["content-type"] = "application/x-www-form-urlencoded";
      }
    } else if (typeof req.body === "string") {
      textBody = req.body;
    } else if (req.body instanceof Uint8Array) {
      textBody = new TextDecoder().decode(req.body);
    }

    const result = await session.evalAsync<{
      readonly ok: boolean;
      readonly status: number;
      readonly url: string;
      readonly headers: Record<string, string>;
      readonly text: string;
    }>(
      `async (url, method, reqHeaders, bodyStr, parts, includeCookies) => {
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
        } else if (bodyStr !== null) {
          body = bodyStr;
        }
        const resp = await fetch(url, {
          method,
          credentials: includeCookies ? "include" : "omit",
          headers: reqHeaders,
          ...(body !== undefined ? { body } : {}),
        });
        const respHeaders = {};
        if (resp.headers && typeof resp.headers.forEach === "function") {
          resp.headers.forEach((v, k) => {
            respHeaders[String(k).toLowerCase()] = String(v);
          });
        }
        const text = await resp.text();
        return { ok: resp.ok, status: resp.status, url: resp.url || url, headers: respHeaders, text };
      }`,
      [req.url, req.method, headers, textBody, multipart, req.includeCookies !== false],
      { maxWaitMs: req.timeoutMs ?? 30_000 },
    );

    let json: unknown = null;
    if (result.text) {
      try {
        json = JSON.parse(result.text);
      } catch {
        json = null;
      }
    }

    await this.runtime.syncCookies();
    return {
      ok: result.ok,
      status: result.status,
      url: result.url,
      headers: result.headers,
      text: result.text,
      json,
    };
  }

  exportStorageState(): Promise<StorageState> {
    return this.runtime.exportStorageState();
  }

  close(): Promise<void> {
    return this.runtime.close();
  }
}
