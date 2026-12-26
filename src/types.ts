import type {
  BrowserPreset,
  NetworkInterfaceOptions,
  NetworkRule,
  ProfileOverrides,
  ResourceLimits,
  StorageState,
} from "@drktgh/virtual";
import type { VirtualRpcTransport } from "@drktgh/virtual/transport";
import type { ClientIdentityPreset, TlsTransportPreference } from "./runtime/identities.ts";
import type { RateLimitInfo } from "./errors.ts";
import type { LogLevel, TwitterLogger } from "./logger.ts";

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
  readonly keepalive?: boolean;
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
  readonly bytes?: Uint8Array;
  readonly json: unknown;
  readonly rateLimit?: RateLimitInfo;
}

/** Summary emitted to {@link TwitterClientOptions.onResponse}. */
export interface ResponseHookInfo {
  readonly method: string;
  readonly url: string;
  readonly status: number;
  readonly ok: boolean;
  readonly headers: Readonly<Record<string, string>>;
  readonly rateLimit: RateLimitInfo;
}

/** Streaming HTTP (NDJSON/SSE) request descriptor. */
export interface StreamRequest {
  readonly method: "GET" | "POST";
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array | null;
  readonly signTransactionId?: boolean;
  readonly requireAuth?: boolean;
  readonly signal?: AbortSignal;
}

/** Parsed Server-Sent Events (SSE) message frame. */
export interface SseEvent {
  readonly event: string;
  readonly data: string;
  readonly id: string | null;
  readonly retry: number | null;
}

/** Transport abstraction decoupling `TwitterClient` from `@drktgh/virtual` for tests. */
export interface TwitterTransport {
  readonly isAuthenticated: boolean;
  request(req: TransportRequest): Promise<TransportResponse>;
  signRequestHeaders?(
    req: Pick<TransportRequest, "method" | "url" | "headers" | "signTransactionId" | "requireAuth">,
  ): Promise<Record<string, string>>;
  stream?(req: StreamRequest): AsyncIterable<Uint8Array>;
  exportStorageState?(): Promise<StorageState>;
  close?(): Promise<void>;
}

/** Interactive authentication challenge emitted during Castle + Jetfuel login. */
export type AuthChallengeKind =
  | "totp"
  | "email_otp"
  | "sms_otp"
  | "arkose"
  | "passkey"
  | "prelude"
  | "identifier"
  | "unknown";

export interface AuthChallenge {
  readonly kind: AuthChallengeKind;
  readonly prompt: string | null;
  readonly actionUrl: string | null;
  readonly fields: readonly string[];
  readonly tokens: readonly string[];
  readonly preludeSdkKey?: string | null;
}

export type AuthChallengeResponse = string | Readonly<Record<string, string>> | null | undefined;

export type AuthChallengeHandler = (
  challenge: AuthChallenge,
) => AuthChallengeResponse | Promise<AuthChallengeResponse>;

/** Authentication input accepted by `client.login()`. */
export type LoginCredentials =
  | { readonly authToken: string; readonly ct0?: string }
  | { readonly sessionPath: string }
  | { readonly storageState: StorageState }
  | {
      readonly username: string;
      readonly password: string;
      readonly email?: string;
      readonly onChallenge?: AuthChallengeHandler;
    }
  | { readonly guest: true };

/** Result returned by `client.login()`. */
export interface LoginResult {
  readonly ok: boolean;
  readonly mode: "cookie" | "session" | "storage" | "credentials" | "guest";
  readonly isAuthenticated: boolean;
  readonly hasCsrfToken: boolean;
  readonly hasGuestToken: boolean;
}

/** Bounce / locked-account redirect notification emitted for error codes `326` and `445`. */
export interface BounceInfo {
  readonly code: number | null;
  readonly location: string;
  readonly notSuppressible: boolean;
  readonly url: string;
  readonly error: import("./errors.ts").TwitterApiError;
}

