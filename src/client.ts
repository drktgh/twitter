import { resolve } from "node:path";
import type { StorageState } from "@drktgh/virtual";
import {
  CatalogIndex,
  discoverCatalog,
  loadCatalogFile,
  type XApiCatalog,
} from "./discovery/catalog.ts";
import {
  flattenFeatureFlags,
  loadFeatureFlagsFile,
  mergeFeatureFlags,
  saveFeatureFlagsFile,
  type FeatureFlagsSnapshot,
} from "./discovery/feature-flags.ts";
import { resolveProvidedVariables } from "./discovery/providers.ts";
import {
  TwitterApiError,
  TwitterAuthError,
  TwitterCatalogError,
  type GraphQLErrorEntry,
} from "./errors.ts";
import { createAccountNamespace, type AccountNamespace } from "./namespaces/account.ts";
import { createBookmarksNamespace, type BookmarksNamespace } from "./namespaces/bookmarks.ts";
import type { ClientCore } from "./namespaces/index.ts";
import { createListsNamespace, type ListsNamespace } from "./namespaces/lists.ts";
import { createMediaNamespace, type MediaNamespace } from "./namespaces/media.ts";
import {
  createNotificationsNamespace,
  type NotificationsNamespace,
} from "./namespaces/notifications.ts";
import { createSearchNamespace, type SearchNamespace } from "./namespaces/search.ts";
import { createTimelinesNamespace, type TimelinesNamespace } from "./namespaces/timelines.ts";
import { createTrendsNamespace, type TrendsNamespace } from "./namespaces/trends.ts";
import { createTweetsNamespace, type TweetsNamespace } from "./namespaces/tweets.ts";
import { createUsersNamespace, type UsersNamespace } from "./namespaces/users.ts";
import { loginWithCastleJetfuel } from "./runtime/castle.ts";
import { VirtualRuntime } from "./runtime/session.ts";
import { VirtualTwitterTransport } from "./runtime/transport.ts";
import type {
  GraphQLCallOptions,
  LoginCredentials,
  LoginResult,
  RestCallOptions,
  TwitterClientOptions,
  TwitterTransport,
} from "./types.ts";

const DEFAULT_API_ORIGIN = "https://api.x.com";
const DEFAULT_CACHE_DIR = ".cache";
const DEFAULT_CATALOG_TTL_MS = 86_400_000;

function stripUndefined(obj: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function parseGraphQLErrors(body: unknown): readonly GraphQLErrorEntry[] {
  if (!body || typeof body !== "object") return [];
  const rawErrors = (body as { readonly errors?: unknown }).errors;
  if (!Array.isArray(rawErrors)) return [];
  return rawErrors
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      message: typeof item.message === "string" ? item.message : "Unknown GraphQL error",
      ...(typeof item.code === "number" ? { code: item.code } : {}),
      ...(typeof item.kind === "string" ? { kind: item.kind } : {}),
      ...(typeof item.name === "string" ? { name: item.name } : {}),
      ...(Array.isArray(item.path) ? { path: item.path as readonly (string | number)[] } : {}),
    }));
}

function buildUrlWithQuery(
  url: string,
  query?: Readonly<Record<string, string | number | boolean | undefined>>,
): string {
  if (!query) return url;
  const parsed = new URL(url);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined) parsed.searchParams.set(k, String(v));
  }
  return parsed.toString();
}

/**
 * Dynamic Twitter/X API client powered by `@drktgh/virtual`.
 *
 * Discovers live Relay GraphQL operation IDs, REST endpoints, Bearer tokens, feature flags,
 * and `x-client-transaction-id` signers dynamically rather than hardcoding static bundle hashes.
 */
export class TwitterClient implements AsyncDisposable {
  private readonly options: TwitterClientOptions;
  private readonly cacheDir: string;
  private readonly catalogPath: string;
  private readonly featureFlagsPath: string;
  private readonly runtime: VirtualRuntime | null;
  private readonly transport: TwitterTransport;
  private catalogIndex: CatalogIndex | null = null;
  private flatFlags: Record<string, unknown> = {};
  private flagsSnapshot: FeatureFlagsSnapshot | null = null;

