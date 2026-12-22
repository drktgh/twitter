import { parseNotifications, parseTimeline } from "../models/parsers/index.ts";
import type { NotificationItem, TimelinePage, Tweet } from "../models/types.ts";
import type { PageOptions, SseEvent } from "../types.ts";
import type { ClientCore } from "./index.ts";

export type NotificationTimelineType = "All" | "Verified" | "Mentions";

export interface NotificationsNamespace {
  list(
    options?: PageOptions & { readonly timelineType?: NotificationTimelineType },
  ): Promise<TimelinePage<NotificationItem>>;
  detail(notificationId: string, options?: PageOptions): Promise<TimelinePage<NotificationItem>>;
  tweetNotifications(options?: PageOptions): Promise<TimelinePage<Tweet>>;
  badgeCounts(): Promise<unknown>;
  restBadgeCounts(options?: { readonly includeXchatCount?: boolean }): Promise<unknown>;
  updateSettings(
    category: string,
    settings: Readonly<Record<string, string | number | boolean>>,
  ): Promise<unknown>;
  markSeen(
    cursor: string,
    options?: { readonly timelineType?: NotificationTimelineType; readonly count?: number },
  ): Promise<unknown>;
  stream(options?: {
    readonly topics?: readonly string[];
    readonly signal?: AbortSignal;
  }): AsyncGenerator<SseEvent, void, void>;
}

export function createNotificationsNamespace(core: ClientCore): NotificationsNamespace {
  return {
    async list(options = {}) {
      const raw = await core.graphql("NotificationsTimeline", {
        requireAuth: true,
        variables: {
          timelineType: options.timelineType ?? "All",
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseNotifications(raw);
    },

    async detail(notificationId, options = {}) {
      const raw = await core.graphql("notificationDetailQuery", {
        requireAuth: true,
        variables: {
          notificationId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseNotifications(raw);
    },

    async tweetNotifications(options = {}) {
      const raw = await core.graphql("tweetNotificationsQuery", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    badgeCounts() {
      return core.graphql("fetchNotificationBadgeCountsQuery", {
        requireAuth: true,
      });
    },

    restBadgeCounts(options = {}) {
      return core.rest("/2/badge_count/badge_count.json", {
        method: "GET",
        requireAuth: true,
        headers: { "x-twitter-active-user": "no" },
        query: {
          supports_ntab_urt: 1,
          include_xchat_count: options.includeXchatCount === false ? 0 : 1,
        },
      });
    },

    updateSettings(category, settings) {
      return core.rest(`/1.1/notifications/settings/${encodeURIComponent(category)}.json`, {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: settings,
      });
    },

    markSeen(cursor, options = {}) {
      return core.graphql("useReportNotificationsSeenMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          cursor,
          timelineType: options.timelineType ?? "All",
          count: options.count ?? 20,
        },
      });
    },

    stream(options = {}) {
      const url = new URL("https://api.x.com/1.1/live_pipeline/events");
      const topics = options.topics ?? ["/dm_update", "/tweet_engagement"];
      for (const topic of topics) {
        url.searchParams.append("topic", topic);
      }
      return core.streamSse({
        method: "GET",
        url: url.toString(),
        requireAuth: true,
        signTransactionId: true,
        headers: { accept: "text/event-stream" },
        signal: options.signal,
      });
    },
  };
}
