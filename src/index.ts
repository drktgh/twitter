export { TwitterClient, createTwitterClient } from "./client.ts";

export {
  TwitterApiError,
  TwitterAuthError,
  TwitterCatalogError,
  TwitterError,
  type GraphQLErrorEntry,
} from "./errors.ts";

export {
  CatalogIndex,
  discoverCatalog,
  discoverEntryUrl,
  extractChunkRefs,
  extractFeatureSwitchDefaults,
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
  type RequestHeaderTemplate,
  type RequestTemplate,
  type ResolveProvidersContext,
  type XApiCatalog,
} from "./discovery/index.ts";

export {
  parseList,
  parseNotifications,
  parseTimeline,
  parseTrends,
  parseTweet,
  parseUser,
  parseUserTimeline,
} from "./models/parsers.ts";

export type {
  AccountSettings,
  MediaUploadResult,
  NotificationItem,
  TimelinePage,
  TrendItem,
  Tweet,
  TweetDetailResult,
  TweetMedia,
  TweetMediaVariant,
  TweetMentionEntity,
  TweetStats,
  TweetUrlEntity,
  TweetViewerState,
  TwitterList,
  User,
  UserRelationship,
  UserStats,
} from "./models/types.ts";

export type { AccountNamespace } from "./namespaces/account.ts";
export type { BookmarksNamespace } from "./namespaces/bookmarks.ts";
export type { ListsNamespace, ListUpdateOptions } from "./namespaces/lists.ts";
export type { MediaNamespace } from "./namespaces/media.ts";
export type {
  NotificationTimelineType,
  NotificationsNamespace,
} from "./namespaces/notifications.ts";
export type { SearchNamespace, SearchProduct, SearchTweetsOptions } from "./namespaces/search.ts";
export type { HomeTimelineOptions, TimelinesNamespace } from "./namespaces/timelines.ts";
export type { TrendsNamespace } from "./namespaces/trends.ts";
export type {
  TweetCreateOptions,
  TweetThreadItem,
  TweetsNamespace,
} from "./namespaces/tweets.ts";
export type { UsersNamespace } from "./namespaces/users.ts";

export {
  VirtualRuntime,
  VirtualTwitterTransport,
  createTxIdGenerator,
  discoverCastleAndAuth,
  discoverTxIdModuleUrl,
  loginWithCastleJetfuel,
  type CastleDiscovery,
  type CastleLoginResult,
  type TxIdGenerator,
  type VirtualRuntimeOptions,
} from "./runtime/index.ts";

export type {
  GraphQLCallOptions,
  LoginCredentials,
  LoginResult,
  MediaUploadOptions,
  PageOptions,
  RestCallOptions,
  TransportMultipartField,
  TransportRequest,
  TransportResponse,
  TwitterClientOptions,
  TwitterTransport,
} from "./types.ts";