  readonly tweets: TweetsNamespace;
  readonly users: UsersNamespace;
  readonly timelines: TimelinesNamespace;
  readonly search: SearchNamespace;
  readonly bookmarks: BookmarksNamespace;
  readonly lists: ListsNamespace;
  readonly notifications: NotificationsNamespace;
  readonly account: AccountNamespace;
  readonly media: MediaNamespace;
  readonly trends: TrendsNamespace;

  constructor(options: TwitterClientOptions = {}) {
    this.options = options;
    this.cacheDir = resolve(options.cacheDir ?? DEFAULT_CACHE_DIR);
    this.catalogPath = resolve(options.catalogPath ?? `${this.cacheDir}/x-apis.json`);
    this.featureFlagsPath = resolve(
      options.featureFlagsPath ?? `${this.cacheDir}/x-feature-flags.json`,
    );

    if (options.transport) {
      this.runtime = null;
      this.transport = options.transport;
    } else {
      const timezone =
        options.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
      const locale = options.locale ?? "en-US";
      this.runtime = new VirtualRuntime({
        browser: options.browser ?? "chrome-desktop",
        cacheDir: this.cacheDir,
        ...(options.bridgeBinaryPath ? { bridgeBinaryPath: options.bridgeBinaryPath } : {}),
        ...(options.proxyUrl ? { proxyUrl: options.proxyUrl } : {}),
        locale,
        timezone,
        timeoutMs: options.timeoutMs ?? 30_000,
        ...(options.seed !== undefined ? { seed: options.seed } : {}),
      });
      this.transport = new VirtualTwitterTransport(this.runtime);
    }

    if (options.catalog) {
      this.catalogIndex = new CatalogIndex(options.catalog, { cacheDir: this.cacheDir });
    } else {
      const cached = loadCatalogFile(this.catalogPath);
      if (cached) {
        this.catalogIndex = new CatalogIndex(cached, { cacheDir: this.cacheDir });
      }
    }

    if (options.featureFlags) {
      this.flatFlags = { ...options.featureFlags };
    } else {
      const cachedFlags = loadFeatureFlagsFile(this.featureFlagsPath);
      if (cachedFlags) {
        this.flagsSnapshot = cachedFlags;
        this.flatFlags = flattenFeatureFlags(cachedFlags);
      }
    }

    const core: ClientCore = {
      isAuthenticated: false,
      catalog: new CatalogIndex(
        this.catalogIndex?.raw ?? {
          generatedAt: new Date(0).toISOString(),
          origin: "https://x.com",
          build: null,
          entry: null,
          graphql: { endpoint: `${DEFAULT_API_ORIGIN}/graphql`, operations: [] },
          rest: [],
        },
      ),
      featureFlags: this.flatFlags,
      graphql: (op, opts) => this.graphql(op, opts),
      rest: (path, opts) => this.rest(path, opts),
    };

    const self = this;
    Object.defineProperty(core, "isAuthenticated", {
      get: () => self.isAuthenticated,
    });
    Object.defineProperty(core, "catalog", {
      get: () => self.requireCatalog(),
    });
    Object.defineProperty(core, "featureFlags", {
      get: () => self.flatFlags,
    });

    this.tweets = createTweetsNamespace(core);
    this.users = createUsersNamespace(core);
    this.timelines = createTimelinesNamespace(core);
    this.search = createSearchNamespace(core);
    this.bookmarks = createBookmarksNamespace(core);
    this.lists = createListsNamespace(core);
    this.notifications = createNotificationsNamespace(core);
    this.account = createAccountNamespace(core);
    this.media = createMediaNamespace(core);
    this.trends = createTrendsNamespace(core);
  }

  get isAuthenticated(): boolean {
    return this.transport.isAuthenticated;
  }

  get catalog(): CatalogIndex {
    return this.requireCatalog();
  }

  get featureFlags(): Readonly<Record<string, unknown>> {
    return this.flatFlags;
  }

  get featureFlagsSnapshot(): FeatureFlagsSnapshot | null {
    return this.flagsSnapshot;
  }

