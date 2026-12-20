/** Strict domain models returned by `@drktgh/twitter` namespaces. */

export interface UserStats {
  readonly followers: number;
  readonly following: number;
  readonly tweets: number;
  readonly likes: number;
  readonly media: number;
  readonly listed: number;
}

export interface UserRelationship {
  readonly following: boolean;
  readonly followedBy: boolean;
  readonly blocking: boolean;
  readonly blockedBy: boolean;
  readonly muting: boolean;
  readonly followRequestSent: boolean;
}

export interface User {
  readonly id: string;
  readonly username: string;
  readonly name: string;
  readonly description: string;
  readonly location: string | null;
  readonly url: string | null;
  readonly avatarUrl: string | null;
  readonly avatarOriginalUrl: string | null;
  readonly bannerUrl: string | null;
  readonly createdAt: string | null;
  readonly verified: boolean;
  readonly isBlueVerified: boolean;
  readonly verifiedType: string | null;
  readonly protected: boolean;
  readonly stats: UserStats;
  readonly relationship: UserRelationship;
  readonly raw: unknown;
}

export interface TweetMediaVariant {
  readonly bitrate?: number;
  readonly contentType: string;
  readonly url: string;
}

export interface TweetMedia {
  readonly id: string;
  readonly type: "photo" | "video" | "animated_gif" | "unknown";
  readonly url: string;
  readonly altText: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly variants: readonly TweetMediaVariant[];
}

export interface TweetUrlEntity {
  readonly url: string;
  readonly expandedUrl: string;
  readonly displayUrl: string;
}

export interface TweetMentionEntity {
  readonly id: string;
  readonly username: string;
  readonly name: string;
}

export interface TweetStats {
  readonly likes: number;
  readonly retweets: number;
  readonly replies: number;
  readonly quotes: number;
  readonly bookmarks: number;
  readonly views: number | null;
}

export interface TweetViewerState {
  readonly liked: boolean;
  readonly retweeted: boolean;
  readonly bookmarked: boolean;
}

export interface Tweet {
  readonly id: string;
  readonly text: string;
  readonly createdAt: string | null;
  readonly lang: string | null;
  readonly author: User | null;
  readonly conversationId: string | null;
  readonly inReplyToTweetId: string | null;
  readonly inReplyToUserId: string | null;
  readonly quotedTweet: Tweet | null;
  readonly retweetedTweet: Tweet | null;
  readonly media: readonly TweetMedia[];
  readonly urls: readonly TweetUrlEntity[];
  readonly hashtags: readonly string[];
  readonly mentions: readonly TweetMentionEntity[];
  readonly stats: TweetStats;
  readonly viewer: TweetViewerState;
  readonly isNoteTweet: boolean;
  readonly raw: unknown;
}

export interface TimelinePage<T = Tweet> {
  readonly items: readonly T[];
  readonly cursorTop: string | null;
  readonly cursorBottom: string | null;
  readonly raw: unknown;
}

export interface TweetDetailResult {
  readonly tweet: Tweet | null;
  readonly replies: readonly Tweet[];
  readonly cursorTop: string | null;
  readonly cursorBottom: string | null;
  readonly raw: unknown;
}

export interface TwitterList {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly isPrivate: boolean;
  readonly memberCount: number;
  readonly subscriberCount: number;
  readonly following: boolean;
  readonly owner: User | null;
  readonly raw: unknown;
}

export interface NotificationItem {
  readonly id: string;
  readonly timestampMs: string | null;
  readonly message: string;
  readonly icon: string | null;
  readonly tweetIds: readonly string[];
  readonly userIds: readonly string[];
  readonly raw: unknown;
}

export interface TrendItem {
  readonly name: string;
  readonly query: string | null;
  readonly context: string | null;
  readonly tweetCount: number | null;
  readonly rank: number | null;
  readonly raw: unknown;
}

export interface MediaUploadResult {
  readonly mediaId: string;
  readonly size: number;
  readonly expiresAfterSecs: number | null;
  readonly processingState: string | null;
  readonly raw: unknown;
}

export interface AccountSettings {
  readonly screenName: string | null;
  readonly language: string | null;
  readonly protected: boolean;
  readonly discoverableByEmail: boolean;
  readonly raw: unknown;
}
