import { parseTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface HomeTimelineOptions extends PageOptions {
  readonly seenTweetIds?: readonly string[];
  readonly tag?: string;
  readonly topicIds?: readonly string[];
  readonly enableRanking?: boolean;
}

export interface TimelinesNamespace {
  home(options?: HomeTimelineOptions): Promise<TimelinePage<Tweet>>;
  homeLatest(options?: HomeTimelineOptions): Promise<TimelinePage<Tweet>>;
  pinned(): Promise<unknown>;
  updatePinned(pinnedTimelineItems: readonly unknown[]): Promise<unknown>;
  immersive(
    options?: PageOptions & { readonly pageName?: string; readonly pinnedTweetId?: string },
  ): Promise<TimelinePage<Tweet>>;
  applyFeedback(
    encodedFeedbackRequest: string,
    options?: { readonly undo?: boolean },
  ): Promise<unknown>;
}

export function createTimelinesNamespace(core: ClientCore): TimelinesNamespace {
  return {
    async home(options = {}) {
      const raw = await core.graphql("HomeTimeline", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          requestContext: options.cursor ? undefined : "launch",
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.seenTweetIds ? { seenTweetIds: [...options.seenTweetIds] } : {}),
          ...(options.tag ? { tag: options.tag } : {}),
          ...(options.topicIds ? { topicIds: [...options.topicIds] } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    async homeLatest(options = {}) {
      const raw = await core.graphql(["HomeLatestTimelineQuery", "HomeLatestTimeline"], {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          requestContext: options.cursor ? undefined : "launch",
          enableRanking: options.enableRanking ?? false,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.seenTweetIds ? { seenTweetIds: [...options.seenTweetIds] } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    pinned() {
      return core.graphql("pinnedTimelinesQuery", { requireAuth: true });
    },

    updatePinned(pinnedTimelineItems) {
      return core.graphql("pinnedTimelinesManagementSheetUpdateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { pinnedTimelineItems },
      });
    },

    async immersive(options = {}) {
      const raw = await core.graphql("immersiveTimelineQuery", {
        requireAuth: true,
        variables: {
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.pageName ? { pageName: options.pageName } : {}),
          ...(options.pinnedTweetId ? { pinnedTweetId: options.pinnedTweetId } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    applyFeedback(encodedFeedbackRequest, options = {}) {
      return core.graphql("feedbackContextApplyMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          encodedFeedbackRequest,
          undo: options.undo ?? false,
        },
      });
    },
  };
}
