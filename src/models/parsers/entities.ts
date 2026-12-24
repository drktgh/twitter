import type {
  AiDetectionSource,
  BrandPartnerDisclosure,
  Tweet,
  TweetArticleSummary,
  TweetCard,
  TweetCardChoice,
  TweetCommunityNote,
  TweetDisclosure,
  TweetEditControl,
  TweetLimitedAction,
  TweetMedia,
  TweetMediaVariant,
  TweetMentionEntity,
  TweetTombstone,
  TweetUrlEntity,
  TweetVisibilityInterstitial,
  User,
} from "../types.ts";
import {
  AI_DETECTION_SOURCES,
  asArr,
  asRec,
  bool,
  num,
  path,
  str,
  toOriginalAvatarUrl,
  unwrapResult,
  type Rec,
} from "./primitives.ts";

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
    str(avatar.image_url) ??
    str(legacy.profile_image_url_https) ??
    str(node.profile_image_url_https);
  const verifiedType = str(verification.verified_type) ?? str(legacy.verified_type);
  const isBlueVerified = bool(node.is_blue_verified) || bool(verification.is_blue_verified);
  const verified =
    bool(verification.verified) || bool(legacy.verified) || isBlueVerified || Boolean(verifiedType);

  return {
    id,
    username,
    name: str(core.name) ?? str(legacy.name) ?? str(node.name) ?? username,
    description:
      str(profileBio.description) ?? str(legacy.description) ?? str(node.description) ?? "",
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

function parseMedia(node: Rec, legacy: Rec): TweetMedia[] {
  const extended = asRec(legacy.extended_entities);
  const entities = asRec(legacy.entities);
  const legacyItems = asArr(extended?.media ?? entities?.media);
  const media2Items = asArr(node.media_entities2);

  const grokById = new Map<string, string>();
  for (const rawM2 of media2Items) {
    const m2 = asRec(rawM2);
    if (!m2) continue;
    const gId = str(m2.grok_post_id);
    if (!gId) continue;
    const key = str(m2.media_key) ?? str(m2.id_str) ?? str(m2.media_id);
    if (key) grokById.set(key, gId);
  }

  const rawItems = legacyItems.length > 0 ? legacyItems : media2Items;
  const out: TweetMedia[] = [];

  for (const item of rawItems) {
    const m = asRec(item);
    if (!m) continue;
    const id = str(m.id_str) ?? str(m.media_key) ?? str(m.media_id) ?? "";
    const url =
      str(m.media_url_https) ??
      str(m.media_url) ??
      str(path(m, "media_info", "original_img_url")) ??
      "";
    const grokPostId =
      str(m.grok_post_id) ??
      (id ? (grokById.get(id) ?? null) : null) ??
      (str(m.media_key) ? (grokById.get(str(m.media_key) ?? "") ?? null) : null);
    if (!url && !grokPostId) continue;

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
      grokPostId,
      variants,
    });
  }

  // Ensure any media_entities2 grok_post_id not matched by legacy media is still retained.
  for (const rawM2 of media2Items) {
    const m2 = asRec(rawM2);
    if (!m2) continue;
    const gId = str(m2.grok_post_id);
    if (!gId) continue;
    if (out.some((entry) => entry.grokPostId === gId)) continue;
    out.push({
      id: str(m2.id_str) ?? str(m2.media_key) ?? "",
      type: "unknown",
      url: str(m2.media_url_https) ?? str(m2.media_url) ?? "",
      altText: null,
      width: null,
      height: null,
      grokPostId: gId,
      variants: [],
    });
  }

  return out;
}

function parseDisclosure(node: Rec, media: readonly TweetMedia[]): TweetDisclosure | null {
  const cd = asRec(node.content_disclosure);
  const adv = asRec(cd?.advertising_disclosure);
  const ai = asRec(cd?.ai_generated_disclosure);

  const grokIds = new Set<string>();
  for (const item of media) {
    if (item.grokPostId) grokIds.add(item.grokPostId);
  }
  const topLevelGrokId = str(node.grok_post_id);
  if (topLevelGrokId) grokIds.add(topLevelGrokId);

  const rawSource = str(ai?.ai_generated_detection_source);
  const aiDetectionSource: AiDetectionSource | null =
    rawSource && AI_DETECTION_SOURCES.has(rawSource as AiDetectionSource)
      ? (rawSource as AiDetectionSource)
      : null;

  const isPaidPromotion = bool(adv?.is_paid_promotion);
  const isAiGenerated = bool(ai?.has_ai_generated_media) || aiDetectionSource !== null;
  const canEditAiDisclosure = bool(ai?.can_edit);

  let brandPartner: BrandPartnerDisclosure | null = null;
  const bp = asRec(adv?.brand_partner);
  if (bp) {
    const bpUserRaw = path(bp, "brand_user_results", "result") ?? bp.brand_user_results;
    brandPartner = {
      status: str(bp.status),
      allowBrandBoost: bool(bp.allow_brand_boost),
      user: bpUserRaw ? parseUser(bpUserRaw) : null,
    };
  }

  const grokPostIds = [...grokIds];
  const isMadeByGrok = aiDetectionSource === "GrokSignature" || grokPostIds.length > 0;

  if (!cd && grokPostIds.length === 0) {
    return null;
  }

  return {
    isPaidPromotion,
    brandPartner,
    isAiGenerated,
    aiDetectionSource,
    canEditAiDisclosure,
    isMadeByGrok,
    grokPostIds,
  };
}

