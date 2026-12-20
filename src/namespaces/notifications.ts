import { parseNotifications } from "../models/parsers.ts";
import type { NotificationItem, TimelinePage } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export type NotificationTimelineType = "All" | "Verified" | "Mentions";

export interface NotificationsNamespace {
  list(options?: PageOptions & { readonly timelineType?: NotificationTimelineType }): Promise<TimelinePage<NotificationItem>>;
  badgeCounts(): Promise<unknown>;
  markSeen(cursor: string, options?: { readonly timelineType?: NotificationTimelineType; readonly count?: number }): Promise<unknown>;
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

    badgeCounts() {
      return core.graphql("fetchNotificationBadgeCountsQuery", {
        requireAuth: true,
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
  };
}
