import { TwitterApiError } from "../errors.ts";
import { noopLogger, type TwitterLogger } from "../logger.ts";
import type { SseEvent, StreamRequest, TwitterTransport } from "../types.ts";
import { mergeHeaders } from "./transport.ts";

const MAX_STREAM_BUFFER_CHARS = 8 * 1024 * 1024;
const ALLOWED_STREAM_HOST_RE = /(?:^|\.)(?:x\.com|twitter\.com|pscp\.tv|periscope\.tv)$/i;

function assertTrustedStreamUrl(rawUrl: string, allowWs = false): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new TwitterApiError(`Invalid stream URL: ${rawUrl}`, { status: 0, url: rawUrl });
  }
  const okProtocol = parsed.protocol === "https:" || (allowWs && parsed.protocol === "wss:");
  if (!okProtocol || !ALLOWED_STREAM_HOST_RE.test(parsed.hostname)) {
    throw new TwitterApiError(`Untrusted stream origin blocked: ${parsed.origin}`, {
      status: 0,
      url: rawUrl,
    });
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const reason = signal.reason;
  if (reason instanceof Error) throw reason;
  throw new Error(typeof reason === "string" ? reason : "Stream aborted");
}

function splitConcatenatedJsonObjects(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  const results: string[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = -1;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{" || ch === "[") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        results.push(trimmed.slice(start, i + 1));
        start = -1;
      }
    }
  }

  return results.length > 0 ? results : [trimmed];
}

/**
 * Parse a byte stream of newline-delimited (or concatenated) JSON frames into typed values.
 */
export async function* parseNdjsonStream<T = unknown>(
  chunks: AsyncIterable<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<T, void, void> {
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  for await (const chunk of chunks) {
    throwIfAborted(signal);
    buffer += decoder.decode(chunk, { stream: true });
    if (buffer.length > MAX_STREAM_BUFFER_CHARS) {
      throw new RangeError(`NDJSON stream buffer exceeded ${MAX_STREAM_BUFFER_CHARS} chars`);
    }
    let newlineIdx = buffer.indexOf("\n");
    while (newlineIdx >= 0) {
      const line = buffer.slice(0, newlineIdx).replace(/\r$/, "").trim();
      buffer = buffer.slice(newlineIdx + 1);
      if (line) {
        for (const piece of splitConcatenatedJsonObjects(line)) {
          yield JSON.parse(piece) as T;
        }
      }
      newlineIdx = buffer.indexOf("\n");
    }
  }

  buffer += decoder.decode();
  const tail = buffer.trim();
  if (tail) {
    for (const piece of splitConcatenatedJsonObjects(tail)) {
      yield JSON.parse(piece) as T;
    }
  }
}

/**
 * Parse an RFC EventSource (SSE) byte stream into structured {@link SseEvent} frames.
 */
export async function* parseSseStream(
  chunks: AsyncIterable<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<SseEvent, void, void> {
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let eventName = "message";
  let dataLines: string[] = [];
  let eventId: string | null = null;
  let retry: number | null = null;

  const flushEvent = (): SseEvent | null => {
    if (dataLines.length === 0 && eventId === null && retry === null && eventName === "message") {
      return null;
    }
    const evt: SseEvent = {
      event: eventName,
      data: dataLines.join("\n"),
      id: eventId,
      retry,
    };
    eventName = "message";
    dataLines = [];
    eventId = null;
    retry = null;
    return evt;
  };

  const processLine = (rawLine: string): SseEvent | null => {
    const line = rawLine.replace(/\r$/, "");
    if (line === "") {
      return flushEvent();
    }
    if (line.startsWith(":")) {
      return null;
    }
    const colonIdx = line.indexOf(":");
    const field = colonIdx >= 0 ? line.slice(0, colonIdx) : line;
    const rawVal = colonIdx >= 0 ? line.slice(colonIdx + 1) : "";
    const value = rawVal.startsWith(" ") ? rawVal.slice(1) : rawVal;

    if (field === "event") eventName = value || "message";
    else if (field === "data") dataLines.push(value);
    else if (field === "id") eventId = value;
    else if (field === "retry") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) retry = Math.trunc(n);
    }
    return null;
  };

  for await (const chunk of chunks) {
    throwIfAborted(signal);
    buffer += decoder.decode(chunk, { stream: true });
    if (buffer.length > MAX_STREAM_BUFFER_CHARS) {
      throw new RangeError(`SSE stream buffer exceeded ${MAX_STREAM_BUFFER_CHARS} chars`);
    }
    let newlineIdx = buffer.indexOf("\n");
    while (newlineIdx >= 0) {
      const line = buffer.slice(0, newlineIdx);
      buffer = buffer.slice(newlineIdx + 1);
      const evt = processLine(line);
      if (evt) yield evt;
      newlineIdx = buffer.indexOf("\n");
    }
  }

  buffer += decoder.decode();
  if (buffer.length > 0) {
    const evt = processLine(buffer);
    if (evt) yield evt;
  }
  const trailing = flushEvent();
  if (trailing) yield trailing;
}