function bindingValuesToMap(raw: unknown): Map<string, unknown> {
  const map = new Map<string, unknown>();
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const rec = asRec(entry);
      const key = str(rec?.key);
      const valRec = asRec(rec?.value);
      if (!key || !valRec) continue;
      map.set(
        key,
        valRec.string_value ??
          valRec.integer_value ??
          valRec.boolean_value ??
          valRec.image_value ??
          valRec.scribe_key ??
          valRec,
      );
    }
    return map;
  }
  const obj = asRec(raw);
  if (obj) {
    for (const [key, val] of Object.entries(obj)) {
      const valRec = asRec(val);
      map.set(
        key,
        valRec
          ? (valRec.string_value ??
              valRec.integer_value ??
              valRec.boolean_value ??
              valRec.image_value ??
              valRec)
          : val,
      );
    }
  }
  return map;
}

/** Parse legacy binding-value cards, polls, and `unified_card` payloads. */
export function parseCard(raw: unknown): TweetCard | null {
  const card = asRec(raw);
  if (!card) return null;
  const legacy = asRec(card.legacy) ?? card;
  const name = str(legacy.name) ?? str(card.name);
  if (!name) return null;

  const bindings = bindingValuesToMap(legacy.binding_values ?? card.binding_values);
  let title = str(bindings.get("title"));
  let description = str(bindings.get("description"));
  let url = str(bindings.get("card_url")) ?? str(legacy.url);
  let domain = str(bindings.get("domain")) ?? str(bindings.get("vanity_url"));
  const imgObj = asRec(
    bindings.get("photo_image_full_size_large") ??
      bindings.get("thumbnail_image_large") ??
      bindings.get("thumbnail_image"),
  );
  let imageUrl = str(imgObj?.url) ?? str(bindings.get("photo_image_full_size_large"));

  const unifiedRaw = str(bindings.get("unified_card"));
  if (unifiedRaw) {
    try {
      const unified = asRec(JSON.parse(unifiedRaw));
      if (unified) {
        const compObjs = asRec(unified.component_objects);
        if (compObjs) {
          for (const compVal of Object.values(compObjs)) {
            const comp = asRec(compVal);
            const data = asRec(comp?.data);
            if (!title) title = str(path(data, "title", "content"));
            if (!description) description = str(path(data, "subtitle", "content"));
          }
        }
        const destObjs = asRec(unified.destination_objects);
        if (destObjs && !url) {
          for (const destVal of Object.values(destObjs)) {
            const dest = asRec(destVal);
            url = str(path(dest, "data", "url_data", "url"));
            domain = domain ?? str(path(dest, "data", "url_data", "vanity"));
            if (url) break;
          }
        }
        const mediaEntities = asRec(unified.media_entities);
        if (mediaEntities && !imageUrl) {
          for (const mVal of Object.values(mediaEntities)) {
            const m = asRec(mVal);
            imageUrl = str(m?.media_url_https);
            if (imageUrl) break;
          }
        }
      }
    } catch {
      // Malformed unified_card JSON falls back to standard binding values.
    }
  }

  let poll: TweetCard["poll"] | undefined;
  const choices: TweetCardChoice[] = [];
  for (let i = 1; i <= 4; i += 1) {
    const label = str(bindings.get(`choice${i}_label`));
    if (!label) continue;
    const count = num(bindings.get(`choice${i}_count`)) ?? 0;
    choices.push({ index: i, label, count });
  }
  if (choices.length > 0) {
    poll = {
      choices,
      endDatetimeUtc: str(bindings.get("end_datetime_utc")),
      countsAreFinal: bool(bindings.get("counts_are_final")),
      totalVotes: choices.reduce((sum, c) => sum + c.count, 0),
    };
  }

  return {
    name,
    title,
    description,
    url,
    domain,
    imageUrl,
    ...(poll ? { poll } : {}),
    raw,
  };
}

