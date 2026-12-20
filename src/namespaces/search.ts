import { parseTimeline } from "../models/parsers.ts";
import type { TimelinePage, Tweet } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export type SearchProduct = "Top" | "Latest" | "People" | "Media";

export interface SearchTweetsOptions extends PageOptions {
  readonly product?: SearchProduct;
  readonly querySource?: string;
}

export interface SearchNamespace {
  tweets(query: string, options?: SearchTweetsOptions): Promise<TimelinePage<Tweet>>;
  typeahead(query: string, options?: { readonly resultType?: string }): Promise<unknown>;
}

export function createSearchNamespace(core: ClientCore): SearchNamespace {
  return {
    async tweets(query, options = {}) {
      const raw = await core.graphql(["SearchByRawQuery", "SearchTimeline"], {
        variables: {
          rawQuery: query,
          product: options.product ?? "Top",
          querySource: options.querySource ?? "typed_query",
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw);
    },

    typeahead(query, options = {}) {
      return core.rest("/1.1/search/typeahead.json", {
        method: "GET",
        query: {
          q: query,
          src: "search_box",
          result_type: options.resultType ?? "events,users,topics,lists",
          include_ext_is_blue_verified: 1,
          include_ext_verified_type: 1,
          include_ext_profile_image_shape: 1,
        },
      });
    },
  };
}
