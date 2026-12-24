import { parseTimeline, parseUserTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet, User } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface CommunitiesNamespace {
  get(communityId: string): Promise<unknown>;
  explore(options?: PageOptions & { readonly topicId?: string }): Promise<unknown>;
  exploreTopics(): Promise<unknown>;
  home(options?: PageOptions): Promise<unknown>;
  homeRanked(options?: PageOptions): Promise<unknown>;
  memberships(options?: PageOptions): Promise<unknown>;
  search(query: string): Promise<unknown>;
  join(communityId: string): Promise<unknown>;
  leave(communityId: string): Promise<unknown>;
  requestJoin(communityId: string, answer: string): Promise<unknown>;
  timeline(communityId: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  timelineRanked(
    communityId: string,
    options?: PageOptions & { readonly displayLocation?: string; readonly rankingMode?: string },
  ): Promise<TimelinePage<Tweet>>;
  timelineMedia(communityId: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  members(communityId: string, options?: PageOptions): Promise<TimelinePage<User>>;
  inviteMember(communityId: string, userId: string): Promise<unknown>;
  setMemberRole(communityId: string, userId: string, role: string): Promise<unknown>;
  moderationLog(communityId: string): Promise<unknown>;
  moderationLogPosts(communityId: string, options?: PageOptions): Promise<unknown>;
  moderationLogMembers(communityId: string, options?: PageOptions): Promise<unknown>;
  moderationLogBanned(communityId: string, options?: PageOptions): Promise<unknown>;
  rules(communityId: string): Promise<unknown>;
  createRule(communityId: string, name: string, description: string): Promise<unknown>;
  updateRule(
    communityId: string,
    ruleId: string,
    name: string,
    description: string,
  ): Promise<unknown>;
  removeRule(communityId: string, ruleId: string): Promise<unknown>;
  reorderRules(communityId: string, ruleIds: readonly string[]): Promise<unknown>;
  spamKeywords(communityId: string): Promise<unknown>;
  updateSpamKeywords(communityId: string, keywords: readonly string[]): Promise<unknown>;
  createSpotlight(communityId: string): Promise<unknown>;
  updateSpotlight(communityId: string, moduleId: string): Promise<unknown>;
  deleteSpotlight(moduleId: string): Promise<unknown>;
  analytics(communityId: string): Promise<unknown>;
}

export function createCommunitiesNamespace(core: ClientCore): CommunitiesNamespace {
  return {
    get: (communityId) => core.graphql("CommunityByRestId", { variables: { communityId } }),
    explore: (options = {}) =>
      core.graphql("communitiesExploreQuery", {
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.topicId ? { topicId: options.topicId } : {}),
          ...options.variables,
        },
        providers: options.providers,
      }),
    exploreTopics: () => core.graphql("communitiesExploreTopicsQuery"),
    home: (options = {}) =>
      core.graphql("communitiesHomeQuery", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    homeRanked: (options = {}) =>
      core.graphql("communitiesHomeRankedQuery", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    memberships: (options = {}) =>
      core.graphql("communitiesMembershipsQuery", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    search: (query) => core.graphql("communitiesSearchResultsQuery", { variables: { query } }),
    join: (communityId) =>
      core.graphql("communityJoinButtonJoinMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId },
      }),
    leave: (communityId) =>
      core.graphql("communityJoinButtonLeaveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId },
      }),
    requestJoin: (communityId, answer) =>
      core.graphql("communityJoinButtonRequestMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, answer },
      }),
    async timeline(communityId, options = {}) {
      const raw = await core.graphql("communityTimelineQuery", {
        variables: {
          communityId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },
    async timelineRanked(communityId, options = {}) {
      const raw = await core.graphql("communityTimelineRankedQuery", {
        variables: {
          communityId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.displayLocation ? { displayLocation: options.displayLocation } : {}),
          ...(options.rankingMode ? { rankingMode: options.rankingMode } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },
    async timelineMedia(communityId, options = {}) {
      const raw = await core.graphql("communityTimelineMediaQuery", {
        variables: {
          communityId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },
    async members(communityId, options = {}) {
      const raw = await core.graphql("communityMembersQuery", {
        variables: {
          communityId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseUserTimeline(raw);
    },
    inviteMember: (communityId, userId) =>
      core.graphql("communityMembersInviteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, userId },
      }),
    setMemberRole: (communityId, userId, role) =>
      core.graphql("communityMembersRoleMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, userId, role },
      }),
    moderationLog: (communityId) =>
      core.graphql("communityModerationLogQuery", {
        requireAuth: true,
        variables: { communityId },
      }),
    moderationLogPosts: (communityId, options = {}) =>
      core.graphql("communityModerationLogPostsPageQuery", {
        requireAuth: true,
        variables: {
          communityId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    moderationLogMembers: (communityId, options = {}) =>
      core.graphql("communityModerationLogMembersPageQuery", {
        requireAuth: true,
        variables: {
          communityId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    moderationLogBanned: (communityId, options = {}) =>
      core.graphql("communityModerationLogBannedPageQuery", {
        requireAuth: true,
        variables: {
          communityId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    rules: (communityId) => core.graphql("CommunityRulesQuery", { variables: { communityId } }),
    createRule: (communityId, name, description) =>
      core.graphql("communityRulesSettingsCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, name, description },
      }),
    updateRule: (communityId, ruleId, name, description) =>
      core.graphql("communityRulesSettingsUpdateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, ruleId, name, description },
      }),
    removeRule: (communityId, ruleId) =>
      core.graphql("communityRulesSettingsRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, ruleId },
      }),
    reorderRules: (communityId, ruleIds) =>
      core.graphql("communityRulesSettingsReorderMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, ruleIds: [...ruleIds] },
      }),
    spamKeywords: (communityId) =>
      core.graphql("communitySpamKeywordsQuery", { requireAuth: true, variables: { communityId } }),
    updateSpamKeywords: (communityId, keywords) =>
      core.graphql("communitySpamKeywordsMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, keywords: [...keywords] },
      }),
    createSpotlight: (communityId) =>
      core.graphql("communitiesSpotlightModalCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId },
      }),
    updateSpotlight: (communityId, moduleId) =>
      core.graphql("communitiesSpotlightModalUpdateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { communityId, moduleId },
      }),
    deleteSpotlight: (moduleId) =>
      core.graphql("communitiesSpotlightModalDeleteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { moduleId },
      }),
    analytics: (communityId) =>
      core.graphql("communityAnalyticsQuery", { requireAuth: true, variables: { communityId } }),
  };
}