function parseCommunityNote(node: Rec): TweetCommunityNote | null {
  const pivot = asRec(node.birdwatch_pivot);
  if (!pivot) return null;
  return {
    title: str(pivot.title),
    subtitle: str(path(pivot, "subtitle", "text")) ?? str(pivot.subtitle),
    shortTitle: str(pivot.shorttitle),
    noteId: str(path(pivot, "note", "rest_id")) ?? str(pivot.note_id),
    raw: pivot,
  };
}

function parseEditControl(node: Rec): TweetEditControl | null {
  const raw = asRec(node.edit_control);
  if (!raw) return null;
  const inner = asRec(raw.edit_control_initial) ?? raw;
  const ids = asArr(inner.edit_tweet_ids).filter(
    (id): id is string => typeof id === "string" && id.length > 0,
  );
  return {
    editTweetIds: ids,
    editsRemaining: num(inner.edits_remaining) ?? 0,
    editableUntilMsecs: str(inner.editable_until_msecs),
    isEditEligible: bool(inner.is_edit_eligible),
  };
}

function parseArticleSummary(node: Rec): TweetArticleSummary | null {
  const article = asRec(path(node, "article", "article_results", "result")) ?? asRec(node.article);
  if (!article) return null;
  const id = str(article.rest_id) ?? str(article.id);
  const title = str(article.title);
  if (!id && !title) return null;
  return {
    id,
    title,
    previewText: str(article.preview_text),
    coverMediaUrl: str(path(article, "cover_media", "media_info", "original_img_url")),
    raw: article,
  };
}

function parseTombstone(node: Rec): TweetTombstone | null {
  const tomb = asRec(node.tombstone) ?? (node.__typename === "TweetTombstone" ? node : null);
  if (!tomb) return null;
  return {
    text: str(path(tomb, "text", "text")) ?? str(tomb.text),
    reason: str(tomb.reason) ?? str(path(tomb, "text", "rtl")),
    raw: tomb,
  };
}

function parseEntities(sources: readonly (Rec | null)[]): {
  readonly urls: readonly TweetUrlEntity[];
  readonly hashtags: readonly string[];
  readonly mentions: readonly TweetMentionEntity[];
} {
  const urls: TweetUrlEntity[] = [];
  const seenUrls = new Set<string>();
  const hashtags: string[] = [];
  const seenTags = new Set<string>();
  const mentions: TweetMentionEntity[] = [];
  const seenMentions = new Set<string>();

  for (const entities of sources) {
    if (!entities) continue;
    for (const item of asArr(entities.urls)) {
      const u = asRec(item);
      const shortUrl = str(u?.url);
      if (!shortUrl || seenUrls.has(shortUrl)) continue;
      seenUrls.add(shortUrl);
      urls.push({
        url: shortUrl,
        expandedUrl: str(u?.expanded_url) ?? shortUrl,
        displayUrl: str(u?.display_url) ?? shortUrl,
      });
    }
    for (const item of asArr(entities.hashtags)) {
      const h = asRec(item);
      const tag = str(h?.text);
      if (!tag) continue;
      const lower = tag.toLowerCase();
      if (seenTags.has(lower)) continue;
      seenTags.add(lower);
      hashtags.push(tag);
    }
    for (const item of asArr(entities.user_mentions)) {
      const m = asRec(item);
      const mid = str(m?.id_str) ?? str(m?.id);
      const uname = str(m?.screen_name);
      if (!mid || !uname || seenMentions.has(mid)) continue;
      seenMentions.add(mid);
      mentions.push({ id: mid, username: uname, name: str(m?.name) ?? uname });
    }
  }

  return { urls, hashtags, mentions };
}

export function parseLimitedActions(raw: unknown): readonly TweetLimitedAction[] {
  const rec = asRec(raw);
  const items = asArr(rec?.limited_actions ?? (Array.isArray(raw) ? raw : undefined));
  const out: TweetLimitedAction[] = [];
  for (const item of items) {
    const entry = asRec(item);
    const type = str(entry?.limited_action_type);
    if (!type) continue;
    const prompt = asRec(entry?.prompt);
    out.push({
      type,
      headline: str(path(prompt, "headline", "text")) ?? str(prompt?.headline),
      subtext: str(path(prompt, "subtext", "text")) ?? str(prompt?.subtext),
      ctaType: str(prompt?.cta_type),
      raw: item,
    });
  }
  return out;
}

export interface ParseTweetOptions {
  readonly includeTombstones?: boolean;
}

