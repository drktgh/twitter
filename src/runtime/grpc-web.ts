import { TwitterApiError } from "../errors.ts";
import { noopLogger, startTimer, type TwitterLogger } from "../logger.ts";
import { noopLogger, startTimer, type TwitterLogger } from "../logger.ts";
import type { RestCallOptions, TransportResponse } from "../types.ts";

/** Canonical gRPC-Web service names discovered from live `x-web` & federated `xchat` bundles. */
export const GRPC_WEB_SERVICES = {
  GROK_BUILD_BILLING: "grok_api_v2.GrokBuildBilling",
  COMMERCE_ACQUISITION: "commerce.billing.v1.AcquisitionService",
  COMMERCE_PREPURCHASE: "commerce.prepurchase.v1.PrePurchaseService",
  COMMERCE_ENTITLEMENT: "commerce.subscription.v1.EntitlementService",
  COMMERCE_SUBSCRIPTION: "commerce.subscription.v1.SubscriptionService",
  AUTH_MANAGEMENT: "auth_mgmt.AuthManagement",
  XCHAT_CALLING: "xai.xchat_calling.v1.XChatCallingService",
} as const;

export const GRPC_WEB_DATA_FRAME = 0x00;
export const GRPC_WEB_TRAILER_FRAME = 0x80;

export interface DecodedGrpcWebResponse {
  readonly messages: readonly Uint8Array[];
  readonly trailers: Readonly<Record<string, string>>;
  readonly status: number;
  readonly message: string | null;
}

export interface GrpcWebCallOptions {
  readonly origin?: string;
  readonly service: string;
  readonly method: string;
  readonly body: Uint8Array | Readonly<Record<string, unknown>>;
  readonly format?: "proto" | "json";
  readonly headers?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly requireAuth?: boolean;
  readonly logger?: TwitterLogger;
}

export interface GrpcWebRestCaller {
  rest(path: string, options?: RestCallOptions): Promise<unknown>;
}

/** Encode a single gRPC-Web frame (`1-byte flags + 4-byte BE length + payload`). */
export function encodeGrpcWebFrame(
  payload: Uint8Array,
  flags: number = GRPC_WEB_DATA_FRAME,
): Uint8Array {
  const frame = new Uint8Array(5 + payload.byteLength);
  frame[0] = flags & 0xff;
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  view.setUint32(1, payload.byteLength, false);
  frame.set(payload, 5);
  return frame;
}

/** Decode all data (`0x00`) and trailer (`0x80`) frames from a gRPC-Web response body. */
export function decodeGrpcWebFrames(bytes: Uint8Array): DecodedGrpcWebResponse {
  const messages: Uint8Array[] = [];
  const trailers: Record<string, string> = {};
  const decoder = new TextDecoder("utf-8");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let offset = 0;
  while (offset + 5 <= bytes.byteLength) {
    const flags = bytes[offset] ?? 0;
    const len = view.getUint32(offset + 1, false);
    offset += 5;
    if (offset + len > bytes.byteLength) break;
    const payload = bytes.subarray(offset, offset + len);
    offset += len;

    if ((flags & GRPC_WEB_TRAILER_FRAME) !== 0) {
      const text = decoder.decode(payload);
      for (const line of text.split(/\r?\n/)) {
        const colon = line.indexOf(":");
        if (colon <= 0) continue;
        const key = line.slice(0, colon).trim().toLowerCase();
        const val = line.slice(colon + 1).trim();
        trailers[key] = val;
      }
    } else {
      messages.push(new Uint8Array(payload));
    }
  }

  const rawStatus = trailers["grpc-status"];
  const parsedStatus = rawStatus !== undefined ? Number(rawStatus) : 0;
  const status = Number.isFinite(parsedStatus) ? Math.trunc(parsedStatus) : 0;
  const rawMsg = trailers["grpc-message"];
  let message: string | null = null;
  if (rawMsg) {
    try {
      message = decodeURIComponent(rawMsg);
    } catch {
      message = rawMsg;
    }
  }

  return { messages, trailers, status, message };
}