  /**
   * Ensure the live API catalog is loaded (reusing `<cacheDir>/x-apis.json` when fresh,
   * or crawling `x.com` bundles dynamically when missing or stale).
   */
  async ensureCatalog(): Promise<CatalogIndex> {
    if (this.catalogIndex && !this.options.autoRefreshCatalog) {
      return this.catalogIndex;
    }
    const maxAgeMs = this.options.catalogTtlMs ?? DEFAULT_CATALOG_TTL_MS;
    if (this.catalogIndex) {
      const age = Date.now() - Date.parse(this.catalogIndex.raw.generatedAt);
      if (Number.isFinite(age) && age <= maxAgeMs) {
        return this.catalogIndex;
      }
    }
    return this.refreshCatalog({ force: false });
  }

  /** Refresh the discovered API catalog from live `x.com` bundles. */
  async refreshCatalog(options?: { readonly force?: boolean }): Promise<CatalogIndex> {
    const force = options?.force ?? true;
    const runtime = this.runtime;
    const discovered: XApiCatalog = await discoverCatalog({
      cacheDir: this.cacheDir,
      catalogPath: this.catalogPath,
      refresh: force,
      maxAgeMs: this.options.catalogTtlMs ?? DEFAULT_CATALOG_TTL_MS,
      ...(runtime
        ? {
            fetchHtml: async (url: string) => {
              const { session } = await runtime.ensureBooted();
              return session.evalAsync<string>(
                `async (u) => {
                  const r = await fetch(u, { credentials: "include" });
                  return r.text();
                }`,
                [url],
                { maxWaitMs: 30_000 },
              );
            },
          }
        : {}),
    });
    this.catalogIndex = new CatalogIndex(discovered, { cacheDir: this.cacheDir });
    return this.catalogIndex;
  }

  /** Refresh runtime feature flags from the live virtual browser page. */
  async refreshFeatureFlags(): Promise<FeatureFlagsSnapshot> {
    if (!this.runtime) {
      const merged = mergeFeatureFlags({
        defaults: { keys: Object.keys(this.flatFlags), defaults: {} },
        runtimeFlags: this.flatFlags,
      });
      this.flagsSnapshot = merged;
      return merged;
    }
    const runtimeFlags = await this.runtime.readRuntimeFeatureFlags();
    const baseDefaults = this.flagsSnapshot
      ? {
          keys: Object.keys(this.flagsSnapshot.flags),
          defaults: Object.fromEntries(
            Object.entries(this.flagsSnapshot.flags)
              .filter(([, e]) => e.default !== undefined)
              .map(([k, e]) => [k, e.default as never]),
          ),
        }
      : { keys: Object.keys(runtimeFlags), defaults: {} };
    const merged = mergeFeatureFlags({
      bundleUrl: this.flagsSnapshot?.bundleUrl ?? null,
      settingsVersion: this.flagsSnapshot?.settingsVersion ?? null,
      defaults: baseDefaults,
      runtimeFlags,
    });
    this.flagsSnapshot = merged;
    this.flatFlags = flattenFeatureFlags(merged);
    saveFeatureFlagsFile(this.featureFlagsPath, merged);
    return merged;
  }