/** Parse a tweet object from modern x-web Relay or legacy GraphQL shapes. */
export function parseTweet(raw: unknown, options: ParseTweetOptions = {}): Tweet | null {
  const wrapper = asRec(raw);
  if (!wrapper) return null;

  let visibility: TweetVisibilityInterstitial | null = null;
  let isPreview = false;
  const limitedActions: TweetLimitedAction[] = [];
  let target: Rec | null = wrapper;

  // Unwrap outer `result` / `tweet` envelopes while capturing visibility & preview metadata.
  for (let i = 0; i < 4 && target; i += 1) {
    const typename = str(target.__typename);
    if (typename === "TweetWithVisibilityResults") {
      const interstitial = asRec(target.tweetInterstitial) ?? asRec(target.softInterventionPivot);
      if (interstitial) {
        visibility = {
          text:
            str(path(interstitial, "text", "text")) ??
            str(path(interstitial, "description", "text")),
          reason: str(interstitial.reason) ?? str(interstitial.displayType),
          raw: interstitial,
        };
      }
      if (target.limited_action_results) {
        limitedActions.push(...parseLimitedActions(target.limited_action_results));
      }
      target = asRec(target.tweet) ?? target;
      continue;
    }
    if (typename === "TweetPreviewDisplay") {
      isPreview = true;
      target = asRec(target.tweet) ?? asRec(target.result) ?? target;
      continue;
    }
    const next = asRec(target.result);
    if (next && next !== target) {
      target = next;
      continue;
    }
    break;
  }

  const node = target;
  if (!node) return null;

  if (node.__typename === "TweetUnavailable") return null;
  if (node.__typename === "TweetTombstone") {
    if (!options.includeTombstones) return null;
    const tombstone = parseTombstone(node);
    return {
      id: str(node.rest_id) ?? str(node.id) ?? "",
      text: tombstone?.text ?? "",
      createdAt: null,
      lang: null,
      author: null,
      conversationId: null,
      inReplyToTweetId: null,
      inReplyToUserId: null,
      quotedTweet: null,
      retweetedTweet: null,
      media: [],
      urls: [],
      hashtags: [],
      mentions: [],
      stats: { likes: 0, retweets: 0, replies: 0, quotes: 0, bookmarks: 0, views: null },
      viewer: { liked: false, retweeted: false, bookmarked: false },
      isNoteTweet: false,
      disclosure: null,
      card: null,
      communityNote: null,
      editControl: null,
      article: null,
      visibility,
      tombstone,
      raw,
    };
  }

  const legacy = asRec(node.legacy) ?? {};
  const id = str(node.rest_id) ?? str(legacy.id_str) ?? str(node.id_str);
  if (!id) return null;

  const noteResult = asRec(path(node, "note_tweet", "note_tweet_results", "result"));
  const noteText = str(noteResult?.text);
  const text = noteText ?? str(legacy.full_text) ?? str(legacy.text) ?? str(node.text) ?? "";

  const userRaw = path(node, "core", "user_results", "result") ?? node.author;
  const author = userRaw ? parseUser(userRaw) : null;

  const quotedRaw = path(node, "quoted_status_result", "result");
  const retweetedRaw =
    path(legacy, "retweeted_status_result", "result") ??
    path(node, "retweeted_status_result", "result");

  const { urls, hashtags, mentions } = parseEntities([
    asRec(legacy.entities),
    asRec(noteResult?.entity_set),
  ]);

  const media = parseMedia(node, legacy);
  const disclosure = parseDisclosure(node, media);
  const card = parseCard(node.card);
  const communityNote = parseCommunityNote(node);
  const editControl = parseEditControl(node);
  const article = parseArticleSummary(node);
  const viewsRec = asRec(node.views);
  const counts = asRec(node.counts) ?? {};

  if (node.limited_action_results) {
    limitedActions.push(...parseLimitedActions(node.limited_action_results));
  }
  const conversationControlPolicy =
    str(path(node, "conversation_control", "policy")) ??
    str(path(legacy, "conversation_control", "policy"));
  const isStaleEdit = bool(node.is_stale_edit);

  return {
    id,
    text,
    createdAt: str(legacy.created_at) ?? str(node.created_at),
    lang: str(legacy.lang),
    author,
    conversationId: str(legacy.conversation_id_str),
    inReplyToTweetId: str(legacy.in_reply_to_status_id_str),
    inReplyToUserId: str(legacy.in_reply_to_user_id_str),
    quotedTweet: quotedRaw ? parseTweet(quotedRaw, options) : null,
    retweetedTweet: retweetedRaw ? parseTweet(retweetedRaw, options) : null,
    media,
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
    disclosure,
    card,
    communityNote,
    editControl,
    article,
    ...(isPreview ? { isPreview: true } : {}),
    ...(visibility ? { visibility } : {}),
    ...(limitedActions.length > 0 ? { limitedActions } : {}),
    ...(conversationControlPolicy ? { conversationControlPolicy } : {}),
    ...(isStaleEdit ? { isStaleEdit: true } : {}),
    raw,
  };
}

/** Cycle-safe BFS locating the first `instructions` / `timeline_instructions` array anywhere in a payload. */
