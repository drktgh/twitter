import { parseTimeline } from "../models/parsers.ts";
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
  };
}
