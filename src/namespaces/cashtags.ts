import { parseTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface CashtagChartOptions {
  readonly candleSize?: string;
  readonly timeframe?: string;
}

export interface CashtagsNamespace {
  typeahead(query: string, options?: { readonly count?: number }): Promise<unknown>;
  exactMatch(query: string): Promise<unknown>;
  tickerOverview(assetSymbol: string, options?: CashtagChartOptions): Promise<unknown>;
  tickerPosts(
    rawQuery: string,
    options?: PageOptions & { readonly product?: string },
  ): Promise<TimelinePage<Tweet>>;
  tickerYearStats(assetSymbol: string): Promise<unknown>;
  chartSheet(assetSymbol: string, options?: CashtagChartOptions): Promise<unknown>;
  chartData(assetSymbol: string, options?: CashtagChartOptions): Promise<unknown>;
  hoverCard(assetSymbol: string): Promise<unknown>;
  watchlist(limit?: number): Promise<unknown>;
  addToWatchlist(restId: string): Promise<unknown>;
  removeFromWatchlist(restId: string): Promise<unknown>;
}

export function createCashtagsNamespace(core: ClientCore): CashtagsNamespace {
  return {
    typeahead: (query, options = {}) =>
      core.graphql("cashtagTypeaheadQuery", {
        variables: { query, count: options.count ?? 10 },
      }),
    exactMatch: (query) =>
      core.graphql("cashtagAttachmentsExactMatchQuery", { variables: { query } }),
    tickerOverview: (assetSymbol, options = {}) =>
      core.graphql("TickerOverviewQuery", {
        variables: {
          assetSymbol,
          ...(options.candleSize ? { candleSize: options.candleSize } : {}),
          ...(options.timeframe ? { timeframe: options.timeframe } : {}),
        },
      }),
    async tickerPosts(rawQuery, options = {}) {
      const raw = await core.graphql("TickerPostsQuery", {
        variables: {
          rawQuery,
          product: options.product ?? "Top",
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },
    tickerYearStats: (assetSymbol) =>
      core.graphql("TickerYearStatsQuery", { variables: { assetSymbol } }),
    chartSheet: (assetSymbol, options = {}) =>
      core.graphql("smartTagChartSheetQuery", {
        variables: {
          assetSymbol,
          ...(options.candleSize ? { candleSize: options.candleSize } : {}),
          ...(options.timeframe ? { timeframe: options.timeframe } : {}),
        },
      }),
    chartData: (assetSymbol, options = {}) =>
      core.graphql("smartTagChartSheetChartDataRefetchQuery", {
        variables: {
          assetSymbol,
          ...(options.candleSize ? { candleSize: options.candleSize } : {}),
          ...(options.timeframe ? { timeframe: options.timeframe } : {}),
        },
      }),
    hoverCard: (assetSymbol) =>
      core.graphql("smartTagHoverCardQuery", { variables: { assetSymbol } }),
    watchlist: (limit = 50) =>
      core.graphql("watchlistListQuery", { requireAuth: true, variables: { limit } }),
    addToWatchlist: (restId) =>
      core.graphql("watchlistToggleAddMutation", {
        method: "POST",
        requireAuth: true,
        variables: { restId },
      }),
    removeFromWatchlist: (restId) =>
      core.graphql("watchlistToggleRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { restId },
      }),
  };
}
