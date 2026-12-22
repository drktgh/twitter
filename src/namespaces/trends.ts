import { parseTrends } from "../models/parsers/index.ts";
import type { TimelinePage, TrendItem } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface TrendsNamespace {
  explore(options?: { readonly providers?: Readonly<Record<string, unknown>> }): Promise<unknown>;
  trends(options?: PageOptions): Promise<TimelinePage<TrendItem>>;
  forYou(options?: PageOptions): Promise<TimelinePage<TrendItem>>;
  news(restId: string, options?: { readonly limit?: number }): Promise<unknown>;
}

export function createTrendsNamespace(core: ClientCore): TrendsNamespace {
  return {
    explore(options = {}) {
      return core.graphql("explorePageQuery", {
        providers: options.providers,
      });
    },

    async trends(options = {}) {
      const raw = await core.graphql("exploreTrendsQuery", {
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTrends(raw);
    },

    async forYou(options = {}) {
      const raw = await core.graphql("exploreForYouQuery", {
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTrends(raw);
    },

    news(restId, options = {}) {
      return core.graphql("ExploreNewsFeed", {
        variables: {
          restId,
          limit: options.limit ?? 20,
        },
      });
    },
  };
}