function getHeaderCI(
  headers: Readonly<Record<string, string>>,
  target: string,
): string | undefined {
  const lower = target.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

/**
 * Issue a unary gRPC-Web request (`application/grpc-web+proto` or `application/grpc-web+json`)
 * over the client's signed transport.
 */
export async function callGrpcWeb(
  caller: GrpcWebRestCaller,
  options: GrpcWebCallOptions,
): Promise<DecodedGrpcWebResponse> {
  const log = options.logger ?? noopLogger;
  const elapsed = startTimer();
  const format = options.format ?? (options.body instanceof Uint8Array ? "proto" : "json");
  const rawPayload =
    options.body instanceof Uint8Array
      ? options.body
      : new TextEncoder().encode(JSON.stringify(options.body));
  const framed = encodeGrpcWebFrame(rawPayload, GRPC_WEB_DATA_FRAME);
  const origin = (options.origin ?? "https://x.com").replace(/\/+$/, "");
  const path = `/${options.service.replace(/^\/+/, "")}/${options.method.replace(/^\/+/, "")}`;
  const url = `${origin}${path}`;

  const headers: Record<string, string> = {
    "content-type": format === "proto" ? "application/grpc-web+proto" : "application/grpc-web+json",
    accept: format === "proto" ? "application/grpc-web+proto" : "application/grpc-web+json",
    "x-grpc-web": "1",
    ...(options.timeoutMs !== undefined ? { "grpc-timeout": `${Math.max(1, Math.trunc(options.timeoutMs))}m` } : {}),
    ...options.headers,
  };

  const resp = (await caller.rest(path, {
    host: origin,
    method: "POST",
    headers,
    body: framed,
    raw: true,
    requireAuth: options.requireAuth ?? true,
    timeoutMs: options.timeoutMs,
  })) as TransportResponse;

  const headerStatusRaw = getHeaderCI(resp.headers, "grpc-status");
  const headerMsgRaw = getHeaderCI(resp.headers, "grpc-message");

  // Decode body bytes (latin1/utf8 fallback for text transport responses).
  const bytes = new TextEncoder().encode(resp.text);
  const decoded = decodeGrpcWebFrames(bytes);

  const effectiveStatus =
    decoded.trailers["grpc-status"] !== undefined
      ? decoded.status
      : headerStatusRaw !== undefined
        ? Number(headerStatusRaw)
        : 0;
  const effectiveMessage = decoded.message ?? headerMsgRaw ?? null;

  log.debug(
    {
      service: options.service,
      method: options.method,
      format,
      payloadBytes: rawPayload.byteLength,
      httpStatus: resp.status,
      grpcStatus: effectiveStatus,
      elapsedMs: elapsed(),
    },
    "grpc-web response",
  );
  if (Number.isFinite(effectiveStatus) && effectiveStatus !== 0) {
    throw new TwitterApiError(
      effectiveMessage ?? `gRPC-Web ${options.service}/${options.method} failed with status ${effectiveStatus}`,
      {
        status: resp.status,
        url,
        errors: [
          {
            message: effectiveMessage ?? `grpc-status=${effectiveStatus}`,
            code: effectiveStatus,
            name: "GrpcWebError",
          },
        ],
        body: decoded.trailers,
      },
      "TWITTER_GRPC_WEB_ERROR",
    );
  }

  return {
    messages: decoded.messages,
    trailers: decoded.trailers,
    status: effectiveStatus,
    message: effectiveMessage,
  };
}

/**
 * Scan JS bundle source for base64-encoded protobuf `FileDescriptorProto` strings
 * and extract embedded `.proto` file names.
 */
export function extractEmbeddedProtoDescriptors(source: string): readonly string[] {
  const names = new Set<string>();
  for (const m of source.matchAll(/[A-Za-z0-9+/]{40,}={0,2}/g)) {
    const b64 = m[0];
    if (!b64) continue;
    try {
      const bin = atob(b64);
      // FileDescriptorProto field 1 (name) starts with tag 0x0a.
      if (bin.charCodeAt(0) !== 0x0a) continue;
      const len = bin.charCodeAt(1);
      if (len > 4 && len < 160 && 2 + len <= bin.length) {
        const candidate = bin.slice(2, 2 + len);
        if (/^[a-zA-Z0-9_./-]+\.proto$/.test(candidate)) {
          names.add(candidate);
        }
      }
    } catch {
      // ignore non-base64 / malformed runs
    }
  }
  return [...names].sort();
}
