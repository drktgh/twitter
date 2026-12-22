import { TwitterApiError } from "../errors.ts";
import { parseTimeline, parseTweet, parseUserTimeline } from "../models/parsers/index.ts";
import type {
  AiDetectionSource,
  TimelinePage,
  Tweet,
  TweetDetailResult,
  User,
} from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import { getPath, type ClientCore } from "./index.ts";

export interface TweetPollOptions {
  readonly choices: readonly string[];
  readonly durationMinutes?: number;
}

export interface TweetDisclosureUpdateOptions {
  readonly paidPartnership?: boolean;
  readonly aiGenerated?: boolean;
  readonly aiDetectionSource?: AiDetectionSource;
  readonly variables?: Readonly<Record<string, unknown>>;
}

export interface TweetCreateOptions {
  readonly replyTo?: string;
  readonly quoteTweetId?: string;
  readonly mediaIds?: readonly string[];
  readonly sensitive?: boolean;
  readonly conversationControl?: "ByInvitation" | "Community" | (string & {});
  readonly editTweetId?: string;
  readonly batch?: "BatchFirst" | "BatchSubsequent";
  readonly paidPartnership?: boolean;
  readonly aiGenerated?: boolean;
  readonly aiDetectionSource?: AiDetectionSource;
  readonly poll?: TweetPollOptions;
  readonly cardUri?: string;
  readonly variables?: Readonly<Record<string, unknown>>;
  readonly providers?: Readonly<Record<string, unknown>>;
}

export type TweetThreadItem = string | (TweetCreateOptions & { readonly text: string });

