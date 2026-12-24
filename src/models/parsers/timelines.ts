import type {
  NotificationItem,
  TimelinePage,
  TrendItem,
  Tweet,
  TwitterList,
  User,
} from "../types.ts";
import {
  asArr,
  asRec,
  bool,
  num,
  parseAbbreviatedCount,
  path,
  str,
  type Rec,
} from "./primitives.ts";
import { parseTweet, parseUser } from "./entities.ts";

export function findInstructions(root: unknown): readonly unknown[] {
  const seen = new Set<object>();
  const queue: unknown[] = [root];

  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || typeof cur !== "object") continue;
    if (seen.has(cur)) continue;
    seen.add(cur);

    if (Array.isArray(cur)) {
      for (const item of cur) {
        if (item && typeof item === "object") queue.push(item);
      }
      continue;
    }

    const rec = cur as Rec;
    if (Array.isArray(rec.instructions)) {
      return rec.instructions;
    }
    if (Array.isArray(rec.timeline_instructions)) {
      return rec.timeline_instructions;
    }

    for (const val of Object.values(rec)) {
      if (val && typeof val === "object" && !seen.has(val)) {
        queue.push(val);
      }
    }
  }
  return [];
}

interface CollectedEntry {
  readonly content: Rec;
  readonly entryId: string;
  readonly isPinned: boolean;
  readonly isPromoted: boolean;
}

function collectEntriesAndCursors(raw: unknown): {
  readonly entries: readonly CollectedEntry[];
  readonly cursorTop: string | null;
  readonly cursorBottom: string | null;
  readonly showMoreCursors: readonly string[];
} {
  const instructions = findInstructions(raw);
  const entries: CollectedEntry[] = [];
  let cursorTop: string | null = null;
  let cursorBottom: string | null = null;
  const showMoreCursors: string[] = [];

  const isShowMoreCursorType = (ct: string | null): boolean =>
    ct === "ShowMore" || ct === "ShowMoreThreads" || ct === "ShowMoreThreadsPrompt";

  const inspectContent = (
    contentRaw: unknown,
    entryId: string,
    isPinned: boolean,
    isPromotedHint: boolean,
  ): void => {
    const content = asRec(contentRaw);
    if (!content) return;

    // Support snake_case Relay `content.content` wrapper.
    const innerContent = asRec(content.content);
    const effective = innerContent ?? content;

    const cursorType =
      str(effective.cursorType) ??
      str(effective.cursor_type) ??
      str(content.cursorType) ??
      str(content.cursor_type);
    const cursorVal = str(effective.value) ?? str(content.value);

    if (cursorVal && (cursorType === "Top" || entryId.startsWith("cursor-top-"))) {
      cursorTop = cursorVal;
      return;
    }
    if (cursorVal && (cursorType === "Bottom" || entryId.startsWith("cursor-bottom-"))) {
      cursorBottom = cursorVal;
      return;
    }
    if (cursorVal && isShowMoreCursorType(cursorType)) {
      if (!showMoreCursors.includes(cursorVal)) showMoreCursors.push(cursorVal);
      return;
    }

    const itemContent = asRec(effective.itemContent) ?? asRec(effective.item_content) ?? effective;
    const isPromoted =
      isPromotedHint ||
      entryId.startsWith("promoted-tweet-") ||
      entryId.startsWith("promoted-") ||
      Boolean(itemContent.promotedMetadata) ||
      Boolean(itemContent.promoted_metadata);

    const moduleItems = asArr(effective.items ?? effective.module_items);
    if (moduleItems.length > 0) {
      for (const moduleItem of moduleItems) {
        const mi = asRec(moduleItem);
        const miId = str(mi?.entryId) ?? str(mi?.entry_id) ?? entryId;
        const miItem = asRec(mi?.item);
        const miContent = asRec(miItem?.itemContent) ?? asRec(miItem?.item_content) ?? miItem;
        if (miContent) {
          const miCursorType = str(miContent.cursorType) ?? str(miContent.cursor_type);
          const miCursorVal = str(miContent.value);
          if (miCursorVal && isShowMoreCursorType(miCursorType)) {
            if (!showMoreCursors.includes(miCursorVal)) showMoreCursors.push(miCursorVal);
            continue;
          }
          const miPromoted =
            isPromoted ||
            miId.startsWith("promoted-") ||
            Boolean(miContent.promotedMetadata) ||
            Boolean(miContent.promoted_metadata);
          entries.push({
            content: miContent,
            entryId: miId,
            isPinned,
            isPromoted: miPromoted,
          });
        }
      }
      return;
    }

    entries.push({ content: effective, entryId, isPinned, isPromoted });
  };

  const inspectEntry = (entryRaw: unknown, instPinned: boolean): void => {
    const entry = asRec(entryRaw);
    if (!entry) return;
    const entryId = str(entry.entryId) ?? str(entry.entry_id) ?? "";
    const content = asRec(entry.content);
    const entryType =
      str(entry.entryType) ??
      str(entry.entry_type) ??
      str(content?.entryType) ??
      str(content?.entry_type);
    const isPinned =
      instPinned || entryType === "TimelinePinEntry" || entryId.startsWith("pinned-");
    inspectContent(entry.content, entryId, isPinned, false);
  };

  for (const instRaw of instructions) {
    const inst = asRec(instRaw);
    if (!inst) continue;
    const instType = str(inst.type);
    const instPinned = instType === "TimelinePinEntry";
    for (const entry of asArr(inst.entries)) inspectEntry(entry, instPinned);
    for (const item of asArr(inst.moduleItems ?? inst.module_items)) {
      const mi = asRec(item);
      const miId = str(mi?.entryId) ?? str(mi?.entry_id) ?? "";
      const miItem = asRec(mi?.item);
      const itemContent = asRec(miItem?.itemContent) ?? asRec(miItem?.item_content);
      if (itemContent) {
        entries.push({
          content: itemContent,
          entryId: miId,
          isPinned: instPinned,
          isPromoted:
            miId.startsWith("promoted-") ||
            Boolean(itemContent.promotedMetadata) ||
            Boolean(itemContent.promoted_metadata),
        });
      }
    }
    if (inst.entry) inspectEntry(inst.entry, instPinned);
  }

  return { entries, cursorTop, cursorBottom, showMoreCursors };
}