/**
 * Empty module-augmentable registries populated by `scripts/infer-types.ts`
 * so `client.graphql()` and `client.rest()` infer request/response shapes automatically.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TwitterGraphQLRegistry {}
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TwitterRestRegistry {}
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TwitterGrpcWebRegistry {}

export type GraphQLOpVariables<K extends keyof TwitterGraphQLRegistry> =
  TwitterGraphQLRegistry[K] extends { readonly variables: infer V }
    ? V extends Readonly<Record<string, unknown>>
      ? V
      : Readonly<Record<string, unknown>>
    : Readonly<Record<string, unknown>>;

export type GraphQLOpResponse<K extends keyof TwitterGraphQLRegistry> =
  TwitterGraphQLRegistry[K] extends { readonly response: infer R } ? R : unknown;

export type RestPathResponse<P extends keyof TwitterRestRegistry> = TwitterRestRegistry[P] extends {
  readonly response: infer R;
}
  ? R
  : unknown;

/** Options passed to `client.graphql(operationName, options)`. */
export interface GraphQLCallOptions {
  readonly variables?: Readonly<Record<string, unknown>>;
  readonly features?: Readonly<Record<string, unknown>>;
  readonly fieldToggles?: Readonly<Record<string, unknown>>;
  readonly providers?: Readonly<Record<string, unknown>>;
  readonly raw?: boolean;
  readonly method?: "GET" | "POST";
  readonly headers?: Readonly<Record<string, string>>;
  readonly keepalive?: boolean;
  readonly timeoutMs?: number;
  readonly graphqlEndpoint?: string;
  readonly retryOnStale?: boolean;
  readonly requireAuth?: boolean;
  readonly deferBounceCheck?: boolean;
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
  readonly raw?: boolean;
  readonly keepalive?: boolean;
  readonly timeoutMs?: number;
  readonly signTransactionId?: boolean;
  readonly requireAuth?: boolean;
  readonly deferBounceCheck?: boolean;
}

