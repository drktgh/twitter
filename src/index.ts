export { TwitterClient, createTwitterClient } from "./client.ts";

export {
  BOUNCER_ERROR_CODES,
  EDIT_INELIGIBLE_ERROR_CODES,
  FATAL_AUTH_ERROR_CODES,
  FATAL_LOGOUT_ERROR_CODES,
  RATE_LIMIT_ERROR_CODES,
  SUSPENDED_ERROR_CODES,
  XErrorCode,
  X_ERROR_NAME_BY_CODE,
  extractErrorCodesFromSource,
  getXErrorName,
  type XErrorCodeName,
  type XErrorCodeValue,
} from "./error-codes.ts";

export {
  TwitterApiError,
  TwitterAuthError,
  TwitterCatalogError,
  TwitterError,
  TwitterRateLimitError,
  parseRateLimitHeaders,
  type GraphQLErrorEntry,
  type RateLimitInfo,
} from "./errors.ts";

export { collectPages, paginate, type PaginateOptions } from "./pagination.ts";

export {
  buildWebSessionBindHeaders,
  decodeProtoFields,
  decodeVarint,
  decryptAesGcm,
  deriveSharedAesKey,
  encodeProtoFields,
  encodeVarint,
  encryptAesGcm,
  exportPublicKeyRaw,
  exportPublicKeySpkiBase64,
  generateEcdhKeyPair,
  generateEcdsaSessionKeyPair,
  importPublicKeyRaw,
  rawEcdsaToDer,
  signSessionBindMessage,
  type ProtoFieldValue,
} from "./crypto/e2ee.ts";

export {
  CatalogIndex,
  DEFAULT_JUICEBOX_REALMS,
  DEFAULT_XCALLS_BATCH_URL,
  DEFAULT_XCALLS_MANIFEST_URL,
  DEFAULT_XCHAT_MANIFEST_URL,
  DEFAULT_XCHAT_MEDIA_BASE_URL,
  DEFAULT_XCHAT_MEDIA_UPLOAD_URL,
  DEFAULT_XCHAT_WS_URL,
  discoverCatalog,
  discoverEntryUrl,
  discoverFederatedRemote,
  extractCallSiteMetadata,
  extractChunkRefs,
  extractFeatureSwitchDefaults,
  extractOperationArgsFromSource,
  extractProviderBindings,
  flattenFeatureFlags,
  generateCatalogTypes,
  generateCatalogTypesToFile,
  loadCatalogFile,
  loadFeatureFlagsFile,
  loadFederatedCatalogFile,
  mergeFeatureFlags,
  normalizeFlagKey,
  parseFederatedChunkSignals,
  parseFederatedManifest,
  parseKotlinApolloOperations,
  parseRelayOperations,
  parseRestEndpoints,
  resolveProvidedVariables,
  saveCatalogFile,
  saveFeatureFlagsFile,
  saveFederatedCatalogFile,
  type CatalogCodegenOptions,
  type DiscoverCatalogOptions,
  type DiscoverFederatedOptions,
  type DiscoveredGraphQLOperation,
  type DiscoveredRestEndpoint,
  type FeatureFlagEntry,
  type FeatureFlagSource,
  type FeatureFlagsSnapshot,
  type FeatureSwitchDefaults,
  type FeatureValue,
  type FederatedChunkSignals,
  type FederatedRemoteCatalog,
  type OperationMetadata,
  type ParsedFederatedManifest,
  type ProviderBinding,
  type RequestHeaderTemplate,
  type RequestTemplate,
  type RequiredArgumentDef,
  type ResolveProvidersContext,
  type XApiCatalog,
} from "./discovery/index.ts";

export {
  findInstructions,
  parseAbbreviatedCount,
  parseCard,
  parseLimitedActions,
  parseList,
  parseNotifications,
  parseTimeline,
  parseTrends,
  parseTweet,
  parseUser,
  parseUserTimeline,
  type ParseTimelineOptions,
  type ParseTweetOptions,
} from "./models/parsers.ts";

export type {
  AccountSettings,
  AiDetectionSource,
  BrandPartnerDisclosure,
  LimitedActionType,
  MediaUploadResult,
  MultiAccountEntry,
  NotificationItem,
  TimelinePage,
  TrendItem,
  Tweet,
  TweetArticleSummary,
  TweetCard,
  TweetCardChoice,
  TweetCommunityNote,
  TweetDetailResult,
  TweetDisclosure,
  TweetEditControl,
  TweetLimitedAction,
  TweetMedia,
  TweetMediaVariant,
  TweetMentionEntity,
  TweetStats,
  TweetTombstone,
  TweetUrlEntity,
  TweetViewerState,
  TweetVisibilityInterstitial,
  TwitterList,
  User,
  UserRelationship,
  UserStats,
} from "./models/types.ts";

