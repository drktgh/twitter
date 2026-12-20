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
  CatalogIndex,
  discoverCatalog,
  discoverEntryUrl,
  extractChunkRefs,
  extractFeatureSwitchDefaults,
  extractOperationArgsFromSource,
  extractProviderBindings,
  flattenFeatureFlags,
  loadCatalogFile,
  loadFeatureFlagsFile,
  mergeFeatureFlags,
  normalizeFlagKey,
  parseRelayOperations,
  parseRestEndpoints,
  resolveProvidedVariables,
  saveCatalogFile,
  saveFeatureFlagsFile,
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
export type { BookmarksNamespace } from "./namespaces/bookmarks.ts";
export type { ListsNamespace, ListUpdateOptions } from "./namespaces/lists.ts";
export type { MediaNamespace, MediaSubtitleEntry } from "./namespaces/media.ts";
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
  discoverCastleAndAuth,
  discoverTxIdModuleUrl,
  loginWithCastleJetfuel,
  mergeHeaders,
  normalizeClientLanguage,
  resolveDefaultBridgeBinary,
  type CastleDiscovery,
  type CastleLoginResult,
  type JetfuelDecodedStep,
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
  TransportMultipartField,
  TransportRequest,
  TransportResponse,
  TwitterClientOptions,
  TwitterTransport,
} from "./types.ts";
