import { parseTimeline, parseUserTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet, User } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export type SearchProduct = "Top" | "Latest" | "People" | "Media";

export interface SearchTweetsOptions extends PageOptions {
  readonly product?: SearchProduct;
  readonly querySource?: string;
}

export type SearchUsersOptions = Omit<SearchTweetsOptions, "product">;

export interface SearchNamespace {
  /** Search tweets (`product: "Top" | "Latest" | "Media"`). Use {@link users} for `People`. */
  tweets(query: string, options?: SearchTweetsOptions): Promise<TimelinePage<Tweet>>;
  /** Search user profiles (`product: "People"`). */
  users(query: string, options?: SearchUsersOptions): Promise<TimelinePage<User>>;
  typeahead(query: string, options?: { readonly resultType?: string }): Promise<unknown>;
  globalTypeahead(
    query: string,
    options?: { readonly withCashtag?: boolean; readonly cashtagQuery?: string },
  ): Promise<unknown>;
  mentionTypeahead(query: string, options?: { readonly count?: number }): Promise<unknown>;
  hashtagTypeahead(query: string, options?: { readonly count?: number }): Promise<unknown>;
  getSafety(userId: string): Promise<unknown>;
  updateSafety(userId: string, settings: Readonly<Record<string, unknown>>): Promise<unknown>;
}

export function createSearchNamespace(core: ClientCore): SearchNamespace {
  const runSearch = (
    query: string,
    product: SearchProduct,
    options: SearchUsersOptions = {},
  ): Promise<unknown> =>
    core.graphql(["SearchByRawQuery", "SearchTimeline"], {
      variables: {
        rawQuery: query,
        product,
        querySource: options.querySource ?? "typed_query",
        withMediaGridTweet: product === "Media",
        count: options.count ?? 20,
        ...(options.cursor ? { cursor: options.cursor } : {}),
        ...options.variables,
      },
      providers: options.providers,
    });

  return {
    async tweets(query, options = {}) {
      const raw = await runSearch(query, options.product ?? "Top", options);
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    async users(query, options = {}) {
      const raw = await runSearch(query, "People", options);
      return parseUserTimeline(raw);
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

    globalTypeahead(query, options = {}) {
      return core.graphql("globalSearchTypeaheadQuery", {
        variables: {
          query,
          withCashtag: options.withCashtag ?? true,
          cashtagQuery: options.cashtagQuery ?? query,
        },
      });
    },

    mentionTypeahead(query, options = {}) {
      return core.graphql("mentionTypeaheadQuery", {
        variables: { query, count: options.count ?? 10 },
      });
    },

    hashtagTypeahead(query, options = {}) {
      return core.graphql("hashtagTypeaheadQuery", {
        variables: { query, count: options.count ?? 10 },
      });
    },

    getSafety(userId) {
      return core.rest(
        `/1.1/strato/column/User/${encodeURIComponent(userId)}/search/searchSafetyReadonly`,
        { method: "GET", requireAuth: true },
      );
    },

    updateSafety(userId, settings) {
      return core.rest(
        `/1.1/strato/column/User/${encodeURIComponent(userId)}/search/searchSafety`,
        { method: "POST", contentType: "json", requireAuth: true, body: settings },
      );
    },
  };
}