export interface TweetsNamespace {
  get(
    tweetId: string,
    options?: {
      readonly withFocalTweet?: boolean;
      readonly providers?: Readonly<Record<string, unknown>>;
    },
  ): Promise<Tweet | null>;
  detail(
    tweetId: string,
    options?: {
      readonly withFocalTweet?: boolean;
      readonly withRuxInjections?: boolean;
      readonly withImmersiveTweet?: boolean;
      readonly rankingMode?: "Relevance" | "Recency" | "Likes" | (string & {});
      readonly referrer?: string;
      readonly ruxContext?: string;
      readonly includeAds?: boolean;
      readonly providers?: Readonly<Record<string, unknown>>;
    },
  ): Promise<TweetDetailResult>;
  create(text: string, options?: TweetCreateOptions): Promise<Tweet | null>;
  createNote(text: string, options?: TweetCreateOptions): Promise<Tweet | null>;
  createThread(items: readonly TweetThreadItem[]): Promise<readonly (Tweet | null)[]>;
  delete(tweetId: string): Promise<boolean>;
  like(tweetId: string): Promise<unknown>;
  unlike(tweetId: string): Promise<unknown>;
  retweet(tweetId: string): Promise<unknown>;
  unretweet(tweetId: string): Promise<unknown>;
  pin(tweetId: string): Promise<unknown>;
  unpin(tweetId: string): Promise<unknown>;
  highlight(tweetId: string): Promise<unknown>;
  unhighlight(tweetId: string): Promise<unknown>;
  hideReply(tweetId: string): Promise<unknown>;
  unhideReply(tweetId: string): Promise<unknown>;
  hiddenReplies(rootTweetId: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  editHistory(tweetId: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  updateConversationControl(
    tweetId: string,
    mode: "ByInvitation" | "Community" | "Verified" | (string & {}) | null,
  ): Promise<unknown>;
  quotes(tweetId: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  leaveConversation(tweetId: string): Promise<unknown>;
  appealLabel(postId: string, reason: string): Promise<unknown>;
  searchGifs(
    query: string,
    options?: { readonly cursor?: string; readonly isSearch?: boolean },
  ): Promise<unknown>;
  updateDisclosure(tweetId: string, options: TweetDisclosureUpdateOptions): Promise<unknown>;
  removeDisclosure(tweetId: string, options?: TweetDisclosureUpdateOptions): Promise<unknown>;
  approveBrandPartner(tweetId: string): Promise<unknown>;
  approveBrandPartnerCreator(tweetId: string, userId: string): Promise<unknown>;
  denyBrandPartner(tweetId: string): Promise<unknown>;
  favoriters(
    tweetId: string,
    options?: PageOptions & { readonly enableRanking?: boolean },
  ): Promise<TimelinePage<User>>;
  retweeters(
    tweetId: string,
    options?: PageOptions & { readonly enableRanking?: boolean },
  ): Promise<TimelinePage<User>>;
}

function buildDisclosureFields(options: {
  readonly paidPartnership?: boolean;
  readonly aiGenerated?: boolean;
  readonly aiDetectionSource?: AiDetectionSource;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (options.paidPartnership !== undefined) {
    out.advertising_disclosure = { is_paid_promotion: options.paidPartnership };
  }
  if (options.aiGenerated !== undefined) {
    out.ai_generated_disclosure = {
      has_ai_generated_media: options.aiGenerated,
      ...(options.aiGenerated
        ? { ai_generated_detection_source: options.aiDetectionSource ?? "UserDeclared" }
        : {}),
    };
  }
  return out;
}

function buildCreateVariables(
  text: string,
  options: TweetCreateOptions,
  cardUri?: string,
): Record<string, unknown> {
  const mediaEntities = (options.mediaIds ?? []).map((id) => ({
    media_id: id,
    tagged_users: [],
  }));
  const disclosureOpts = buildDisclosureFields({
    ...(options.paidPartnership ? { paidPartnership: true } : {}),
    ...(options.aiGenerated
      ? { aiGenerated: true, aiDetectionSource: options.aiDetectionSource }
      : {}),
  });
  const resolvedCardUri = cardUri ?? options.cardUri;
  return {
    tweet_text: text,
    media: {
      media_entities: mediaEntities,
      possibly_sensitive: options.sensitive ?? false,
    },
    semantic_annotation_ids: [],
    ...(resolvedCardUri ? { card_uri: resolvedCardUri } : {}),
    ...(Object.keys(disclosureOpts).length > 0
      ? { content_disclosure_options: disclosureOpts }
      : {}),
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
      : { isEdit: false }),
    ...(options.batch ? { batch_compose: options.batch } : {}),
    ...options.variables,
  };
}

async function createPollCard(core: ClientCore, poll: TweetPollOptions): Promise<string> {
  const choices = poll.choices.slice(0, 4);
  if (choices.length < 2) {
    throw new TwitterApiError("Poll must contain between 2 and 4 choices", {
      status: 400,
      url: "https://caps.x.com/v2/cards/create.json",
    });
  }
  const cardData: Record<string, string | number> = {
    "twitter:card": `poll${choices.length}choice_text_only`,
    "twitter:api:api:endpoint": "1",
    "twitter:long:duration_minutes": poll.durationMinutes ?? 1440,
  };
  for (let i = 0; i < choices.length; i += 1) {
    const label = choices[i];
    if (label !== undefined) {
      cardData[`twitter:string:choice${i + 1}_label`] = label;
    }
  }
  const resp = await core.rest("/v2/cards/create.json", {
    host: "https://caps.x.com",
    method: "POST",
    contentType: "form",
    requireAuth: true,
    body: { card_data: JSON.stringify(cardData) },
  });
  const cardUri = getPath(resp, "card_uri");
  if (typeof cardUri !== "string" || !cardUri) {
    throw new TwitterApiError("Poll card creation did not return card_uri", {
      status: 500,
      url: "https://caps.x.com/v2/cards/create.json",
      body: resp,
    });
  }
  return cardUri;
}

export function createTweetsNamespace(core: ClientCore): TweetsNamespace {
  const ns: TweetsNamespace = {
    async get(tweetId, options) {
      const raw = await core.graphql("TweetResultByRestId", {
        variables: {
          tweetId,
          restId: tweetId,
          withFocalTweet: options?.withFocalTweet ?? false,
        },
        providers: options?.providers,
      });
      const node =
        getPath(raw, "data", "tweet_result_by_rest_id", "result") ??
        getPath(raw, "data", "tweetResult", "result");
      return node ? parseTweet(node) : null;
    },

    async detail(tweetId, options) {
      const raw = await core.graphql("TweetDetail", {
        variables: {
          focalTweetId: tweetId,
          restId: tweetId,
          withFocalTweet: options?.withFocalTweet ?? true,
          withRuxInjections: options?.withRuxInjections ?? false,
          withImmersiveTweet: options?.withImmersiveTweet ?? false,
          rankingMode: options?.rankingMode ?? "Relevance",
          ...(options?.referrer ? { referrer: options.referrer } : {}),
          ...(options?.ruxContext ? { ruxContext: options.ruxContext } : {}),
        },
        providers: options?.providers,
      });
      const page = parseTimeline(raw, { includeAds: options?.includeAds });
      const focal =
        page.items.find((t) => t.id === tweetId) ??
        parseTweet(getPath(raw, "data", "tweet_result_by_rest_id", "result"));
      const replies = focal ? page.items.filter((t) => t.id !== focal.id) : page.items;
      return {
        tweet: focal,
        replies,
        cursorTop: page.cursorTop,
        cursorBottom: page.cursorBottom,
        ...(page.showMoreCursors ? { showMoreCursors: page.showMoreCursors } : {}),
        raw,
      };
    },

    async create(text, options = {}) {
      const cardUri = options.poll ? await createPollCard(core, options.poll) : undefined;
      const raw = await core.graphql("CreateTweet", {
        method: "POST",
        requireAuth: true,
        variables: buildCreateVariables(text, options, cardUri),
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

    pin(tweetId) {
      return core.graphql("pinTweetMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    unpin(tweetId) {
      return core.graphql("unpinTweetMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    highlight(tweetId) {
      return core.graphql("highlightItemHighlightMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    unhighlight(tweetId) {
      return core.graphql("highlightItemUndoMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    hideReply(tweetId) {
      return core.graphql("hideReplyItemMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    unhideReply(tweetId) {
      return core.graphql("unhideReplyMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    async hiddenReplies(rootTweetId, options = {}) {
      const raw = await core.graphql("hiddenRepliesModeratedTimelineQuery", {
        variables: {
          rootTweetId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    async editHistory(tweetId, options = {}) {
      const raw = await core.graphql("tweetEditHistoryQuery", {
        variables: {
          tweetId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    updateConversationControl(tweetId, mode) {
      if (mode === null) {
        return core.graphql("changeConversationControlDeleteMutation", {
          method: "POST",
          requireAuth: true,
          variables: { tweetId },
        });
      }
      return core.graphql("changeConversationControlPutMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId, mode },
      });
    },

    async quotes(tweetId, options = {}) {
      const raw = await core.graphql(["SearchByRawQuery", "SearchTimeline"], {
        variables: {
          rawQuery: `quoted_tweet_id:${tweetId}`,
          product: "Top",
          querySource: "tdqt",
          withMediaGridTweet: false,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    leaveConversation(tweetId) {
      return core.graphql("leaveConversationMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    appealLabel(postId, reason) {
      return core.graphql("postLabelPageSubmitAppealMutation", {
        method: "POST",
        requireAuth: true,
        variables: { postId, reason },
      });
    },

    searchGifs(query, options = {}) {
      return core.graphql("gifPickerModalQuery", {
        variables: {
          query,
          isSearch: options.isSearch ?? Boolean(query),
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      });
    },

    updateDisclosure(tweetId, options) {
      return core.graphql("contentDisclosureModalUpdateMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          tweet_id: tweetId,
          ...buildDisclosureFields(options),
          ...options.variables,
        },
      });
    },

    removeDisclosure(tweetId, options = {}) {
      return core.graphql("contentDisclosureModalRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          tweet_id: tweetId,
          ...buildDisclosureFields({
            paidPartnership: options.paidPartnership ?? false,
            aiGenerated: options.aiGenerated ?? false,
            aiDetectionSource: options.aiDetectionSource,
          }),
          ...options.variables,
        },
      });
    },

    approveBrandPartner(tweetId) {
      return core.graphql("brandPartnerReviewApproveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweet_id: tweetId },
      });
    },

    approveBrandPartnerCreator(tweetId, userId) {
      return core.graphql("brandPartnerReviewApproveCreatorMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweet_id: tweetId, user_id: userId },
      });
    },

    denyBrandPartner(tweetId) {
      return core.graphql("brandPartnerReviewDenyMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweet_id: tweetId },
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
