export { TwitterClient, createTwitterClient } from "./client.ts";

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
  decodeProtoFields,
  decodeVarint,
  decryptAesGcm,
  deriveSharedAesKey,
  encodeProtoFields,
  encodeVarint,
  encryptAesGcm,
  exportPublicKeyRaw,
  generateEcdhKeyPair,
  importPublicKeyRaw,
  type ProtoFieldValue,
} from "./crypto/e2ee.ts";

export {
  CatalogIndex,
  discoverCatalog,
  discoverEntryUrl,
  extractChunkRefs,
  extractFeatureSwitchDefaults,
  extractOperationArgsFromSource,
  extractProviderBindings,
  flattenFeatureFlags,
  generateCatalogTypes,
  generateCatalogTypesToFile,
  loadCatalogFile,
  loadFeatureFlagsFile,
  mergeFeatureFlags,
  normalizeFlagKey,
  parseRelayOperations,
  parseRestEndpoints,
  resolveProvidedVariables,
  saveCatalogFile,
  saveFeatureFlagsFile,
  type CatalogCodegenOptions,
  type DiscoverCatalogOptions,
  type DiscoveredGraphQLOperation,
  type DiscoveredRestEndpoint,
  type FeatureFlagEntry,
  type FeatureFlagSource,
  type FeatureFlagsSnapshot,
  type FeatureSwitchDefaults,
  type FeatureValue,
  type OperationMetadata,
  type ProviderBinding,
  type RequestHeaderTemplate,
  type RequestTemplate,
  type ResolveProvidersContext,
  type XApiCatalog,
} from "./discovery/index.ts";

export {
  findInstructions,
  parseAbbreviatedCount,
  parseCard,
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
export type { GrokNamespace } from "./namespaces/grok.ts";
export type { HandlesNamespace } from "./namespaces/handles.ts";
export type { ListsNamespace, ListUpdateOptions } from "./namespaces/lists.ts";
export type { MediaNamespace, MediaSubtitleEntry } from "./namespaces/media.ts";
export type { MoneyAuthHeaders, MoneyNamespace } from "./namespaces/money.ts";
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
export type { SpacesNamespace } from "./namespaces/spaces.ts";
export type { InsightsNamespace, StudioNamespace } from "./namespaces/studio.ts";
export type {
  XCallSignalSession,
  XCallsNamespace,
  XChatEnvelope,
  XChatNamespace,
} from "./namespaces/xchat.ts";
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
  VirtualRuntime,
  VirtualTwitterTransport,
  bytesToBase64,
  createTxIdGenerator,
  decodeJetfuelResponse,
  detectBridgeCapabilities,
  discoverCastleAndAuth,
  discoverTxIdModuleUrl,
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