  /** Authenticate using cookie token, saved session file, storage state, Castle+Jetfuel login, or guest mode. */
  async login(creds: LoginCredentials): Promise<LoginResult> {
    if (!this.runtime) {
      return {
        ok: true,
        mode: "guest" in creds ? "guest" : "cookie",
        isAuthenticated: this.transport.isAuthenticated,
        hasCsrfToken: this.transport.isAuthenticated,
        hasGuestToken: !this.transport.isAuthenticated,
      };
    }

    if ("guest" in creds) {
      await this.runtime.ensureBooted();
      await this.runtime.ensureGuestToken();
      await this.ensureCatalog();
      return {
        ok: true,
        mode: "guest",
        isAuthenticated: this.runtime.isAuthenticated,
        hasCsrfToken: this.runtime.hasCsrfToken,
        hasGuestToken: this.runtime.hasGuestToken,
      };
    }

    if ("authToken" in creds) {
      const state = this.runtime.buildAuthStorageState(creds.authToken, creds.ct0);
      await this.runtime.applyStorageState(state);
      await this.runtime.ensureCsrfToken();
      await this.ensureCatalog();
      return {
        ok: this.runtime.isAuthenticated,
        mode: "cookie",
        isAuthenticated: this.runtime.isAuthenticated,
        hasCsrfToken: this.runtime.hasCsrfToken,
        hasGuestToken: this.runtime.hasGuestToken,
      };
    }

    if ("sessionPath" in creds) {
      const state = this.runtime.loadStorageStateFromFile(creds.sessionPath);
      await this.runtime.applyStorageState(state);
      if (this.runtime.isAuthenticated) {
        await this.runtime.ensureCsrfToken();
      }
      await this.ensureCatalog();
      return {
        ok: this.runtime.isAuthenticated,
        mode: "session",
        isAuthenticated: this.runtime.isAuthenticated,
        hasCsrfToken: this.runtime.hasCsrfToken,
        hasGuestToken: this.runtime.hasGuestToken,
      };
    }

    if ("storageState" in creds) {
      await this.runtime.applyStorageState(creds.storageState);
      if (this.runtime.isAuthenticated) {
        await this.runtime.ensureCsrfToken();
      }
      await this.ensureCatalog();
      return {
        ok: this.runtime.isAuthenticated,
        mode: "storage",
        isAuthenticated: this.runtime.isAuthenticated,
        hasCsrfToken: this.runtime.hasCsrfToken,
        hasGuestToken: this.runtime.hasGuestToken,
      };
    }

    const { session, tx } = await this.runtime.ensureBooted();
    const result = await loginWithCastleJetfuel({
      session,
      tx,
      username: creds.username,
      password: creds.password,
      ...(creds.email ? { email: creds.email } : {}),
      timezone: this.runtime.timezone,
      locale: this.runtime.locale,
    });
    await this.runtime.syncCookies();
    if (!result.ok) {
      throw new TwitterAuthError(result.error ?? "Castle + Jetfuel login failed");
    }
    await this.ensureCatalog();
    return {
      ok: true,
      mode: "credentials",
      isAuthenticated: this.runtime.isAuthenticated,
      hasCsrfToken: this.runtime.hasCsrfToken,
      hasGuestToken: this.runtime.hasGuestToken,
    };
  }

  /**
   * Call any discovered X Relay GraphQL operation by name (or fallback aliases).
   * Automatically resolves `queryId`, HTTP method, and `__relay_internal__pv__*` providers.
   */
  async graphql(
    operationNameOrAliases: string | readonly string[],
    options: GraphQLCallOptions = {},
  ): Promise<unknown> {
    const attempt = async (allowRetry: boolean): Promise<unknown> => {
      const index = await this.ensureCatalog();
      const op = index.requireOperation(operationNameOrAliases);
      const method =
        options.method ??
        (op.request.method === "POST" || op.kind === "mutation" ? "POST" : "GET");

      const providerKeys = op.providedVariables ?? [];
      const resolvedProviders = resolveProvidedVariables(providerKeys, {
        isLoggedIn: this.isAuthenticated,
        flags: this.flatFlags,
        overrides: options.providers,
      });

      const mergedVariables = stripUndefined({
        ...resolvedProviders,
        ...options.variables,
      });

      const baseUrl = op.url || `${DEFAULT_API_ORIGIN}/graphql/${op.id}/${op.name}`;
      let url = baseUrl;
      let body: string | null = null;
      const headers: Record<string, string> = { ...options.headers };

      if (method === "GET") {
        const query: Record<string, string> = {
          variables: JSON.stringify(mergedVariables),
        };
        if (options.features) {
          query.features = JSON.stringify(options.features);
        }
        url = buildUrlWithQuery(baseUrl, query);
      } else {
        headers["content-type"] = "application/json";
        body = JSON.stringify({
          queryId: op.id,
          variables: mergedVariables,
          ...(options.features ? { features: options.features } : {}),
        });
      }

      const resp = await this.transport.request({
        method,
        url,
        headers,
        body,
        requireAuth: options.requireAuth ?? op.metadata.asLoggedInAccount,
        signTransactionId: true,
      });

      const gqlErrors = parseGraphQLErrors(resp.json);
      const hasData = Boolean(
        resp.json &&
          typeof resp.json === "object" &&
          (resp.json as { readonly data?: unknown }).data !== undefined &&
          (resp.json as { readonly data?: unknown }).data !== null,
      );

      if (!resp.ok || (!hasData && gqlErrors.length > 0)) {
        const message =
          gqlErrors[0]?.message ?? `GraphQL ${op.name} failed with HTTP ${resp.status}`;
        const err = new TwitterApiError(message, {
          status: resp.status,
          url: resp.url,
          errors: gqlErrors,
          body: resp.json ?? resp.text,
        });
        if (allowRetry && options.retryOnStale !== false && this.runtime && err.isLikelyStaleOperation) {
          await this.refreshCatalog({ force: true });
          return attempt(false);
        }
        throw err;
      }

      return options.raw ? resp : (resp.json ?? resp.text);
    };

    return attempt(Boolean(this.runtime));
  }