/**
 * Open a streaming byte response using either `transport.stream()` (offline tests / custom
 * adapters) or a native `fetch()` carrying headers signed by `@drktgh/virtual`.
 */
export async function* openSignedStream(
  transport: TwitterTransport,
  req: StreamRequest,
): AsyncGenerator<Uint8Array, void, void> {
  if (transport.stream) {
    for await (const chunk of transport.stream(req)) {
      throwIfAborted(req.signal);
      yield chunk;
    }
    return;
  }

  assertTrustedStreamUrl(req.url, false);
  const headers = transport.signRequestHeaders
    ? await transport.signRequestHeaders(req)
    : mergeHeaders({}, req.headers);

  const body: BodyInit | undefined =
    req.body === null || req.body === undefined
      ? undefined
      : typeof req.body === "string"
        ? req.body
        : new Uint8Array(req.body);

  const resp = await fetch(req.url, {
    method: req.method,
    headers,
    redirect: "error",
    ...(body !== undefined ? { body } : {}),
    ...(req.signal ? { signal: req.signal } : {}),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new TwitterApiError(`Stream ${req.method} ${req.url} failed with HTTP ${resp.status}`, {
      status: resp.status,
      url: resp.url || req.url,
      body: text,
    });
  }

  if (!resp.body) return;
  const reader = resp.body.getReader();
  try {
    while (true) {
      throwIfAborted(req.signal);
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) yield value;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Open a WebSocket signed with `@drktgh/virtual` cookies, Bearer, and transaction ID headers. */
export async function openSignedWebSocket(
  transport: TwitterTransport,
  url: string,
  options: {
    readonly headers?: Readonly<Record<string, string>>;
    readonly protocols?: string | readonly string[];
    readonly logger?: TwitterLogger;
  } = {},
): Promise<WebSocket> {
  assertTrustedStreamUrl(url, true);
  const httpUrl = url.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
  const headers = transport.signRequestHeaders
    ? await transport.signRequestHeaders({
        method: "GET",
        url: httpUrl,
        headers: options.headers,
        signTransactionId: true,
        requireAuth: true,
      })
    : mergeHeaders({}, options.headers);

  const wsOptions: { headers: Record<string, string>; protocols?: string[] } = {
    headers,
    ...(options.protocols
      ? {
          protocols: Array.isArray(options.protocols)
            ? [...options.protocols]
            : [options.protocols],
        }
      : {}),
  };
  const log = options.logger ?? noopLogger;
  log.debug({ url, hasProtocols: Boolean(options.protocols) }, "websocket opening");
  const ws = new WebSocket(url, wsOptions as unknown as string[]);
  ws.addEventListener("open", () => log.debug({ url }, "websocket open"));
  ws.addEventListener("close", (ev) =>
    log.debug({ url, code: ev.code, reason: ev.reason }, "websocket closed"),
  );
  ws.addEventListener("error", () => log.warn({ url }, "websocket error"));
  return ws;
}
