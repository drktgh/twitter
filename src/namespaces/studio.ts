import type { ClientCore } from "./index.ts";

export interface StudioNamespace {
  accountOverviewDaily(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  accountOverviewHourly(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  audienceOverview(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  postDetails(restId: string): Promise<unknown>;
  postAudience(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  postFirst48Hours(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  postLast48HoursOrganic(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  postMetricsTotal(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  postRealtime(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  tweetAnalytics(restId: string): Promise<unknown>;
  videoDetails(params: {
    readonly id: string;
    readonly startTimeMs: number;
    readonly endTimeMs: number;
    readonly granularity?: string;
  }): Promise<unknown>;
  videoMediaPosts(id: string): Promise<unknown>;
}

export function createStudioNamespace(core: ClientCore): StudioNamespace {
  return {
    accountOverviewDaily: (params) =>
      core.graphql("accountOverviewDailyQuery", { requireAuth: true, variables: params }),
    accountOverviewHourly: (params) =>
      core.graphql("accountOverviewHourlyQuery", { requireAuth: true, variables: params }),
    audienceOverview: (params) =>
      core.graphql("audienceOverviewDataQuery", { requireAuth: true, variables: params }),
    postDetails: (restId) =>
      core.graphql("postDetailsProviderQuery", {
        requireAuth: true,
        variables: { rest_id: restId },
      }),
    postAudience: (params) =>
      core.graphql("postDetailsProviderAudienceQuery", { requireAuth: true, variables: params }),
    postFirst48Hours: (params) =>
      core.graphql("postDetailsProviderFirst48HoursDataQuery", {
        requireAuth: true,
        variables: params,
      }),
    postLast48HoursOrganic: (params) =>
      core.graphql("postDetailsProviderLast48HoursOrganicDataQuery", {
        requireAuth: true,
        variables: params,
      }),
    postMetricsTotal: (params) =>
      core.graphql("postDetailsProviderMetricsTotalQuery", {
        requireAuth: true,
        variables: params,
      }),
    postRealtime: (params) =>
      core.graphql("postDetailsProviderRealtimeDataQuery", {
        requireAuth: true,
        variables: params,
      }),
    tweetAnalytics: (restId) =>
      core.graphql("tweetAnalyticsQuery", { requireAuth: true, variables: { restId } }),
    videoDetails: (params) =>
      core.graphql("videoDetailsProviderQuery", {
        requireAuth: true,
        variables: {
          id: params.id,
          start_time_ms: params.startTimeMs,
          end_time_ms: params.endTimeMs,
          granularity: params.granularity ?? "DAY",
        },
      }),
    videoMediaPosts: (id) =>
      core.graphql("videoDetailsProviderMediaPostsQuery", { requireAuth: true, variables: { id } }),
  };
}

export interface InsightsNamespace {
  overview(params?: Readonly<Record<string, unknown>>): Promise<unknown>;
  monitorPosts(params?: Readonly<Record<string, unknown>>): Promise<unknown>;
  monitorFilters(kind: string, limit?: number): Promise<unknown>;
  groups(params?: Readonly<Record<string, unknown>>): Promise<unknown>;
  groupCluster(
    restId: string,
    options?: { readonly postsCursor?: string; readonly postsLimit?: number },
  ): Promise<unknown>;
  createInput(params: {
    readonly title: string;
    readonly advancedQuery: string;
    readonly notificationsEnabled?: boolean;
    readonly tags?: readonly string[];
  }): Promise<unknown>;
  updateQuery(originalQuery: string, previousQuery: string): Promise<unknown>;
  toggleAlert(params: {
    readonly id: string;
    readonly advancedQuery: string;
    readonly notificationsEnabled: boolean;
  }): Promise<unknown>;
}

export function createInsightsNamespace(core: ClientCore): InsightsNamespace {
  return {
    overview: (params = {}) =>
      core.graphql("businessInsightsOverviewTabQuery", { requireAuth: true, variables: params }),
    monitorPosts: (params = {}) =>
      core.graphql("businessInsightsMonitorTabPostsQuery", {
        requireAuth: true,
        variables: params,
      }),
    monitorFilters: (kind, limit = 25) =>
      core.graphql("businessInsightsMonitorTabFiltersQuery", {
        requireAuth: true,
        variables: { kind, limit },
      }),
    groups: (params = {}) =>
      core.graphql("businessInsightsGroupsTabQuery", { requireAuth: true, variables: params }),
    groupCluster: (restId, options = {}) =>
      core.graphql("businessInsightsGroupsTabSelectedClusterQuery", {
        requireAuth: true,
        variables: {
          rest_id: restId,
          posts_limit: options.postsLimit ?? 20,
          ...(options.postsCursor ? { posts_cursor: options.postsCursor } : {}),
        },
      }),
    createInput: (params) =>
      core.graphql("createInsightInputMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          title: params.title,
          advanced_query: params.advancedQuery,
          notifications_enabled: params.notificationsEnabled ?? false,
          tags: params.tags ? [...params.tags] : [],
        },
      }),
    updateQuery: (originalQuery, previousQuery) =>
      core.graphql("queryInputMutation", {
        method: "POST",
        requireAuth: true,
        variables: { original_query: originalQuery, previous_query: previousQuery },
      }),
    toggleAlert: (params) =>
      core.graphql("toggleAlertNotificationMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          id: params.id,
          advancedQuery: params.advancedQuery,
          notificationsEnabled: params.notificationsEnabled,
        },
      }),
  };
}
