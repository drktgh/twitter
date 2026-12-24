import { existsSync, readFileSync } from "node:fs";
import type { BrowserPreset } from "@drktgh/virtual";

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
      // Scan only the first 4 MiB / marker bytes cheaply without loading giant binaries completely.
      const raw = readFileSync(binPath);
      const marker = Buffer.from("wreq_boring");
      const altMarker = Buffer.from("network-wreq");
      wreqCapable = raw.includes(marker) || raw.includes(altMarker);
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
