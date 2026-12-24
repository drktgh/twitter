import { resolve } from "node:path";
import type { DiagnoseReport, StorageState } from "@drktgh/virtual";
import {
  CatalogIndex,
  discoverCatalog,
  loadCatalogFile,
  type XApiCatalog,
} from "./discovery/catalog/index.ts";
import {
  extractFeatureSwitchDefaults,
  flattenFeatureFlags,
  loadFeatureFlagsFile,
  mergeFeatureFlags,
  saveFeatureFlagsFile,
  type FeatureFlagsSnapshot,
  type FeatureValue,
} from "./discovery/feature-flags.ts";
import { resolveProvidedVariables } from "./discovery/providers.ts";
import {
  TwitterApiError,
  TwitterAuthError,
  TwitterCatalogError,
  TwitterRateLimitError,
  parseRateLimitHeaders,
  type GraphQLErrorEntry,
  type RateLimitInfo,
} from "./errors.ts";
import { createAccountNamespace, type AccountNamespace } from "./namespaces/account.ts";
import { createArticlesNamespace, type ArticlesNamespace } from "./namespaces/articles.ts";
import { createAuthorityNamespace, type AuthorityNamespace } from "./namespaces/authority.ts";
import { createBookmarksNamespace, type BookmarksNamespace } from "./namespaces/bookmarks.ts";
import {
  createAdsNamespace,
  createDelegatesNamespace,
  createDevicesNamespace,
  createPremiumNamespace,
  createProfessionalNamespace,
  createSubscriptionsNamespace,
  createWebPushNamespace,
  type AdsNamespace,
  type DelegatesNamespace,
  type DevicesNamespace,
  type PremiumNamespace,
  type ProfessionalNamespace,
  type SubscriptionsNamespace,
  type WebPushNamespace,
} from "./namespaces/business.ts";
import { createCashtagsNamespace, type CashtagsNamespace } from "./namespaces/cashtags.ts";
import { createCommunitiesNamespace, type CommunitiesNamespace } from "./namespaces/communities.ts";
import { createDmsNamespace, type DmsNamespace } from "./namespaces/dms.ts";
import { createDraftsNamespace, type DraftsNamespace } from "./namespaces/drafts.ts";
import {
  createElectionsNamespace,
  createImmersiveNamespace,
  createNewsNamespace,
  createReportNamespace,
  createSafetyNamespace,
  createSportsNamespace,
  createSyndicationNamespace,
  createTopicsNamespace,
  createTranslateNamespace,
  type ElectionsNamespace,
  type ImmersiveNamespace,
  type NewsNamespace,
  type ReportNamespace,
  type SafetyNamespace,
  type SportsNamespace,
  type SyndicationNamespace,
  type TopicsNamespace,
  type TranslateNamespace,
} from "./namespaces/extended.ts";
import { createGrokNamespace, type GrokNamespace } from "./namespaces/grok.ts";
import { createHandlesNamespace, type HandlesNamespace } from "./namespaces/handles.ts";
import type { ClientCore } from "./namespaces/index.ts";
import { createListsNamespace, type ListsNamespace } from "./namespaces/lists.ts";
import { createMediaNamespace, type MediaNamespace } from "./namespaces/media.ts";
import { createMoneyNamespace, type MoneyNamespace } from "./namespaces/money.ts";
import { createNotesNamespace, type NotesNamespace } from "./namespaces/notes.ts";
import {
  createNotificationsNamespace,
  type NotificationsNamespace,
} from "./namespaces/notifications.ts";
import { createSearchNamespace, type SearchNamespace } from "./namespaces/search.ts";
import { createSpacesNamespace, type SpacesNamespace } from "./namespaces/spaces.ts";
import {
  createInsightsNamespace,
  createStudioNamespace,
  type InsightsNamespace,
  type StudioNamespace,
} from "./namespaces/studio.ts";
import { createTimelinesNamespace, type TimelinesNamespace } from "./namespaces/timelines.ts";
import { createTrendsNamespace, type TrendsNamespace } from "./namespaces/trends.ts";
import { createTweetsNamespace, type TweetsNamespace } from "./namespaces/tweets.ts";
import { createUsersNamespace, type UsersNamespace } from "./namespaces/users.ts";
import {
  createXCallsNamespace,
  createXChatNamespace,
  type XCallsNamespace,
  type XChatNamespace,
} from "./namespaces/xchat.ts";
import { loginWithCastleJetfuel } from "./runtime/castle.ts";
import {
  callGrpcWeb,
  type DecodedGrpcWebResponse,
  type GrpcWebCallOptions,
} from "./runtime/grpc-web.ts";
import {
  detectBridgeCapabilities,
  resolveClientIdentity,
  type ResolvedClientIdentity,
  type TransportCapabilities,
} from "./runtime/identities.ts";
import { resolveLogger, serializeError, startTimer, type TwitterLogger } from "./logger.ts";
import { VirtualRuntime } from "./runtime/session.ts";
import {
  openSignedStream,
  openSignedWebSocket,
  parseNdjsonStream,
  parseSseStream,
} from "./runtime/streaming.ts";
import { VirtualTwitterTransport, mergeHeaders } from "./runtime/transport.ts";
import type {
  GraphQLCallOptions,
  GraphQLOpResponse,
  GraphQLOpVariables,
  LoginCredentials,
  LoginResult,
  RestCallOptions,
  RestPathResponse,
  SseEvent,
  StreamRequest,
  TransportResponse,
  TwitterClientOptions,
  TwitterGraphQLRegistry,
  TwitterRestRegistry,
  TwitterTransport,
} from "./types.ts";

