import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import type { BrowserPreset } from "@drktgh/virtual";

const bridgeWreqCache = new Map<string, { readonly mtimeMs: number; readonly size: number; readonly capable: boolean }>();

function scanBinaryForWreqMarkers(binPath: string): boolean {
  const st = statSync(binPath);
  const cached = bridgeWreqCache.get(binPath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.capable;
  }
  const markerA = Buffer.from("wreq_boring");
  const markerB = Buffer.from("network-wreq");
  const chunkSize = 256 * 1024;
  const overlap = 32;
  const buf = Buffer.allocUnsafe(chunkSize + overlap);
  let capable = false;
  const fd = openSync(binPath, "r");
  try {
    let carry = 0;
    let position = 0;
    while (position < st.size) {
      const read = readSync(fd, buf, carry, chunkSize, position);
      if (read <= 0) break;
      const slice = buf.subarray(0, carry + read);
      if (slice.includes(markerA) || slice.includes(markerB)) {
        capable = true;
        break;
      }
      position += read;
      carry = Math.min(overlap, slice.length);
      slice.copy(buf, 0, slice.length - carry);
    }
  } finally {
    closeSync(fd);
  }
  bridgeWreqCache.set(binPath, { mtimeMs: st.mtimeMs, size: st.size, capable });
  return capable;
}

/** Supported web client identity presets for dynamic X discovery and requests. */
export type ClientIdentityPreset = "web" | "mobile-web" | "x-pro";

/** Resolved identity profile applied to `@drktgh/virtual` and outbound request headers. */
export interface ResolvedClientIdentity {
  readonly id: ClientIdentityPreset;
  readonly origin: string;
  readonly referer: string;
  readonly defaultBrowser: BrowserPreset;
  readonly assetBase: string;
  readonly extraHeaders: Readonly<Record<string, string>>;
}

/** Preferred TLS/HTTP2 transport backend for `@drktgh/virtual`. */
export type TlsTransportPreference = "auto" | "rustls" | "boringssl-ja4";

/** Runtime transport & identity capabilities reported by `client.capabilities()`. */
export interface TransportCapabilities {
  readonly identity: ClientIdentityPreset;
  readonly origin: string;
  readonly browser: BrowserPreset;
  readonly bridgeBinaryPath: string | null;
  readonly tlsPreference: TlsTransportPreference;
  readonly tlsBackend: "rustls-preset-h2" | "boringssl-ja4" | "custom-transport";
  readonly wreqCapable: boolean;
  readonly streaming: {
    readonly ndjson: boolean;
    readonly sse: boolean;
    readonly websocket: boolean;
  };
}

const IDENTITY_PROFILES: Readonly<Record<ClientIdentityPreset, ResolvedClientIdentity>> = {
  web: {
    id: "web",
    origin: "https://x.com",
    referer: "https://x.com/",
    defaultBrowser: "chrome-desktop",
    assetBase: "https://abs.twimg.com/x-web/x-web/",
    extraHeaders: {},
  },
  "mobile-web": {
    id: "mobile-web",
    origin: "https://mobile.x.com",
    referer: "https://mobile.x.com/",
    defaultBrowser: "android-chrome",
    assetBase: "https://abs.twimg.com/x-web/x-web/",
    extraHeaders: {},
  },
  "x-pro": {
    id: "x-pro",
    origin: "https://pro.x.com",
    referer: "https://pro.x.com/",
    defaultBrowser: "chrome-desktop",
    assetBase: "https://abs.twimg.com/x-web/x-web/",
    extraHeaders: { "x-twitter-client-version": "x-pro" },
  },
};

/** Resolve an alternate X client identity preset (`web`, `mobile-web`, or `x-pro`). */
export function resolveClientIdentity(
  preset: ClientIdentityPreset = "web",
): ResolvedClientIdentity {
  return IDENTITY_PROFILES[preset] ?? IDENTITY_PROFILES.web;
}

/**
 * Inspect whether a resolved `virtual_bridge` binary was compiled with BoringSSL/JA4
 * (`--features network-wreq`) without spawning a subprocess.
 */
export function detectBridgeCapabilities(input: {
  readonly identity: ResolvedClientIdentity;
  readonly browser: BrowserPreset;
  readonly bridgeBinaryPath?: string | null;
  readonly tlsPreference?: TlsTransportPreference;
  readonly isCustomTransport?: boolean;
}): TransportCapabilities {
  const tlsPreference = input.tlsPreference ?? "auto";
  if (input.isCustomTransport) {
    return {
      identity: input.identity.id,
      origin: input.identity.origin,
      browser: input.browser,
      bridgeBinaryPath: null,
      tlsPreference,
      tlsBackend: "custom-transport",
      wreqCapable: false,
      streaming: { ndjson: true, sse: true, websocket: true },
    };
  }

  let wreqCapable = false;
  const binPath = input.bridgeBinaryPath ?? null;
  if (binPath && existsSync(binPath)) {
    try {
      wreqCapable = scanBinaryForWreqMarkers(binPath);
    } catch {
      wreqCapable = false;
    }
  }

  const tlsBackend: TransportCapabilities["tlsBackend"] =
    wreqCapable && tlsPreference !== "rustls" ? "boringssl-ja4" : "rustls-preset-h2";

  return {
    identity: input.identity.id,
    origin: input.identity.origin,
    browser: input.browser,
    bridgeBinaryPath: binPath,
    tlsPreference,
    tlsBackend,
    wreqCapable,
    streaming: { ndjson: true, sse: true, websocket: true },
  };
}
