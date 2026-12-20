import type { BrowserPreset, StorageState } from "@drktgh/virtual";

/** Outbound request executed by a {@link TwitterTransport}. */
export interface TransportRequest {
  readonly method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array | null;
  readonly formFields?: Readonly<Record<string, string>>;
  readonly multipart?: readonly TransportMultipartField[];
  readonly signTransactionId?: boolean;
  readonly requireAuth?: boolean;
  readonly includeCookies?: boolean;
  readonly timeoutMs?: number;
}

/** Single multipart/form-data field for chunked media uploads. */
export interface TransportMultipartField {
  readonly name: string;
  readonly value: string | Uint8Array;
  readonly filename?: string;
  readonly contentType?: string;
}

/** Normalized HTTP response returned by a {@link TwitterTransport}. */
export interface TransportResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly text: string;
  readonly json: unknown;
}

/** Transport abstraction decoupling `TwitterClient` from `@drktgh/virtual` for tests. */
export interface TwitterTransport {
  readonly isAuthenticated: boolean;
  request(req: TransportRequest): Promise<TransportResponse>;
  exportStorageState?(): Promise<StorageState>;
  close?(): Promise<void>;
}

/** Authentication input accepted by `client.login()`. */
export type LoginCredentials =
  | { readonly authToken: string; readonly ct0?: string }
  | { readonly sessionPath: string }
  | { readonly storageState: StorageState }
  | { readonly username: string; readonly password: string; readonly email?: string }
  | { readonly guest: true };

/** Result returned by `client.login()`. */
export interface LoginResult {
  readonly ok: boolean;
  readonly mode: "cookie" | "session" | "storage" | "credentials" | "guest";
  readonly isAuthenticated: boolean;
  readonly hasCsrfToken: boolean;
  readonly hasGuestToken: boolean;
}

/** Options passed to `client.graphql(operationName, options)`. */
export interface GraphQLCallOptions {
  readonly variables?: Readonly<Record<string, unknown>>;
  readonly features?: Readonly<Record<string, unknown>>;
  readonly providers?: Readonly<Record<string, unknown>>;
  readonly raw?: boolean;
  readonly method?: "GET" | "POST";
  readonly headers?: Readonly<Record<string, string>>;
  readonly retryOnStale?: boolean;
  readonly requireAuth?: boolean;
}

/** Options passed to `client.rest(path, options)`. */
export interface RestCallOptions {
  readonly method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  readonly query?: Readonly<Record<string, string | number | boolean | undefined>>;
  readonly body?: unknown;
  readonly contentType?: "json" | "form" | "multipart";
  readonly multipart?: readonly TransportMultipartField[];
  readonly headers?: Readonly<Record<string, string>>;
  readonly host?: string;
  readonly signTransactionId?: boolean;
  readonly requireAuth?: boolean;
}

/** Configuration for {@link TwitterClient} and `createTwitterClient()`. */
export interface TwitterClientOptions {
  /** Browser profile preset passed to `@drktgh/virtual`. @defaultValue `"chrome-desktop"` */
  readonly browser?: BrowserPreset;
  /** Persistent cache directory for HTML/JS assets, catalog, and feature flags. */
  readonly cacheDir?: string;
  /** Optional explicit path to cached `x-apis.json`. Defaults to `<cacheDir>/x-apis.json`. */
  readonly catalogPath?: string;
  /** Optional explicit path to cached `x-feature-flags.json`. */
  readonly featureFlagsPath?: string;
  /** Optional explicit path to compiled Rust `virtual_bridge` binary. */
  readonly bridgeBinaryPath?: string;
  /** Optional HTTP/SOCKS proxy URL forwarded to `@drktgh/virtual`. */
  readonly proxyUrl?: string;
  /** Browser locale (e.g. `"en-US"` or `"en-GB"`). */
  readonly locale?: string;
  /** IANA timezone (e.g. `"UTC"` or `"Asia/Jakarta"`). */
  readonly timezone?: string;
  /** Per-request timeout in milliseconds. @defaultValue `30_000` */
  readonly timeoutMs?: number;
  /** Deterministic PRNG seed for `@drktgh/virtual`. */
  readonly seed?: number;
  /** Whether stale catalogs beyond `catalogTtlMs` auto-refresh on boot. @defaultValue `false` */
  readonly autoRefreshCatalog?: boolean;
  /** Maximum age of a cached `x-apis.json` before it is considered stale. @defaultValue `86_400_000` (24h) */
  readonly catalogTtlMs?: number;
  /** Preloaded API catalog (useful for offline usage and unit tests). */
  readonly catalog?: import("./discovery/catalog.ts").XApiCatalog;
  /** Preloaded feature flags map (useful for offline usage and unit tests). */
  readonly featureFlags?: Readonly<Record<string, unknown>>;
  /** Custom transport implementation (useful for unit tests without spawning V8). */
  readonly transport?: TwitterTransport;
}

/** Shared pagination options for timeline and list endpoints. */
export interface PageOptions {
  readonly count?: number;
  readonly cursor?: string;
  readonly variables?: Readonly<Record<string, unknown>>;
  readonly providers?: Readonly<Record<string, unknown>>;
}

/** Options for uploading media via `client.media.upload()`. */
export interface MediaUploadOptions {
  readonly mimeType: string;
  readonly category?: "tweet_image" | "tweet_gif" | "tweet_video" | "dm_image" | "dm_video";
  readonly altText?: string;
  readonly chunkSizeBytes?: number;
  readonly maxPollAttempts?: number;
}
