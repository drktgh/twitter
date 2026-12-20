import { parseTimeline, parseTweet, parseUserTimeline } from "../models/parsers.ts";
import type { TimelinePage, Tweet, TweetDetailResult, User } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import { getPath, type ClientCore } from "./index.ts";

export interface TweetCreateOptions {
  readonly replyTo?: string;
  readonly quoteTweetId?: string;
  readonly mediaIds?: readonly string[];
  readonly sensitive?: boolean;
  readonly conversationControl?: "ByInvitation" | "Community" | (string & {});
  readonly editTweetId?: string;
  readonly batch?: "BatchFirst" | "BatchSubsequent";
  readonly variables?: Readonly<Record<string, unknown>>;
  readonly providers?: Readonly<Record<string, unknown>>;
}

export type TweetThreadItem = string | (TweetCreateOptions & { readonly text: string });

export interface TweetsNamespace {
  get(tweetId: string, options?: { readonly providers?: Readonly<Record<string, unknown>> }): Promise<Tweet | null>;
  detail(tweetId: string, options?: { readonly withImmersiveTweet?: boolean; readonly providers?: Readonly<Record<string, unknown>> }): Promise<TweetDetailResult>;
  create(text: string, options?: TweetCreateOptions): Promise<Tweet | null>;
  createNote(text: string, options?: TweetCreateOptions): Promise<Tweet | null>;
  createThread(items: readonly TweetThreadItem[]): Promise<readonly (Tweet | null)[]>;
  delete(tweetId: string): Promise<boolean>;
  like(tweetId: string): Promise<unknown>;
  unlike(tweetId: string): Promise<unknown>;
  retweet(tweetId: string): Promise<unknown>;
  unretweet(tweetId: string): Promise<unknown>;
  favoriters(tweetId: string, options?: PageOptions & { readonly enableRanking?: boolean }): Promise<TimelinePage<User>>;
  retweeters(tweetId: string, options?: PageOptions & { readonly enableRanking?: boolean }): Promise<TimelinePage<User>>;
}

function buildCreateVariables(text: string, options: TweetCreateOptions): Record<string, unknown> {
  const mediaEntities = (options.mediaIds ?? []).map((id) => ({
    media_id: id,
    tagged_users: [],
  }));
  return {
    tweet_text: text,
    media: {
      media_entities: mediaEntities,
      possibly_sensitive: options.sensitive ?? false,
    },
    semantic_annotation_ids: [],
    ...(options.replyTo
      ? { reply: { in_reply_to_tweet_id: options.replyTo, exclude_reply_user_ids: [] } }
      : {}),
    ...(options.quoteTweetId
      ? { attachment_url: `https://x.com/i/status/${options.quoteTweetId}` }
      : {}),
    ...(options.conversationControl
      ? { conversation_control: { mode: options.conversationControl } }
      : {}),
    ...(options.editTweetId
      ? { edit_options: { previous_tweet_id: options.editTweetId }, isEdit: true }
      : {}),
    ...(options.batch ? { batch_compose: options.batch } : {}),
    ...options.variables,
  };
}

export function createTweetsNamespace(core: ClientCore): TweetsNamespace {
  const ns: TweetsNamespace = {
    async get(tweetId, options) {
      const raw = await core.graphql("TweetResultByRestId", {
        variables: { tweetId, restId: tweetId },
        providers: options?.providers,
      });
      const node = getPath(raw, "data", "tweet_result_by_rest_id", "result") ?? getPath(raw, "data", "tweetResult", "result");
      return node ? parseTweet(node) : null;
    },

    async detail(tweetId, options) {
      const raw = await core.graphql("TweetDetail", {
        variables: {
          restId: tweetId,
          withFocalTweet: true,
          withImmersiveTweet: options?.withImmersiveTweet ?? false,
        },
        providers: options?.providers,
      });
      const page = parseTimeline(raw);
      const focal = page.items.find((t) => t.id === tweetId) ?? parseTweet(getPath(raw, "data", "tweet_result_by_rest_id", "result"));
      const replies = focal ? page.items.filter((t) => t.id !== focal.id) : page.items;
      return {
        tweet: focal,
        replies,
        cursorTop: page.cursorTop,
        cursorBottom: page.cursorBottom,
        raw,
      };
    },

    async create(text, options = {}) {
      const raw = await core.graphql("CreateTweet", {
        method: "POST",
        requireAuth: true,
        variables: buildCreateVariables(text, options),
        providers: options.providers,
      });
      const node = getPath(raw, "data", "create_tweet", "tweet_results", "result");
      return node ? parseTweet(node) : null;
    },

    async createNote(text, options = {}) {
      const raw = await core.graphql(["createTweetNoteTweetMutation", "CreateNoteTweet"], {
        method: "POST",
        requireAuth: true,
        variables: buildCreateVariables(text, options),
        providers: options.providers,
      });
      const node =
        getPath(raw, "data", "notetweet_create", "tweet_results", "result") ??
        getPath(raw, "data", "create_tweet", "tweet_results", "result");
      return node ? parseTweet(node) : null;
    },

    async createThread(items) {
      const results: Array<Tweet | null> = [];
      let prevId: string | undefined;
      for (let i = 0; i < items.length; i += 1) {
        const entry = items[i];
        if (!entry) continue;
        const text = typeof entry === "string" ? entry : entry.text;
        const opts: TweetCreateOptions = typeof entry === "string" ? {} : entry;
        const tweet = await ns.create(text, {
          ...opts,
          ...(prevId ? { replyTo: prevId } : {}),
          ...(items.length > 1 ? { batch: i === 0 ? "BatchFirst" : "BatchSubsequent" } : {}),
        });
        results.push(tweet);
        if (tweet?.id) prevId = tweet.id;
      }
      return results;
    },

    async delete(tweetId) {
      const raw = await core.graphql(["deleteTweetMutation", "DeleteTweet"], {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
      return Boolean(getPath(raw, "data", "delete_tweet"));
    },

    like(tweetId) {
      return core.graphql("FavoriteTweet", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId, engagementRequest: null },
      });
    },

    unlike(tweetId) {
      return core.graphql(["likeButtonControlUnfavoriteMutation", "UnfavoriteTweet"], {
        method: "POST",
        requireAuth: true,
        variables: { tweetId, engagementRequest: null },
      });
    },

    retweet(tweetId) {
      return core.graphql("CreateRetweet", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId, engagementRequest: null },
      });
    },

    unretweet(tweetId) {
      return core.graphql(["retweetButtonUnretweetMutation", "DeleteRetweet"], {
        method: "POST",
        requireAuth: true,
        variables: { tweetId, engagementRequest: null },
      });
    },

    async favoriters(tweetId, options = {}) {
      const raw = await core.graphql(["tweetFavoritersQuery", "Favoriters"], {
        requireAuth: true,
        variables: {
          tweetId,
          count: options.count ?? 20,
          enableRanking: options.enableRanking ?? false,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseUserTimeline(raw);
    },

    async retweeters(tweetId, options = {}) {
      const raw = await core.graphql(["tweetRetweetersQuery", "Retweeters"], {
        requireAuth: true,
        variables: {
          tweetId,
          count: options.count ?? 20,
          enableRanking: options.enableRanking ?? false,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseUserTimeline(raw);
    },
  };

  return ns;
}