export type { AccountNamespace } from "./namespaces/account.ts";
export type { ArticlesNamespace } from "./namespaces/articles.ts";
export type { BookmarksNamespace } from "./namespaces/bookmarks.ts";
export type {
  AdsNamespace,
  DelegatesNamespace,
  DevicesNamespace,
  PremiumNamespace,
  ProfessionalNamespace,
  SubscriptionsNamespace,
  WebPushNamespace,
} from "./namespaces/business.ts";
export type { CashtagChartOptions, CashtagsNamespace } from "./namespaces/cashtags.ts";
export type { CommunitiesNamespace } from "./namespaces/communities.ts";
export type { DmsNamespace } from "./namespaces/dms.ts";
export type { DraftsNamespace } from "./namespaces/drafts.ts";
export type {
  ElectionsNamespace,
  ImmersiveNamespace,
  NewsNamespace,
  ReportNamespace,
  SafetyNamespace,
  SportsNamespace,
  SyndicationNamespace,
  TopicsNamespace,
  TranslateNamespace,
} from "./namespaces/extended.ts";
export {
  SUBSCRIPTION_PRODUCT_IDS,
  canEditList,
  evaluateEditTweetEligibility,
  evaluateTweetAction,
  getCommunityRole,
  isDelegateAdminOnlyRoute,
  isRouteBlockedForDelegate,
  parseViewerClaims,
  parseViewerStanding,
  type AuthorityCheckResult,
  type AuthorityContext,
  type AuthorityHooks,
  type AuthorityNamespace,
  type CommunityViewerRole,
  type EditEligibilityResult,
  type SubscriptionBucket,
  type ViewerEntitlements,
  type ViewerStanding,
} from "./namespaces/authority.ts";
export {
  X_MONEY_HOST,
  X_PAYMENTS_HOST,
  type MoneyAuthHeaders,
  type MoneyNamespace,
} from "./namespaces/money.ts";
export {
  GUEST_PSCP_HOST,
  PROXSEE_HOST,
  PROXSEE_VENDOR_ID,
  type JanusVideoRoomClient,
  type SpacesNamespace,
} from "./namespaces/spaces.ts";
export {
  parseXCallsMediaGrant,
  type XCallSignalSession,
  type XCallsMediaGrant,
  type XCallsNamespace,
  type XChatEnvelope,
  type XChatJuiceboxConfig,
  type XChatNamespace,
} from "./namespaces/xchat.ts";
export type { GrokNamespace, GrokSttOptions, GrokWebSocketOptions } from "./namespaces/grok.ts";
export type { HandlesNamespace } from "./namespaces/handles.ts";
export type { ListsNamespace, ListUpdateOptions } from "./namespaces/lists.ts";
export type { MediaNamespace, MediaSubtitleEntry } from "./namespaces/media.ts";
export type { NotesNamespace } from "./namespaces/notes.ts";
export type {
  NotificationTimelineType,
  NotificationsNamespace,
} from "./namespaces/notifications.ts";
export type {
  SearchNamespace,
  SearchProduct,
  SearchTweetsOptions,
  SearchUsersOptions,
} from "./namespaces/search.ts";
export type { InsightsNamespace, StudioNamespace } from "./namespaces/studio.ts";
export type { HomeTimelineOptions, TimelinesNamespace } from "./namespaces/timelines.ts";
export type { TrendsNamespace } from "./namespaces/trends.ts";
export type {
  TweetCreateOptions,
  TweetDisclosureUpdateOptions,
  TweetPollOptions,
  TweetThreadItem,
  TweetsNamespace,
} from "./namespaces/tweets.ts";
export type { UsersNamespace } from "./namespaces/users.ts";

export {
  GRPC_WEB_DATA_FRAME,
  GRPC_WEB_SERVICES,
  GRPC_WEB_TRAILER_FRAME,
  VirtualRuntime,
  VirtualTwitterTransport,
  bytesToBase64,
  callGrpcWeb,
  createTxIdGenerator,
  decodeGrpcWebFrames,
  decodeJetfuelResponse,
  detectBridgeCapabilities,
  discoverCastleAndAuth,
  discoverTxIdModuleUrl,
  encodeGrpcWebFrame,
  extractEmbeddedProtoDescriptors,
  loginWithCastleJetfuel,
  mergeHeaders,
  normalizeClientLanguage,
  openSignedStream,
  openSignedWebSocket,
  parseNdjsonStream,
  parseSseStream,
  resolveClientIdentity,
  resolveDefaultBridgeBinary,
  type CastleDiscovery,
  type CastleLoginResult,
  type ClientIdentityPreset,
  type DecodedGrpcWebResponse,
  type GrpcWebCallOptions,
  type GrpcWebRestCaller,
  type JetfuelDecodedStep,
  type ResolvedClientIdentity,
  type TlsTransportPreference,
  type TransportCapabilities,
  type TxIdGenerator,
  type VirtualRuntimeOptions,
} from "./runtime/index.ts";

export type {
  AuthChallenge,
  AuthChallengeHandler,
  AuthChallengeKind,
  AuthChallengeResponse,
  BounceInfo,
  GraphQLCallOptions,
  LoginCredentials,
  LoginResult,
  MediaUploadOptions,
  PageOptions,
  ResponseHookInfo,
  RestCallOptions,
  SseEvent,
  StreamRequest,
  TransportMultipartField,
  TransportRequest,
  TransportResponse,
  TwitterClientOptions,
  TwitterTransport,
} from "./types.ts";