/** Configuration for {@link TwitterClient} and `createTwitterClient()`. */
export interface TwitterClientOptions {
  /** Browser profile preset passed to `@drktgh/virtual`. @defaultValue `"chrome-desktop"` */
  readonly browser?: BrowserPreset;
  /** Alternate X client identity preset (`"web" | "mobile-web" | "x-pro"`). @defaultValue `"web"` */
  readonly identity?: ClientIdentityPreset;
  /** Preferred TLS/HTTP2 transport backend (`"auto" | "rustls" | "boringssl-ja4"`). @defaultValue `"auto"` */
  readonly tlsProfile?: TlsTransportPreference;
  /** Persistent cache directory for HTML/JS assets, catalog, and feature flags. */
  readonly cacheDir?: string;
  /** Cache successful `2xx` `GET` HTML & script responses in memory inside `@drktgh/virtual`. @defaultValue `true` */
  readonly cacheResponses?: boolean;
  /** Optional shared `@drktgh/virtual` RPC transport (reuses V8 bytecode cache, immutable asset cache, and TLS/H2 pools across clients). */
  readonly virtualTransport?: VirtualRpcTransport;
  /** Optional explicit path to cached `x-apis.json`. Defaults to `<cacheDir>/x-apis.json`. */
  readonly catalogPath?: string;
  /** Optional explicit path to cached `x-feature-flags.json`. */
  readonly featureFlagsPath?: string;
  /** Optional explicit path to compiled Rust `virtual_bridge` binary. */
  readonly bridgeBinaryPath?: string;
  /** Optional HTTP/SOCKS proxy URL forwarded to `@drktgh/virtual` `network.proxyUrl`. */
  readonly proxyUrl?: string;
  /** Optional outbound HTTP/HTTPS client configuration forwarded to `@drktgh/virtual`. */
  readonly network?: NetworkInterfaceOptions;
  /** Optional profile overrides layered on top of the browser preset. */
  readonly profileOverrides?: ProfileOverrides;
  /** Optional deterministic resource limits forwarded to `@drktgh/virtual`. */
  readonly limits?: ResourceLimits;
  /** Optional HAR 1.2 path or JSON string for deterministic offline replay. */
  readonly replayHar?: string;
  /** Block heavy analytics/media assets during virtual browser boot. @defaultValue `true` */
  readonly blockHeavyAssets?: boolean;
  /** Additional URL routing rules registered before `goto("https://x.com")`. */
  readonly networkRules?: readonly NetworkRule[];
  /** Override base GraphQL endpoint (e.g. `"https://x.com/i/api/graphql"`). */
  readonly graphqlEndpoint?: string;
  /** Optional delegate user ID attached as `x-act-as-user-id` (with `x-contributor-version: 1`). */
  readonly actAsUserId?: string;
  /** Optional multi-account target ID attached as `x-web-auth-multi-user-id` (suppresses delegation). */
  readonly multiUserId?: string;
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
  /** Minimum interval between automatic stale-operation catalog refreshes. @defaultValue `60_000` */
  readonly catalogRefreshCooldownMs?: number;
  /** Optional observer invoked after every GraphQL or REST HTTP response. */
  readonly onResponse?: (info: ResponseHookInfo) => void;
  /** Optional hook invoked when X returns a Bouncer / lock error (codes `326`, `445`). */
  readonly onBounce?: (info: BounceInfo) => void | Promise<void>;
  /** Optional hook invoked when X returns `410` (`PasswordVerificationRequired`). Return a password to auto-elevate and retry once. */
  readonly onPasswordRequired?: (info: {
    readonly url: string;
    readonly error: import("./errors.ts").TwitterApiError;
  }) => string | null | undefined | Promise<string | null | undefined>;
  /** Defer automatic `onBounce` notifications globally (can be overridden per call). @defaultValue `false` */
  readonly deferBounceCheck?: boolean;
  /** Whether to automatically retry HTTP `429` responses after waiting. @defaultValue `false` */
  readonly retryOnRateLimit?: boolean;
  /** Maximum automatic HTTP `429` retry attempts when `retryOnRateLimit` is `true`. @defaultValue `2` */
  readonly maxRateLimitRetries?: number;
  /** Upper bound (ms) on any single automatic `429` retry wait. @defaultValue `15_000` */
  readonly maxRateLimitWaitMs?: number;
  /** Preloaded API catalog (useful for offline usage and unit tests). */
  readonly catalog?: import("./discovery/catalog/index.ts").XApiCatalog;
  /** Preloaded feature flags map (useful for offline usage and unit tests). */
  readonly featureFlags?: Readonly<Record<string, unknown>>;
  /** Custom transport implementation (useful for unit tests without spawning V8). */
  readonly transport?: TwitterTransport;
  /** Optional wrapper applied around the resolved transport (e.g. Arena guard/recorder). */
  readonly transportWrapper?: (transport: TwitterTransport) => TwitterTransport;
  /** Optional pino-compatible structured logger for internal diagnostics. Defaults to a no-op logger. */
  readonly logger?: TwitterLogger;
  /** Minimum log level when creating a default logger without passing `logger`. */
  readonly logLevel?: LogLevel;
}

/** Shared pagination options for timeline and list endpoints. */
export interface PageOptions {
  readonly count?: number;
  readonly cursor?: string;
  readonly includeAds?: boolean;
  readonly variables?: Readonly<Record<string, unknown>>;
  readonly providers?: Readonly<Record<string, unknown>>;
}

/** Options for uploading media via `client.media.upload()`. */
export interface MediaUploadOptions {
  readonly mimeType: string;
  readonly category?:
    | "tweet_image"
    | "tweet_gif"
    | "tweet_video"
    | "amplify_video"
    | "dm_image"
    | "dm_video";
  readonly altText?: string;
  readonly chunkSizeBytes?: number;
  readonly maxPollAttempts?: number;
  readonly useV2?: boolean;
  readonly maxRetries?: number;
  readonly signal?: AbortSignal;
}