export interface ParseTimelineOptions {
  /** Include promoted/ad tweets (excluded by default). @defaultValue `false` */
  readonly includeAds?: boolean;
  /** Include `TweetTombstone` placeholder items. @defaultValue `false` */
  readonly includeTombstones?: boolean;
}

/** Parse a URT timeline containing tweets plus Top/Bottom/ShowMore cursors and pinned item. */
export function parseTimeline(
  raw: unknown,
  options: ParseTimelineOptions = {},
): TimelinePage<Tweet> {
  const { entries, cursorTop, cursorBottom, showMoreCursors } = collectEntriesAndCursors(raw);
  const items: Tweet[] = [];
  const seen = new Set<string>();
  let pinnedItem: Tweet | null = null;
  const includeAds = options.includeAds === true;

  for (const entry of entries) {
    if (entry.isPromoted && !includeAds) continue;
    const itemContent =
      asRec(entry.content.itemContent) ?? asRec(entry.content.item_content) ?? entry.content;
    const tweetRaw =
      path(itemContent, "tweet_results", "result") ?? path(itemContent, "tweetResult", "result");
    if (!tweetRaw) continue;
    const parsed = parseTweet(tweetRaw, { includeTombstones: options.includeTombstones });
    if (!parsed) continue;
    const enriched: Tweet = {
      ...parsed,
      ...(entry.isPromoted ? { isPromoted: true } : {}),
      ...(entry.isPinned ? { isPinned: true } : {}),
    };
    if (entry.isPinned && !pinnedItem) {
      pinnedItem = enriched;
    }
    const dedupeKey = enriched.id || entry.entryId;
    if (dedupeKey && !seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      items.push(enriched);
    }
  }

  return {
    items,
    cursorTop,
    cursorBottom,
    ...(showMoreCursors.length > 0 ? { showMoreCursors } : {}),
    ...(pinnedItem ? { pinnedItem } : {}),
    raw,
  };
}