  /** Execute any REST request (`/1.1/*`, `/2/*`, `/i/api/*`, or custom `host`). */
  async rest(path: string, options: RestCallOptions = {}): Promise<unknown> {
    const method = options.method ?? "GET";
    const host = options.host ?? DEFAULT_API_ORIGIN;
    const baseUrl = path.startsWith("http") ? path : `${host}${path.startsWith("/") ? "" : "/"}${path}`;
    const url = buildUrlWithQuery(baseUrl, options.query);
    const headers: Record<string, string> = { ...options.headers };

    let body: string | null = null;
    let formFields: Record<string, string> | undefined;

    if (options.contentType === "form" && options.body && typeof options.body === "object") {
      formFields = {};
      for (const [k, v] of Object.entries(options.body as Record<string, unknown>)) {
        if (v !== undefined && v !== null) formFields[k] = String(v);
      }
    } else if (options.contentType === "json" || (options.body !== undefined && options.contentType !== "multipart")) {
      if (!headers["content-type"]) headers["content-type"] = "application/json";
      body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    }

    const resp = await this.transport.request({
      method,
      url,
      headers,
      body,
      ...(formFields ? { formFields } : {}),
      ...(options.multipart ? { multipart: options.multipart } : {}),
      signTransactionId: options.signTransactionId ?? true,
      requireAuth: options.requireAuth,
    });

    if (!resp.ok) {
      throw new TwitterApiError(`REST ${method} ${path} failed with HTTP ${resp.status}`, {
        status: resp.status,
        url: resp.url,
        errors: parseGraphQLErrors(resp.json),
        body: resp.json ?? resp.text,
      });
    }

    return resp.json ?? resp.text;
  }

  /** Export session cookies and storage state for reuse across runs. */
  async exportSession(): Promise<StorageState> {
    if (!this.transport.exportStorageState) {
      throw new TwitterAuthError("Configured transport does not support exporting session state");
    }
    return this.transport.exportStorageState();
  }

  /** Persist session cookies and storage state to disk. */
  async saveSession(path: string): Promise<void> {
    if (!this.runtime) {
      throw new TwitterAuthError("Configured transport does not support saving session files");
    }
    await this.runtime.saveSession(path);
  }

  /** Shut down the underlying `@drktgh/virtual` session cleanly. */
  async close(): Promise<void> {
    if (this.transport.close) {
      await this.transport.close();
    }
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }

  private requireCatalog(): CatalogIndex {
    if (!this.catalogIndex) {
      throw new TwitterCatalogError(
        "API catalog is not loaded yet. Call client.login(), client.ensureCatalog(), or pass options.catalog.",
      );
    }
    return this.catalogIndex;
  }
}

/** Convenience factory creating a new {@link TwitterClient}. */
export function createTwitterClient(options?: TwitterClientOptions): TwitterClient {
  return new TwitterClient(options);
}