const DEFAULT_API_ORIGIN = "https://api.x.com";
const DEFAULT_CACHE_DIR = ".cache";
const DEFAULT_CATALOG_TTL_MS = 86_400_000;
const DEFAULT_REFRESH_COOLDOWN_MS = 60_000;
const DEFAULT_MAX_RATE_LIMIT_RETRIES = 2;
const DEFAULT_MAX_RATE_LIMIT_WAIT_MS = 15_000;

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
    .map((item) => {
      const ext =
        item.extensions && typeof item.extensions === "object"
          ? (item.extensions as Record<string, unknown>)
          : undefined;
      const bounceExt =
        ext?.bounce && typeof ext.bounce === "object"
          ? (ext.bounce as Record<string, unknown>)
          : undefined;
      const tracingExt =
        ext?.tracing && typeof ext.tracing === "object"
          ? (ext.tracing as Record<string, unknown>)
          : undefined;
      const code =
        typeof item.code === "number"
          ? item.code
          : typeof ext?.code === "number"
            ? ext.code
            : undefined;
      const kind =
        typeof item.kind === "string"
          ? item.kind
          : typeof ext?.kind === "string"
            ? ext.kind
            : undefined;
      const name =
        typeof item.name === "string"
          ? item.name
          : typeof ext?.name === "string"
            ? ext.name
            : undefined;
      const source = typeof ext?.source === "string" ? ext.source : undefined;
      const bounceLocation =
        typeof item.bounce_location === "string"
          ? item.bounce_location
          : typeof item.bounceDeeplink === "string"
            ? item.bounceDeeplink
            : typeof bounceExt?.bounce_location === "string"
              ? bounceExt.bounce_location
              : undefined;
      const bounceNotSuppressible =
        item.bounce_not_suppressible === true || bounceExt?.bounce_not_suppressible === true
          ? true
          : item.bounce_not_suppressible === false || bounceExt?.bounce_not_suppressible === false
            ? false
            : undefined;
      const traceId =
        typeof item.trace_id === "string"
          ? item.trace_id
          : typeof tracingExt?.trace_id === "string"
            ? tracingExt.trace_id
            : undefined;
      const retryable = typeof item.retryable === "boolean" ? item.retryable : undefined;
      const retryAfter = typeof item.retry_after === "number" ? item.retry_after : undefined;

      return {
        message: typeof item.message === "string" ? item.message : "Unknown GraphQL error",
        ...(code !== undefined ? { code } : {}),
        ...(kind !== undefined ? { kind } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(source !== undefined ? { source } : {}),
        ...(Array.isArray(item.path) ? { path: item.path as readonly (string | number)[] } : {}),
        ...(bounceLocation !== undefined ? { bounceLocation } : {}),
        ...(bounceNotSuppressible !== undefined ? { bounceNotSuppressible } : {}),
        ...(traceId !== undefined ? { traceId } : {}),
        ...(retryable !== undefined ? { retryable } : {}),
        ...(retryAfter !== undefined ? { retryAfter } : {}),
      };
    });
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

function computeRateLimitWaitMs(
  rateLimit: RateLimitInfo,
  attempt: number,
  maxWaitMs: number,
): number {
  let waitMs: number;
  if (rateLimit.retryAfterMs !== null) {
    waitMs = rateLimit.retryAfterMs;
  } else if (rateLimit.resetAt !== null) {
    waitMs = Math.max(250, rateLimit.resetAt * 1000 - Date.now());
  } else {
    waitMs = Math.min(maxWaitMs, 1_000 * 2 ** attempt);
  }
  return Math.min(Math.max(0, waitMs), maxWaitMs);
}

/**
 * Dynamic Twitter/X API client powered by `@drktgh/virtual`.
 *
 * Discovers live Relay GraphQL operation IDs, REST endpoints, Bearer tokens, feature flags,
 * AST-exact provider bindings, and `x-client-transaction-id` signers dynamically rather than
 * hardcoding static bundle hashes.
 */
export class TwitterClient implements AsyncDisposable {
  private readonly options: TwitterClientOptions;
  private readonly cacheDir: string;
  private readonly catalogPath: string;
  private readonly featureFlagsPath: string;
  private readonly runtime: VirtualRuntime | null;
  private readonly transport: TwitterTransport;
  private readonly identityProfile: ResolvedClientIdentity;
  readonly logger: TwitterLogger;
  private catalogIndex: CatalogIndex | null = null;
  private flatFlags: Record<string, unknown> = {};
  private flagsSnapshot: FeatureFlagsSnapshot | null = null;
  private lastCatalogRefreshMs = 0;
  private actAsUserId: string | null = null;
  private multiUserId: string | null = null;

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
  readonly grok: GrokNamespace;
  readonly dms: DmsNamespace;
  readonly communities: CommunitiesNamespace;
  readonly articles: ArticlesNamespace;
  readonly drafts: DraftsNamespace;
  readonly notes: NotesNamespace;
  readonly cashtags: CashtagsNamespace;
  readonly spaces: SpacesNamespace;
  readonly safety: SafetyNamespace;
  readonly report: ReportNamespace;
  readonly translate: TranslateNamespace;
  readonly topics: TopicsNamespace;
  readonly syndication: SyndicationNamespace;
  readonly news: NewsNamespace;
  readonly sports: SportsNamespace;
  readonly elections: ElectionsNamespace;
  readonly immersive: ImmersiveNamespace;
  readonly xchat: XChatNamespace;
  readonly xcalls: XCallsNamespace;
  readonly money: MoneyNamespace;
  readonly handles: HandlesNamespace;
  readonly studio: StudioNamespace;
  readonly insights: InsightsNamespace;
  readonly subscriptions: SubscriptionsNamespace;
  readonly premium: PremiumNamespace;
  readonly ads: AdsNamespace;
  readonly devices: DevicesNamespace;
  readonly webpush: WebPushNamespace;
  readonly delegates: DelegatesNamespace;
  readonly professional: ProfessionalNamespace;
  readonly authority: AuthorityNamespace;

  constructor(options: TwitterClientOptions = {}, prebuiltRuntime?: VirtualRuntime) {
    this.options = options;
    this.identityProfile = resolveClientIdentity(options.identity);
    this.logger = resolveLogger(options.logger, options.logLevel, {
      module: "client",
      identity: this.identityProfile.id,
      browser: options.browser ?? this.identityProfile.defaultBrowser,
    });
    this.logger.debug(
      {
        cacheDir: options.cacheDir ?? DEFAULT_CACHE_DIR,
        locale: options.locale,
        timezone: options.timezone,
        tlsProfile: options.tlsProfile ?? "auto",
        hasProxy: Boolean(options.proxyUrl),
        hasSharedTransport: Boolean(options.virtualTransport),
        hasCustomTransport: Boolean(options.transport),
        hasPrebuiltRuntime: Boolean(prebuiltRuntime),
        blockHeavyAssets: options.blockHeavyAssets ?? true,
        cacheResponses: options.cacheResponses ?? true,
      },
      "twitter client initialized",
    );
    this.actAsUserId = options.actAsUserId ?? null;
    this.multiUserId = options.multiUserId ?? null;
    this.cacheDir = resolve(options.cacheDir ?? DEFAULT_CACHE_DIR);
    this.catalogPath = resolve(options.catalogPath ?? `${this.cacheDir}/x-apis.json`);
    this.featureFlagsPath = resolve(
      options.featureFlagsPath ?? `${this.cacheDir}/x-feature-flags.json`,
    );

    let baseTransport: TwitterTransport;
    if (prebuiltRuntime) {
      this.runtime = prebuiltRuntime;
      baseTransport = new VirtualTwitterTransport(prebuiltRuntime);
    } else if (options.transport) {
      this.runtime = null;
      baseTransport = options.transport;
    } else {
      const timezone =
        options.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
      const locale = options.locale ?? "en-US";
      this.runtime = new VirtualRuntime({
        browser: options.browser ?? this.identityProfile.defaultBrowser,
        identity: this.identityProfile,
        tlsProfile: options.tlsProfile ?? "auto",
        cacheDir: this.cacheDir,
        ...(options.cacheResponses !== undefined ? { cacheResponses: options.cacheResponses } : {}),
        ...(options.bridgeBinaryPath ? { bridgeBinaryPath: options.bridgeBinaryPath } : {}),
        ...(options.virtualTransport ? { virtualTransport: options.virtualTransport } : {}),
        ...(options.proxyUrl ? { proxyUrl: options.proxyUrl } : {}),
        ...(options.network ? { network: options.network } : {}),
        ...(options.profileOverrides ? { profileOverrides: options.profileOverrides } : {}),
        ...(options.limits ? { limits: options.limits } : {}),
        ...(options.replayHar ? { replayHar: options.replayHar } : {}),
        ...(options.blockHeavyAssets !== undefined
          ? { blockHeavyAssets: options.blockHeavyAssets }
          : {}),
        ...(options.networkRules ? { networkRules: options.networkRules } : {}),
        locale,
        timezone,
        timeoutMs: options.timeoutMs ?? 30_000,
        ...(options.seed !== undefined ? { seed: options.seed } : {}),
        logger: this.logger.child({ module: "session" }),
      });
      baseTransport = new VirtualTwitterTransport(this.runtime);
    }
    this.transport = options.transportWrapper
      ? options.transportWrapper(baseTransport)
      : baseTransport;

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
      logger: this.logger,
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
      grpcWeb: (opts) => this.grpcWeb(opts),
      streamNdjson: (req) => this.streamNdjson(req),
      streamSse: (req) => this.streamSse(req),
      openWebSocket: (url, opts) => this.openWebSocket(url, opts),
    };

    Object.defineProperty(core, "isAuthenticated", {
      get: () => this.isAuthenticated,
    });
    Object.defineProperty(core, "catalog", {
      get: () => this.requireCatalog(),
    });
    Object.defineProperty(core, "featureFlags", {
      get: () => this.flatFlags,
    });

    const nsCore = (namespace: string): ClientCore => {
      const childCore: ClientCore = {
        isAuthenticated: false,
        catalog: undefined as unknown as CatalogIndex,
        featureFlags: this.flatFlags,
        logger: this.logger.child({ namespace }),
        graphql: (op, opts) => this.graphql(op, opts),
        rest: (path, opts) => this.rest(path, opts),
        grpcWeb: (opts) => this.grpcWeb(opts),
        streamNdjson: (req) => this.streamNdjson(req),
        streamSse: (req) => this.streamSse(req),
        openWebSocket: (url, opts) => this.openWebSocket(url, opts),
      };
      Object.defineProperty(childCore, "isAuthenticated", { get: () => this.isAuthenticated });
      Object.defineProperty(childCore, "catalog", { get: () => this.requireCatalog() });
      Object.defineProperty(childCore, "featureFlags", { get: () => this.flatFlags });
      return childCore;
    };

    this.tweets = createTweetsNamespace(nsCore("tweets"));
    this.users = createUsersNamespace(nsCore("users"));
    this.timelines = createTimelinesNamespace(nsCore("timelines"));
    this.search = createSearchNamespace(nsCore("search"));
    this.bookmarks = createBookmarksNamespace(nsCore("bookmarks"));
    this.lists = createListsNamespace(nsCore("lists"));
    this.notifications = createNotificationsNamespace(nsCore("notifications"));
    this.account = createAccountNamespace(nsCore("account"));
    this.media = createMediaNamespace(nsCore("media"));
    this.trends = createTrendsNamespace(nsCore("trends"));
    this.grok = createGrokNamespace(nsCore("grok"));
    this.dms = createDmsNamespace(nsCore("dms"));
    this.communities = createCommunitiesNamespace(nsCore("communities"));
    this.articles = createArticlesNamespace(nsCore("articles"));
    this.drafts = createDraftsNamespace(nsCore("drafts"));
    this.notes = createNotesNamespace(nsCore("notes"));
    this.cashtags = createCashtagsNamespace(nsCore("cashtags"));
    this.spaces = createSpacesNamespace(nsCore("spaces"));
    this.safety = createSafetyNamespace(nsCore("safety"));
    this.report = createReportNamespace(nsCore("report"));
    this.translate = createTranslateNamespace(nsCore("translate"));
    this.topics = createTopicsNamespace(nsCore("topics"));
    this.syndication = createSyndicationNamespace(nsCore("syndication"));
    this.news = createNewsNamespace(nsCore("news"));
    this.sports = createSportsNamespace(nsCore("sports"));
    this.elections = createElectionsNamespace(nsCore("elections"));
    this.immersive = createImmersiveNamespace(nsCore("immersive"));
    this.xchat = createXChatNamespace(nsCore("xchat"));
    this.xcalls = createXCallsNamespace(nsCore("xcalls"));
    this.money = createMoneyNamespace(nsCore("money"));
    this.handles = createHandlesNamespace(nsCore("handles"));
    this.studio = createStudioNamespace(nsCore("studio"));
    this.insights = createInsightsNamespace(nsCore("insights"));
    this.subscriptions = createSubscriptionsNamespace(nsCore("subscriptions"));
    this.premium = createPremiumNamespace(nsCore("premium"));
    this.ads = createAdsNamespace(nsCore("ads"));
    this.devices = createDevicesNamespace(nsCore("devices"));
    this.webpush = createWebPushNamespace(nsCore("webpush"));
    this.delegates = createDelegatesNamespace(nsCore("delegates"));
    this.professional = createProfessionalNamespace(nsCore("professional"));
    this.authority = createAuthorityNamespace(nsCore("authority"), {
      getActAsUserId: () => this.actAsUserId,
      hydrateClaimFeatures: (claimFeatures) => {
        const next: Record<string, unknown> = { ...this.flatFlags };
        for (const [key, val] of Object.entries(claimFeatures)) {
          next[key] = val === "true" ? true : val === "false" ? false : val;
        }
        this.flatFlags = next;
      },
    });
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

  /** Set or clear the delegate account (`x-act-as-user-id` / `x-contributor-version`). */
  setActAsUserId(userId: string | null): void {
    this.actAsUserId = userId;
  }

  /** Set or clear the active multi-account target (`x-web-auth-multi-user-id`). */
  setMultiUserId(userId: string | null): void {
    this.multiUserId = userId;
  }

  /**
   * Ensure the live API catalog is loaded (reusing `<cacheDir>/x-apis.json` when fresh,
   * or crawling `x.com` bundles dynamically when missing or stale).
   */
  async ensureCatalog(): Promise<CatalogIndex> {
    if (this.catalogIndex && !this.options.autoRefreshCatalog) {
      this.ensureStartupDefaultsLoaded(this.catalogIndex);
      return this.catalogIndex;
    }
    const maxAgeMs = this.options.catalogTtlMs ?? DEFAULT_CATALOG_TTL_MS;
    if (this.catalogIndex) {
      const age = Date.now() - Date.parse(this.catalogIndex.raw.generatedAt);
      if (Number.isFinite(age) && age <= maxAgeMs) {
        this.ensureStartupDefaultsLoaded(this.catalogIndex);
        return this.catalogIndex;
      }
    }
    return this.refreshCatalog({ force: false });
  }

  /** Refresh the discovered API catalog from live `x.com` bundles. */
  async refreshCatalog(options?: { readonly force?: boolean }): Promise<CatalogIndex> {
    const force = options?.force ?? true;
    const runtime = this.runtime;
    const timeoutMs = this.options.timeoutMs ?? 30_000;
    const discovered: XApiCatalog = await discoverCatalog({
      cacheDir: this.cacheDir,
      catalogPath: this.catalogPath,
      origin: this.identityProfile.origin,
      assetBase: this.identityProfile.assetBase,
      refresh: force,
      maxAgeMs: this.options.catalogTtlMs ?? DEFAULT_CATALOG_TTL_MS,
      ...(runtime
        ? {
            fetchHtml: (url: string) => runtime.fetchText(url, timeoutMs),
            ...(this.options.proxyUrl || this.options.replayHar
              ? {
                  fetchChunk: async (url: string) => {
                    try {
                      return await runtime.fetchText(url, timeoutMs);
                    } catch {
                      return null;
                    }
                  },
                }
              : {}),
          }
        : {}),
    });
    this.lastCatalogRefreshMs = Date.now();
    this.catalogIndex = new CatalogIndex(discovered, { cacheDir: this.cacheDir });
    this.ensureStartupDefaultsLoaded(this.catalogIndex);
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
              .map(([k, e]) => [k, e.default as FeatureValue]),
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
    const mode =
      "guest" in creds
        ? "guest"
        : "authToken" in creds
          ? "cookie"
          : "sessionPath" in creds
            ? "session"
            : "storageState" in creds
              ? "storage"
              : "credentials";
    const elapsed = startTimer();
    this.logger.info({ mode }, "login start");
    if (!this.runtime) {
      this.logger.debug({ mode, elapsedMs: elapsed() }, "login complete (no runtime)");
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
      if (!this.flagsSnapshot || this.flagsSnapshot.summary.total === 0) {
        await this.refreshFeatureFlags().catch(() => null);
      }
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
      if (!this.flagsSnapshot || this.flagsSnapshot.summary.total === 0) {
        await this.refreshFeatureFlags().catch(() => null);
      }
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
      if (!this.flagsSnapshot || this.flagsSnapshot.summary.total === 0) {
        await this.refreshFeatureFlags().catch(() => null);
      }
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
      if (!this.flagsSnapshot || this.flagsSnapshot.summary.total === 0) {
        await this.refreshFeatureFlags().catch(() => null);
      }
      return {
        ok: this.runtime.isAuthenticated,
        mode: "storage",
        isAuthenticated: this.runtime.isAuthenticated,
        hasCsrfToken: this.runtime.hasCsrfToken,
        hasGuestToken: this.runtime.hasGuestToken,
      };
    }

    const { session, tx } = await this.runtime.ensureBooted(undefined, { fullPage: true });
    await this.runtime.ensureHydrated();
    const result = await loginWithCastleJetfuel({
      session,
      tx,
      username: creds.username,
      password: creds.password,
      ...(creds.email ? { email: creds.email } : {}),
      ...(creds.onChallenge ? { onChallenge: creds.onChallenge } : {}),
      timezone: this.runtime.timezone,
      locale: this.runtime.locale,
      snapshot: this.runtime.networkSnapshot,
      cachedDiscovery: this.runtime.discoveryCache,
      cacheDir: this.runtime.cacheDirPath,
      entryUrl: this.runtime.discoveredEntryUrl,
      logger: this.logger.child({ module: "castle" }),
    });
    await this.runtime.syncCookies();
    if (!result.ok) {
      this.logger.warn(
        { mode: "credentials", elapsedMs: elapsed(), error: result.error },
        "login failed",
      );
      throw new TwitterAuthError(result.error ?? "Castle + Jetfuel login failed");
    }
    await this.refreshFeatureFlags().catch(() => null);
    this.logger.info(
      {
        mode: "credentials",
        elapsedMs: elapsed(),
        isAuthenticated: this.runtime.isAuthenticated,
        hasCsrfToken: this.runtime.hasCsrfToken,
        hasGuestToken: this.runtime.hasGuestToken,
      },
      "login complete",
    );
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
   * Automatically resolves `queryId`, HTTP method, `metadata.headers`, `asLoggedInAccount`,
   * required `Condition` booleans, and AST-exact `__relay_internal__pv__*` providers.
   */
  graphql<K extends keyof TwitterGraphQLRegistry>(
    operationName: K,
    options?: Omit<GraphQLCallOptions, "variables" | "raw"> & {
      readonly variables?: GraphQLOpVariables<K>;
      readonly raw?: false;
    },
  ): Promise<GraphQLOpResponse<K>>;
  graphql(
    operationNameOrAliases: string | readonly string[],
    options?: GraphQLCallOptions,
  ): Promise<unknown>;
  async graphql(
    operationNameOrAliases: string | readonly string[],
    options: GraphQLCallOptions = {},
  ): Promise<unknown> {
    const maxRateRetries = this.options.retryOnRateLimit
      ? Math.max(0, this.options.maxRateLimitRetries ?? DEFAULT_MAX_RATE_LIMIT_RETRIES)
      : 0;
    const maxWaitMs = this.options.maxRateLimitWaitMs ?? DEFAULT_MAX_RATE_LIMIT_WAIT_MS;
    const cooldownMs = this.options.catalogRefreshCooldownMs ?? DEFAULT_REFRESH_COOLDOWN_MS;

    const attempt = async (
      allowStaleRetry: boolean,
      rateAttempt: number,
      allowPasswordRetry: boolean,
    ): Promise<unknown> => {
      const debugTiming = process.env.DEBUG_TIMING === "1";
      const tCat = performance.now();
      const index = await this.ensureCatalog();
      if (debugTiming) {
        process.stderr.write(
          `[timing] graphql.ensureCatalog: ${Math.round(performance.now() - tCat)}ms\n`,
        );
      }
      const op = index.requireOperation(operationNameOrAliases);
      const isNonPersisted = !op.id && Boolean(op.text);
      const gqlElapsed = startTimer();
      const method =
        options.method ??
        (op.request.method === "POST" ||
        op.kind === "mutation" ||
        op.metadata.forcePost ||
        op.metadata.getSendVariables ||
        isNonPersisted
          ? "POST"
          : "GET");

      const providerKeys = op.providedVariables ?? [];
      const resolvedProviders = resolveProvidedVariables(providerKeys, {
        isLoggedIn: this.isAuthenticated,
        flags: this.flatFlags,
        bindings: index.getProviderBindings(),
        overrides: options.providers,
      });

      const conditionDefaults: Record<string, unknown> = {};
      for (const reqArg of op.requiredArguments ?? []) {
        if (reqArg.isConditionBoolean) {
          conditionDefaults[reqArg.name] =
            typeof reqArg.defaultValue === "boolean" ? reqArg.defaultValue : false;
        }
      }

      const mergedVariables = stripUndefined({
        ...conditionDefaults,
        ...resolvedProviders,
        ...options.variables,
      });

      const endpointOverride = options.graphqlEndpoint ?? this.options.graphqlEndpoint;
      const baseEndpoint = (
        endpointOverride ??
        index.raw.graphql.endpoint ??
        `${DEFAULT_API_ORIGIN}/graphql`
      ).replace(/\/+$/, "");
      const baseUrl =
        endpointOverride || !op.url
          ? op.id
            ? `${baseEndpoint}/${op.id}/${op.name}`
            : baseEndpoint
          : op.url;

      let url = baseUrl;
      let body: string | null = null;
      const headers = mergeHeaders(op.metadata.headers, options.headers);

      // Multi-account takes precedence and suppresses delegation headers.
      if (this.multiUserId) {
        headers["x-web-auth-multi-user-id"] = this.multiUserId;
        delete headers["x-act-as-user-id"];
        delete headers["x-contributor-version"];
      } else if (op.metadata.asLoggedInAccount) {
        // In X's fetcher, `asLoggedInAccount: true` suppresses delegation headers rather than gating auth.
        delete headers["x-act-as-user-id"];
        delete headers["x-contributor-version"];
      } else if (this.actAsUserId && !headers["x-act-as-user-id"]) {
        headers["x-act-as-user-id"] = this.actAsUserId;
        if (!headers["x-contributor-version"]) {
          headers["x-contributor-version"] = "1";
        }
      }

      if (method === "GET") {
        const query: Record<string, string> = {
          variables: JSON.stringify(mergedVariables),
        };
        if (options.features) {
          query.features = JSON.stringify(options.features);
        }
        if (options.fieldToggles) {
          query.fieldToggles = JSON.stringify(options.fieldToggles);
        }
        url = buildUrlWithQuery(baseUrl, query);
      } else {
        headers["content-type"] = "application/json";
        body = JSON.stringify(
          isNonPersisted
            ? {
                query: op.text,
                variables: mergedVariables,
                ...(options.features ? { features: options.features } : {}),
                ...(options.fieldToggles ? { fieldToggles: options.fieldToggles } : {}),
              }
            : {
                queryId: op.id,
                variables: mergedVariables,
                ...(options.features ? { features: options.features } : {}),
                ...(options.fieldToggles ? { fieldToggles: options.fieldToggles } : {}),
              },
        );
      }

      this.logger.debug(
        {
          op: op.name,
          queryId: op.id ?? null,
          kind: op.kind,
          method,
          rateAttempt,
          allowStaleRetry,
        },
        "graphql request",
      );
      const resp = await this.transport.request({
        method,
        url,
        headers,
        body,
        requireAuth: options.requireAuth,
        keepalive: options.keepalive ?? op.metadata.keepalive,
        timeoutMs: options.timeoutMs,
        signTransactionId: true,
      });

      const rateLimit = this.notifyResponse(method, resp);
      const gqlErrors = parseGraphQLErrors(resp.json);
      this.logger.debug(
        {
          op: op.name,
          method,
          status: resp.status,
          ok: resp.ok,
          elapsedMs: gqlElapsed(),
          errorCount: gqlErrors.length,
          rateLimitRemaining: rateLimit.remaining,
          rateLimitLimit: rateLimit.limit,
        },
        "graphql response",
      );
      const hasData = Boolean(
        resp.json &&
        typeof resp.json === "object" &&
        (resp.json as { readonly data?: unknown }).data !== undefined &&
        (resp.json as { readonly data?: unknown }).data !== null,
      );

      if (resp.status === 429) {
        if (rateAttempt < maxRateRetries) {
          await new Promise((res) =>
            setTimeout(res, computeRateLimitWaitMs(rateLimit, rateAttempt, maxWaitMs)),
          );
          return attempt(allowStaleRetry, rateAttempt + 1, allowPasswordRetry);
        }
        throw new TwitterRateLimitError(
          gqlErrors[0]?.message ?? `GraphQL ${op.name} rate limited (HTTP 429)`,
          {
            status: resp.status,
            url: resp.url,
            errors: gqlErrors,
            body: resp.json ?? resp.text,
            rateLimit,
          },
        );
      }

      if (!resp.ok || (!hasData && gqlErrors.length > 0)) {
        const message =
          gqlErrors[0]?.message ?? `GraphQL ${op.name} failed with HTTP ${resp.status}`;
        const err = new TwitterApiError(message, {
          status: resp.status,
          url: resp.url,
          errors: gqlErrors,
          body: resp.json ?? resp.text,
          rateLimit,
        });
        await this.maybeNotifyBounce(err, headers, options.deferBounceCheck);
        if (
          allowPasswordRetry &&
          err.needsPasswordVerification &&
          this.options.onPasswordRequired
        ) {
          const password = await this.options.onPasswordRequired({ url: resp.url, error: err });
          if (typeof password === "string" && password.length > 0) {
            await this.account.elevate(password);
            return attempt(allowStaleRetry, rateAttempt, false);
          }
        }
        const cooldownElapsed = Date.now() - this.lastCatalogRefreshMs >= cooldownMs;
        if (
          allowStaleRetry &&
          cooldownElapsed &&
          options.retryOnStale !== false &&
          this.runtime &&
          err.isLikelyStaleOperation
        ) {
          await this.refreshCatalog({ force: true });
          return attempt(false, rateAttempt, allowPasswordRetry);
        }
        throw err;
      }

      return options.raw ? resp : (resp.json ?? resp.text);
    };

    return attempt(Boolean(this.runtime), 0, true);
  }

  /** Execute any REST request (`/1.1/*`, `/2/*`, `/i/api/*`, or custom `host`). */
  rest<P extends keyof TwitterRestRegistry>(
    path: P,
    options?: Omit<RestCallOptions, "raw"> & { readonly raw?: false },
  ): Promise<RestPathResponse<P>>;
  rest(path: string, options?: RestCallOptions): Promise<unknown>;
  async rest(path: string, options: RestCallOptions = {}): Promise<unknown> {
    const method = options.method ?? "GET";
    const host = options.host ?? DEFAULT_API_ORIGIN;
    const baseUrl = path.startsWith("http")
      ? path
      : `${host}${path.startsWith("/") ? "" : "/"}${path}`;
    const url = buildUrlWithQuery(baseUrl, options.query);
    const headers = mergeHeaders({}, options.headers);
    if (this.multiUserId && !path.includes("/account/multi/")) {
      headers["x-web-auth-multi-user-id"] = this.multiUserId;
      delete headers["x-act-as-user-id"];
      delete headers["x-contributor-version"];
    } else if (
      this.actAsUserId &&
      !path.includes("/account/multi/") &&
      !headers["x-act-as-user-id"]
    ) {
      headers["x-act-as-user-id"] = this.actAsUserId;
      if (!headers["x-contributor-version"]) {
        headers["x-contributor-version"] = "1";
      }
    }

    let body: string | Uint8Array | null = null;
    let formFields: Record<string, string> | undefined;

    if (options.contentType === "form" && options.body && typeof options.body === "object") {
      formFields = {};
      for (const [k, v] of Object.entries(options.body as Record<string, unknown>)) {
        if (v !== undefined && v !== null)
          formFields[k] =
            typeof v === "object"
              ? JSON.stringify(v)
              : String(v as string | number | boolean | bigint | symbol);
      }
    } else if (options.body instanceof Uint8Array) {
      body = options.body;
    } else if (
      options.contentType === "json" ||
      (options.body !== undefined && options.contentType !== "multipart")
    ) {
      if (!headers["content-type"]) headers["content-type"] = "application/json";
      body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    }

    const maxRateRetries = this.options.retryOnRateLimit
      ? Math.max(0, this.options.maxRateLimitRetries ?? DEFAULT_MAX_RATE_LIMIT_RETRIES)
      : 0;
    const maxWaitMs = this.options.maxRateLimitWaitMs ?? DEFAULT_MAX_RATE_LIMIT_WAIT_MS;

    const execute = async (rateAttempt: number, allowPasswordRetry: boolean): Promise<unknown> => {
      const elapsed = startTimer();
      this.logger.debug(
        { method, path, host, rateAttempt, hasBody: body !== null || Boolean(formFields) },
        "rest request",
      );
      const resp = await this.transport.request({
        method,
        url,
        headers,
        body,
        ...(formFields ? { formFields } : {}),
        ...(options.multipart ? { multipart: options.multipart } : {}),
        signTransactionId: options.signTransactionId ?? true,
        requireAuth: options.requireAuth,
        keepalive: options.keepalive,
        timeoutMs: options.timeoutMs,
      });

      const rateLimit = this.notifyResponse(method, resp);
      this.logger.debug(
        {
          method,
          path,
          status: resp.status,
          ok: resp.ok,
          elapsedMs: elapsed(),
          rateLimitRemaining: rateLimit.remaining,
          rateLimitLimit: rateLimit.limit,
        },
        "rest response",
      );

      if (resp.status === 429) {
        if (rateAttempt < maxRateRetries) {
          const waitMs = computeRateLimitWaitMs(rateLimit, rateAttempt, maxWaitMs);
          this.logger.warn({ method, path, rateAttempt, waitMs }, "rest 429 retrying");
          await new Promise((res) => setTimeout(res, waitMs));
          return execute(rateAttempt + 1, allowPasswordRetry);
        }
        throw new TwitterRateLimitError(`REST ${method} ${path} rate limited (HTTP 429)`, {
          status: resp.status,
          url: resp.url,
          errors: parseGraphQLErrors(resp.json),
          body: resp.json ?? resp.text,
          rateLimit,
        });
      }

      if (!resp.ok) {
        const err = new TwitterApiError(`REST ${method} ${path} failed with HTTP ${resp.status}`, {
          status: resp.status,
          url: resp.url,
          errors: parseGraphQLErrors(resp.json),
          body: resp.json ?? resp.text,
          rateLimit,
        });
        this.logger.warn(
          { method, path, status: resp.status, error: serializeError(err) },
          "rest error",
        );
        await this.maybeNotifyBounce(err, headers, options.deferBounceCheck);
        if (
          allowPasswordRetry &&
          !path.includes("verify_password.json") &&
          err.needsPasswordVerification &&
          this.options.onPasswordRequired
        ) {
          const password = await this.options.onPasswordRequired({ url: resp.url, error: err });
          if (typeof password === "string" && password.length > 0) {
            await this.account.elevate(password);
            return execute(rateAttempt, false);
          }
        }
        throw err;
      }

      return options.raw ? resp : (resp.json ?? resp.text);
    };

    return execute(0, true);
  }

  /** Issue a unary gRPC-Web request (`application/grpc-web+proto` or `+json`). */
  grpcWeb(options: GrpcWebCallOptions): Promise<DecodedGrpcWebResponse> {
    return callGrpcWeb(this, {
      ...options,
      logger: options.logger ?? this.logger.child({ module: "grpc-web" }),
    });
  }

  /** Stream newline-delimited JSON using headers signed by `@drktgh/virtual`. */
  streamNdjson<T = unknown>(req: StreamRequest): AsyncGenerator<T, void, void> {
    return parseNdjsonStream<T>(openSignedStream(this.transport, req), req.signal);
  }

  /** Stream Server-Sent Events (SSE) using headers signed by `@drktgh/virtual`. */
  streamSse(req: StreamRequest): AsyncGenerator<SseEvent, void, void> {
    return parseSseStream(openSignedStream(this.transport, req), req.signal);
  }

  /** Open a WebSocket authenticated with `@drktgh/virtual` cookies and signed headers. */
  openWebSocket(
    url: string,
    options?: {
      readonly headers?: Readonly<Record<string, string>>;
      readonly protocols?: string | readonly string[];
    },
  ): Promise<WebSocket> {
    return openSignedWebSocket(this.transport, url, {
      ...options,
      logger: this.logger.child({ module: "streaming" }),
    });
  }

  /** Report active identity, TLS backend (`rustls` vs BoringSSL/JA4), and streaming capabilities. */
  capabilities(): TransportCapabilities {
    return detectBridgeCapabilities({
      identity: this.identityProfile,
      browser: this.options.browser ?? this.identityProfile.defaultBrowser,
      bridgeBinaryPath: this.runtime?.resolvedBridgeBinaryPath ?? null,
      tlsPreference: this.options.tlsProfile ?? "auto",
      isCustomTransport: this.runtime === null,
    });
  }

  /** Return underlying `@drktgh/virtual` session diagnostics. */
  async diagnose(): Promise<DiagnoseReport> {
    if (!this.runtime) {
      throw new TwitterAuthError("Configured transport does not support session diagnostics");
    }
    return this.runtime.diagnose();
  }

  /** Export recorded network traffic as a HAR 1.2 JSON string. */
  async exportHar(): Promise<string> {
    if (!this.runtime) {
      throw new TwitterAuthError("Configured transport does not support HAR export");
    }
    return this.runtime.exportHar();
  }

  /** Fork this warm client session into an independent {@link TwitterClient}. */
  async fork(): Promise<TwitterClient> {
    if (!this.runtime) {
      throw new TwitterAuthError("Configured transport does not support session forking");
    }
    const forkedRuntime = await this.runtime.fork();
    const child = new TwitterClient(
      {
        ...this.options,
        ...(this.catalogIndex ? { catalog: this.catalogIndex.raw } : {}),
        featureFlags: this.flatFlags,
      },
      forkedRuntime,
    );
    child.flagsSnapshot = this.flagsSnapshot;
    child.lastCatalogRefreshMs = this.lastCatalogRefreshMs;
    return child;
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
    this.logger.debug("client closing");
    if (this.transport.close) {
      await this.transport.close();
    }
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }

  private ensureStartupDefaultsLoaded(index: CatalogIndex): void {
    const hasDefaults = this.flagsSnapshot && this.flagsSnapshot.summary.default > 0;
    if (hasDefaults || this.options.featureFlags) return;
    const startupSrc = index.readStartupBundleSource();
    if (!startupSrc) return;
    const defaults = extractFeatureSwitchDefaults(startupSrc);
    if (Object.keys(defaults.defaults).length === 0) return;
    const merged = mergeFeatureFlags({
      bundleUrl: this.flagsSnapshot?.bundleUrl ?? index.raw.startupChunk ?? null,
      settingsVersion: this.flagsSnapshot?.settingsVersion ?? null,
      defaults,
      runtimeFlags: this.flatFlags,
    });
    this.flagsSnapshot = merged;
    this.flatFlags = flattenFeatureFlags(merged);
    if (this.featureFlagsPath) {
      saveFeatureFlagsFile(this.featureFlagsPath, merged);
    }
  }

  private async maybeNotifyBounce(
    err: TwitterApiError,
    headers: Readonly<Record<string, string>>,
    deferCallOverride?: boolean,
  ): Promise<void> {
    if (!err.isBounced || !this.options.onBounce) return;
    if (deferCallOverride ?? this.options.deferBounceCheck) return;
    if (headers["x-web-auth-multi-user-id"]) return;
    await this.options.onBounce({
      code: err.primaryCode,
      location: err.bounceLocation ?? "/account/access",
      notSuppressible: err.bounceNotSuppressible,
      url: err.url,
      error: err,
    });
  }

  private notifyResponse(method: string, resp: TransportResponse): RateLimitInfo {
    const rateLimit = resp.rateLimit ?? parseRateLimitHeaders(resp.headers);
    if (this.options.onResponse) {
      this.options.onResponse({
        method,
        url: resp.url,
        status: resp.status,
        ok: resp.ok,
        headers: resp.headers,
        rateLimit,
      });
    }
    return rateLimit;
  }

  private requireCatalog(): CatalogIndex {
    if (!this.catalogIndex) {
      throw new TwitterCatalogError(
        "API catalog is not loaded yet. Call client.ensureCatalog() or pass options.catalog.",
      );
    }
    return this.catalogIndex;
  }
}

/** Convenience factory creating a new {@link TwitterClient}. */
export function createTwitterClient(options?: TwitterClientOptions): TwitterClient {
  return new TwitterClient(options);
}