/** Parse a URT timeline containing user items (followers, following, favoriters, list members). */
export function parseUserTimeline(raw: unknown): TimelinePage<User> {
  const { entries, cursorTop, cursorBottom, showMoreCursors } = collectEntriesAndCursors(raw);
  const items: User[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    const itemContent =
      asRec(entry.content.itemContent) ?? asRec(entry.content.item_content) ?? entry.content;
    const userRaw =
      path(itemContent, "user_results", "result") ?? path(itemContent, "userResult", "result");
    if (!userRaw) continue;
    const user = parseUser(userRaw);
    if (user && !seen.has(user.id)) {
      seen.add(user.id);
      items.push(user);
    }
  }

  return {
    items,
    cursorTop,
    cursorBottom,
    ...(showMoreCursors.length > 0 ? { showMoreCursors } : {}),
    raw,
  };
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

/** Parse a URT or Relay notifications timeline (`rich_message`, `from_users`, `target_objects`). */
export function parseNotifications(raw: unknown): TimelinePage<NotificationItem> {
  const { entries, cursorTop, cursorBottom, showMoreCursors } = collectEntriesAndCursors(raw);
  const items: NotificationItem[] = [];

  for (const entry of entries) {
    const itemContent =
      asRec(entry.content.itemContent) ?? asRec(entry.content.item_content) ?? entry.content;
    const notif = asRec(itemContent.notification) ?? itemContent;
    const id =
      str(notif.id) ?? str(notif.notification_id) ?? str(notif.entryId) ?? str(entry.entryId);
    const message =
      str(path(notif, "rich_message", "text")) ??
      str(path(notif, "message", "text")) ??
      str(notif.rich_message) ??
      str(notif.message);
    if (!id || !message) continue;

    const template = asRec(notif.template);
    const aggregate =
      asRec(template?.aggregateUserActionsV1) ?? asRec(template?.aggregate_user_actions_v1);
    const fromUsers = asArr(aggregate?.fromUsers ?? aggregate?.from_users ?? notif.from_users);
    const targetObjects = asArr(
      aggregate?.targetObjects ?? aggregate?.target_objects ?? notif.target_objects,
    );

    const userIds: string[] = [];
    const hydratedUsers: User[] = [];
    for (const u of fromUsers) {
      const ur = asRec(u);
      const userObj = path(ur, "user_results", "result") ?? ur?.user ?? ur;
      const uid =
        str(path(ur, "user", "id")) ??
        str(path(ur, "user_results", "result", "rest_id")) ??
        str(ur?.rest_id) ??
        str(ur?.id);
      if (uid && !userIds.includes(uid)) userIds.push(uid);
      const parsedUser = parseUser(userObj);
      if (parsedUser) {
        hydratedUsers.push(parsedUser);
        if (!userIds.includes(parsedUser.id)) userIds.push(parsedUser.id);
      }
    }

    const tweetIds: string[] = [];
    for (const t of targetObjects) {
      const tr = asRec(t);
      const tid =
        str(path(tr, "tweet", "id")) ??
        str(path(tr, "tweet_results", "result", "rest_id")) ??
        str(tr?.rest_id) ??
        str(tr?.id);
      if (tid && !tweetIds.includes(tid)) tweetIds.push(tid);
    }

    items.push({
      id,
      timestampMs:
        str(notif.timestampMs) ??
        str(notif.timestamp_ms) ??
        str(notif.sortIndex) ??
        str(notif.sort_index),
      message,
      icon: str(path(notif, "icon", "id")) ?? str(notif.icon),
      tweetIds,
      userIds,
      ...(hydratedUsers.length > 0 ? { users: hydratedUsers } : {}),
      raw: notif,
    });
  }

  return {
    items,
    cursorTop,
    cursorBottom,
    ...(showMoreCursors.length > 0 ? { showMoreCursors } : {}),
    raw,
  };
}

/** Parse a URT explore/trends timeline with abbreviated post count support. */
export function parseTrends(raw: unknown): TimelinePage<TrendItem> {
  const { entries, cursorTop, cursorBottom, showMoreCursors } = collectEntriesAndCursors(raw);
  const items: TrendItem[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    const itemContent =
      asRec(entry.content.itemContent) ?? asRec(entry.content.item_content) ?? entry.content;
    const trend = asRec(itemContent.trend) ?? itemContent;
    const name = str(trend.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const metadata = asRec(trend.trend_metadata) ?? asRec(trend.trendMetadata);
    const urlQuery = str(path(trend, "trend_url", "url")) ?? str(path(trend, "trendUrl", "url"));

    items.push({
      name,
      query: urlQuery ?? name,
      context:
        str(metadata?.domain_context) ?? str(metadata?.domainContext) ?? str(trend.social_context),
      tweetCount: parseAbbreviatedCount(
        metadata?.meta_description ?? metadata?.metaDescription ?? trend.tweet_count,
      ),
      rank: num(trend.rank),
      raw: trend,
    });
  }

  return {
    items,
    cursorTop,
    cursorBottom,
    ...(showMoreCursors.length > 0 ? { showMoreCursors } : {}),
    raw,
  };
}
