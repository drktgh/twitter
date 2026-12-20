import type {
  NotificationItem,
  TimelinePage,
  TrendItem,
  Tweet,
  TweetMedia,
  TweetMediaVariant,
  TweetMentionEntity,
  TweetUrlEntity,
  TwitterList,
  User,
} from "./types.ts";

type Rec = Readonly<Record<string, unknown>>;

function asRec(value: unknown): Rec | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : null;
}

function asArr(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function bool(value: unknown): boolean {
  return value === true;
}

function path(root: unknown, ...keys: readonly string[]): unknown {
  let cur: unknown = root;
  for (const key of keys) {
    const rec = asRec(cur);
    if (!rec) return undefined;
    cur = rec[key];
  }
  return cur;
}

function toOriginalAvatarUrl(url: string | null): string | null {
  if (!url) return null;
  return url.replace(/_(normal|bigger|mini|reasonably_small)(\.[A-Za-z0-9]+)$/i, "$2");
}

function unwrapResult(raw: unknown): Rec | null {
  let cur = asRec(raw);
  if (!cur) return null;
  if (cur.result) cur = asRec(cur.result) ?? cur;
  if (cur.tweet) cur = asRec(cur.tweet) ?? cur;
  if (cur.user) cur = asRec(cur.user) ?? cur;
  return cur;
}

/**
 * Parse a user object from modern x-web Relay (`core`, `avatar`, `relationship_counts`)
 * or legacy GraphQL / v1.1 shapes.
 */
export function parseUser(raw: unknown): User | null {
  const node = unwrapResult(raw);
  if (!node) return null;
  if (node.__typename === "UserUnavailable") return null;

  const legacy = asRec(node.legacy) ?? {};
  const core = asRec(node.core) ?? {};
  const avatar = asRec(node.avatar) ?? {};
  const verification = asRec(node.verification) ?? {};
  const privacy = asRec(node.privacy) ?? {};
  const relCounts = asRec(node.relationship_counts) ?? {};
  const tweetCounts = asRec(node.tweet_counts) ?? {};
  const relPerspectives = asRec(node.relationship_perspectives) ?? {};
  const profileBio = asRec(node.profile_bio) ?? {};
  const locationRec = asRec(node.location);

  const id = str(node.rest_id) ?? str(node.id_str) ?? str(legacy.id_str);
  const username = str(core.screen_name) ?? str(legacy.screen_name) ?? str(node.screen_name);
  if (!id || !username) return null;

  const avatarUrl =
    str(avatar.image_url) ?? str(legacy.profile_image_url_https) ?? str(node.profile_image_url_https);
  const verifiedType = str(verification.verified_type) ?? str(legacy.verified_type);
  const isBlueVerified = bool(node.is_blue_verified) || bool(verification.is_blue_verified);
  const verified = bool(verification.verified) || bool(legacy.verified) || isBlueVerified || Boolean(verifiedType);

  return {
    id,
    username,
    name: str(core.name) ?? str(legacy.name) ?? str(node.name) ?? username,
    description: str(profileBio.description) ?? str(legacy.description) ?? str(node.description) ?? "",
    location: str(locationRec?.location) ?? str(legacy.location) ?? str(node.location),
    url: str(legacy.url) ?? str(node.url),
    avatarUrl,
    avatarOriginalUrl: toOriginalAvatarUrl(avatarUrl),
    bannerUrl: str(legacy.profile_banner_url) ?? str(node.profile_banner_url),
    createdAt: str(core.created_at) ?? str(legacy.created_at) ?? str(node.created_at),
    verified,
    isBlueVerified,
    verifiedType,
    protected: bool(privacy.protected) || bool(legacy.protected) || bool(node.protected),
    stats: {
      followers: num(relCounts.followers) ?? num(legacy.followers_count) ?? 0,
      following: num(relCounts.following) ?? num(legacy.friends_count) ?? 0,
      tweets: num(tweetCounts.tweets) ?? num(legacy.statuses_count) ?? 0,
      likes: num(legacy.favourites_count) ?? num(node.favourites_count) ?? 0,
      media: num(tweetCounts.media_tweets) ?? num(legacy.media_count) ?? 0,
      listed: num(legacy.listed_count) ?? num(node.listed_count) ?? 0,
    },
    relationship: {
      following: bool(relPerspectives.following) || bool(legacy.following),
      followedBy: bool(relPerspectives.followed_by) || bool(legacy.followed_by),
      blocking: bool(relPerspectives.blocking) || bool(legacy.blocking),
      blockedBy: bool(relPerspectives.blocked_by) || bool(legacy.blocked_by),
      muting: bool(relPerspectives.muting) || bool(legacy.muting),
      followRequestSent:
        bool(relPerspectives.follow_request_sent) || bool(legacy.follow_request_sent),
    },
    raw,
  };
}

function parseMedia(legacy: Rec): TweetMedia[] {
  const extended = asRec(legacy.extended_entities);
  const entities = asRec(legacy.entities);
  const rawItems = asArr(extended?.media ?? entities?.media);
  const out: TweetMedia[] = [];

  for (const item of rawItems) {
    const m = asRec(item);
    if (!m) continue;
    const id = str(m.id_str) ?? str(m.media_key) ?? "";
    const url = str(m.media_url_https) ?? str(m.media_url) ?? "";
    if (!url) continue;

    const rawType = str(m.type);
    const type: TweetMedia["type"] =
      rawType === "photo" || rawType === "video" || rawType === "animated_gif"
        ? rawType
        : "unknown";

    const orig = asRec(m.original_info);
    const videoInfo = asRec(m.video_info);
    const variants: TweetMediaVariant[] = [];
    for (const v of asArr(videoInfo?.variants)) {
      const vr = asRec(v);
      const vUrl = str(vr?.url);
      if (!vUrl) continue;
      const bitrate = num(vr?.bitrate);
      variants.push({
        ...(bitrate !== null ? { bitrate } : {}),
        contentType: str(vr?.content_type) ?? "application/octet-stream",
        url: vUrl,
      });
    }

    out.push({
      id,
      type,
      url,
      altText: str(m.ext_alt_text),
      width: num(orig?.width),
      height: num(orig?.height),
      variants,
    });
  }
  return out;
}

/** Parse a tweet object from modern x-web Relay or legacy GraphQL shapes. */
export function parseTweet(raw: unknown): Tweet | null {
  const node = unwrapResult(raw);
  if (!node) return null;
  if (node.__typename === "TweetTombstone" || node.__typename === "TweetUnavailable") {
    return null;
  }

  const legacy = asRec(node.legacy) ?? {};
  const id = str(node.rest_id) ?? str(legacy.id_str) ?? str(node.id_str);
  if (!id) return null;

  const noteText = str(path(node, "note_tweet", "note_tweet_results", "result", "text"));
  const text = noteText ?? str(legacy.full_text) ?? str(legacy.text) ?? str(node.text) ?? "";

  const userRaw = path(node, "core", "user_results", "result") ?? node.author;
  const author = userRaw ? parseUser(userRaw) : null;

  const quotedRaw = path(node, "quoted_status_result", "result");
  const retweetedRaw = path(legacy, "retweeted_status_result", "result") ?? path(node, "retweeted_status_result", "result");

  const entities = asRec(legacy.entities) ?? {};
  const urls: TweetUrlEntity[] = [];
  for (const item of asArr(entities.urls)) {
    const u = asRec(item);
    const shortUrl = str(u?.url);
    if (!shortUrl) continue;
    urls.push({
      url: shortUrl,
      expandedUrl: str(u?.expanded_url) ?? shortUrl,
      displayUrl: str(u?.display_url) ?? shortUrl,
    });
  }

  const hashtags: string[] = [];
  for (const item of asArr(entities.hashtags)) {
    const h = asRec(item);
    const tag = str(h?.text);
    if (tag) hashtags.push(tag);
  }

  const mentions: TweetMentionEntity[] = [];
  for (const item of asArr(entities.user_mentions)) {
    const m = asRec(item);
    const mid = str(m?.id_str);
    const uname = str(m?.screen_name);
    if (!mid || !uname) continue;
    mentions.push({ id: mid, username: uname, name: str(m?.name) ?? uname });
  }

  const viewsRec = asRec(node.views);
  const counts = asRec(node.counts) ?? {};

  return {
    id,
    text,
    createdAt: str(legacy.created_at) ?? str(node.created_at),
    lang: str(legacy.lang),
    author,
    conversationId: str(legacy.conversation_id_str),
    inReplyToTweetId: str(legacy.in_reply_to_status_id_str),
    inReplyToUserId: str(legacy.in_reply_to_user_id_str),
    quotedTweet: quotedRaw ? parseTweet(quotedRaw) : null,
    retweetedTweet: retweetedRaw ? parseTweet(retweetedRaw) : null,
    media: parseMedia(legacy),
    urls,
    hashtags,
    mentions,
    stats: {
      likes: num(legacy.favorite_count) ?? num(counts.favorite_count) ?? 0,
      retweets: num(legacy.retweet_count) ?? num(counts.retweet_count) ?? 0,
      replies: num(legacy.reply_count) ?? num(counts.reply_count) ?? 0,
      quotes: num(legacy.quote_count) ?? num(counts.quote_count) ?? 0,
      bookmarks: num(legacy.bookmark_count) ?? num(counts.bookmark_count) ?? 0,
      views: num(viewsRec?.count),
    },
    viewer: {
      liked: bool(legacy.favorited),
      retweeted: bool(legacy.retweeted),
      bookmarked: bool(legacy.bookmarked),
    },
    isNoteTweet: Boolean(noteText),
    raw,
  };
}

function findInstructions(root: unknown): readonly unknown[] {
  const seen = new Set<object>();
  const stack: unknown[] = [root];

  while (stack.length > 0) {
    const cur = stack.pop();
    const rec = asRec(cur);
    if (!rec || seen.has(rec)) continue;
    seen.add(rec);

    if (Array.isArray(rec.instructions)) {
      return rec.instructions;
    }

    for (const key of [
      "data",
      "home",
      "home_timeline_urt",
      "timeline",
      "timeline_v2",
      "user_result_by_screen_name",
      "user_result_by_rest_id",
      "user",
      "result",
      "search_by_raw_query",
      "search_timeline",
      "bookmark_timeline_v2",
      "threaded_conversation_with_injections_v2",
      "list_by_rest_id_v2",
      "members_timeline",
      "favoriters_timeline",
      "retweeters_timeline",
      "trending_explore_mixer_timeline",
      "explore_page",
      "body",
      "viewer_v2",
      "notifications_timeline",
    ]) {
      const next = rec[key];
      if (next && typeof next === "object") stack.push(next);
    }
  }
  return [];
}

function collectEntriesAndCursors(raw: unknown): {
  readonly contents: readonly Rec[];
  readonly cursorTop: string | null;
  readonly cursorBottom: string | null;
} {
  const instructions = findInstructions(raw);
  const contents: Rec[] = [];
  let cursorTop: string | null = null;
  let cursorBottom: string | null = null;

  const inspectEntry = (entryRaw: unknown): void => {
    const entry = asRec(entryRaw);
    if (!entry) return;
    const entryId = str(entry.entryId) ?? "";
    const content = asRec(entry.content);
    if (!content) return;

    const cursorType = str(content.cursorType);
    const cursorVal = str(content.value);
    if (cursorVal && (cursorType === "Top" || entryId.startsWith("cursor-top-"))) {
      cursorTop = cursorVal;
      return;
    }
    if (cursorVal && (cursorType === "Bottom" || entryId.startsWith("cursor-bottom-"))) {
      cursorBottom = cursorVal;
      return;
    }

    contents.push(content);
    for (const moduleItem of asArr(content.items)) {
      const itemContent = asRec(path(moduleItem, "item", "itemContent"));
      if (itemContent) contents.push(itemContent);
    }
  };

  for (const instRaw of instructions) {
    const inst = asRec(instRaw);
    if (!inst) continue;
    for (const entry of asArr(inst.entries)) inspectEntry(entry);
    for (const item of asArr(inst.moduleItems)) {
      const itemContent = asRec(path(item, "item", "itemContent"));
      if (itemContent) contents.push(itemContent);
    }
    if (inst.entry) inspectEntry(inst.entry);
  }

  return { contents, cursorTop, cursorBottom };
}

/** Parse a URT timeline containing tweets plus Top/Bottom pagination cursors. */
export function parseTimeline(raw: unknown): TimelinePage<Tweet> {
  const { contents, cursorTop, cursorBottom } = collectEntriesAndCursors(raw);
  const items: Tweet[] = [];
  const seen = new Set<string>();

  for (const content of contents) {
    const itemContent = asRec(content.itemContent) ?? content;
    const tweetRaw = path(itemContent, "tweet_results", "result");
    if (!tweetRaw) continue;
    const tweet = parseTweet(tweetRaw);
    if (tweet && !seen.has(tweet.id)) {
      seen.add(tweet.id);
      items.push(tweet);
    }
  }

  return { items, cursorTop, cursorBottom, raw };
}

/** Parse a URT timeline containing user items (followers, following, favoriters, list members). */
export function parseUserTimeline(raw: unknown): TimelinePage<User> {
  const { contents, cursorTop, cursorBottom } = collectEntriesAndCursors(raw);
  const items: User[] = [];
  const seen = new Set<string>();

  for (const content of contents) {
    const itemContent = asRec(content.itemContent) ?? content;
    const userRaw = path(itemContent, "user_results", "result");
    if (!userRaw) continue;
    const user = parseUser(userRaw);
    if (user && !seen.has(user.id)) {
      seen.add(user.id);
      items.push(user);
    }
  }

  return { items, cursorTop, cursorBottom, raw };
}

/** Parse an X List record from Relay GraphQL responses. */
export function parseList(raw: unknown): TwitterList | null {
  const node =
    asRec(path(raw, "data", "list_by_rest_id_v2")) ??
    asRec(path(raw, "data", "list_create_v2", "list")) ??
    asRec(path(raw, "data", "list_update_v2", "list")) ??
    asRec(path(raw, "list")) ??
    asRec(raw);
  if (!node) return null;

  const id = str(node.id_str) ?? str(node.rest_id) ?? str(node.id);
  const name = str(node.name);
  if (!id || !name) return null;

  const ownerRaw = path(node, "user_results", "result");
  const mode = str(node.mode);

  return {
    id,
    name,
    description: str(node.description) ?? "",
    isPrivate: mode === "Private" || bool(node.is_private),
    memberCount: num(node.member_count) ?? 0,
    subscriberCount: num(node.subscriber_count) ?? 0,
    following: bool(node.following),
    owner: ownerRaw ? parseUser(ownerRaw) : null,
    raw,
  };
}

/** Parse a URT notifications timeline. */
export function parseNotifications(raw: unknown): TimelinePage<NotificationItem> {
  const { contents, cursorTop, cursorBottom } = collectEntriesAndCursors(raw);
  const items: NotificationItem[] = [];

  for (const content of contents) {
    const itemContent = asRec(content.itemContent) ?? content;
    const notif = asRec(itemContent.notification) ?? itemContent;
    const id = str(notif.id) ?? str(notif.entryId);
    const message = str(path(notif, "message", "text")) ?? str(notif.message);
    if (!id || !message) continue;

    const template = asRec(notif.template);
    const fromUsers = asArr(path(template, "aggregateUserActionsV1", "fromUsers"));
    const targetObjects = asArr(path(template, "aggregateUserActionsV1", "targetObjects"));
    const userIds: string[] = [];
    for (const u of fromUsers) {
      const uid = str(path(u, "user", "id"));
      if (uid) userIds.push(uid);
    }
    const tweetIds: string[] = [];
    for (const t of targetObjects) {
      const tid = str(path(t, "tweet", "id"));
      if (tid) tweetIds.push(tid);
    }

    items.push({
      id,
      timestampMs: str(notif.timestampMs) ?? str(notif.sortIndex),
      message,
      icon: str(path(notif, "icon", "id")),
      tweetIds,
      userIds,
      raw: notif,
    });
  }

  return { items, cursorTop, cursorBottom, raw };
}

/** Parse a URT explore/trends timeline. */
export function parseTrends(raw: unknown): TimelinePage<TrendItem> {
  const { contents, cursorTop, cursorBottom } = collectEntriesAndCursors(raw);
  const items: TrendItem[] = [];
  const seen = new Set<string>();

  for (const content of contents) {
    const itemContent = asRec(content.itemContent) ?? content;
    const trend = asRec(itemContent.trend) ?? itemContent;
    const name = str(trend.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const metadata = asRec(trend.trend_metadata);
    const urlQuery = str(path(trend, "trend_url", "url"));

    items.push({
      name,
      query: urlQuery ?? name,
      context: str(metadata?.domain_context) ?? str(trend.social_context),
      tweetCount: num(metadata?.meta_description),
      rank: num(trend.rank),
      raw: trend,
    });
  }

  return { items, cursorTop, cursorBottom, raw };
}
