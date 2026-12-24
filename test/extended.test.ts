import { describe, expect, test } from "bun:test";
import { createTwitterClient } from "../src/client.ts";
import type { DiscoveredGraphQLOperation, XApiCatalog } from "../src/discovery/catalog/index.ts";
import type { TransportRequest, TransportResponse, TwitterTransport } from "../src/types.ts";

function makeOp(name: string, kind: "query" | "mutation"): DiscoveredGraphQLOperation {
  const method = kind === "mutation" ? "POST" : "GET";
  return {
    name,
    id: `id_${name}`,
    kind,
    url: `https://api.x.com/graphql/id_${name}/${name}`,
    chunk: "assets/ext.js",
    metadata: {
      forcePost: false,
      keepalive: false,
      asLoggedInAccount: false,
      getSendVariables: false,
      headers: {},
    },
    request: { method, url: `https://api.x.com/graphql/id_${name}/${name}`, headers: [] },
  };
}

const OPS: readonly [string, "query" | "mutation"][] = [
  ["grokAccountJwtQuery", "query"],
  ["LinkGrokAccount", "mutation"],
  ["GrokShare", "query"],
  ["AiTrendById", "query"],
  ["AiTrendByRestId", "query"],
  ["GrokCategoryTopics", "query"],
  ["GrokTags", "query"],
  ["grokSuggestionsQuery", "query"],
  ["grokSettingsQuery", "query"],
  ["grokSettingsPreferencesMutation", "mutation"],
  ["grokSettingsClearConversationsMutation", "mutation"],
  ["CommunityByRestId", "query"],
  ["communitiesExploreQuery", "query"],
  ["communitiesExploreTopicsQuery", "query"],
  ["communitiesHomeQuery", "query"],
  ["communitiesHomeRankedQuery", "query"],
  ["communitiesMembershipsQuery", "query"],
  ["communitiesSearchResultsQuery", "query"],
  ["communityJoinButtonJoinMutation", "mutation"],
  ["communityJoinButtonLeaveMutation", "mutation"],
  ["communityJoinButtonRequestMutation", "mutation"],
  ["communityTimelineQuery", "query"],
  ["communityTimelineRankedQuery", "query"],
  ["communityTimelineMediaQuery", "query"],
  ["communityMembersQuery", "query"],
  ["communityMembersInviteMutation", "mutation"],
  ["communityMembersRoleMutation", "mutation"],
  ["communityModerationLogQuery", "query"],
  ["communityModerationLogPostsPageQuery", "query"],
  ["communityModerationLogMembersPageQuery", "query"],
  ["communityModerationLogBannedPageQuery", "query"],
  ["CommunityRulesQuery", "query"],
  ["communityRulesSettingsCreateMutation", "mutation"],
  ["communityRulesSettingsUpdateMutation", "mutation"],
  ["communityRulesSettingsRemoveMutation", "mutation"],
  ["communityRulesSettingsReorderMutation", "mutation"],
  ["communitySpamKeywordsQuery", "query"],
  ["communitySpamKeywordsMutation", "mutation"],
  ["communitiesSpotlightModalCreateMutation", "mutation"],
  ["communitiesSpotlightModalUpdateMutation", "mutation"],
  ["communitiesSpotlightModalDeleteMutation", "mutation"],
  ["communityAnalyticsQuery", "query"],
  ["ArticleByEntityIdQuery", "query"],
  ["ArticleByTweetId", "query"],
  ["articleReaderModeByTweetIdQuery", "query"],
  ["articleComposerListQuery", "query"],
  ["articleComposerCreateDraftMutation", "mutation"],
  ["articleComposerUpdateTitleMutation", "mutation"],
  ["articleComposerUpdateContentMutation", "mutation"],
  ["articleComposerUpdateCoverMutation", "mutation"],
  ["articleComposerPublishMutation", "mutation"],
  ["articleComposerUnpublishMutation", "mutation"],
  ["articleComposerDeleteMutation", "mutation"],
  ["draftPostsQuery", "query"],
  ["saveDraftTweetCreateMutation", "mutation"],
  ["deleteDraftTweetsMutation", "mutation"],
  ["scheduledPostsQuery", "query"],
  ["scheduleTweetCreateMutation", "mutation"],
  ["deleteScheduledTweetMutation", "mutation"],
  ["CommunityNotesHomePageQuery", "query"],
  ["CommunityNotesSidebarQuery", "query"],
  ["ContributorProfilePageQuery", "query"],
  ["ContributorProfileNotesListQuery", "query"],
  ["useNoteEditorCreateMutation", "mutation"],
  ["useNoteRatingCreateMutation", "mutation"],
  ["useNoteRatingDeleteMutation", "mutation"],
  ["useAppealMutation", "mutation"],
  ["noteTranslationFeedbackMutation", "mutation"],
  ["MediaHistoryPageQuery", "query"],
  ["mediaHistoryMostLikedMatchesNextPageQuery", "query"],
  ["mediaHistoryRecentMatchesNextPageQuery", "query"],
  ["mediaHistorySimilarMatchesNextPageQuery", "query"],
  ["cashtagTypeaheadQuery", "query"],
  ["cashtagAttachmentsExactMatchQuery", "query"],
  ["TickerOverviewQuery", "query"],
  ["TickerPostsQuery", "query"],
  ["TickerYearStatsQuery", "query"],
  ["smartTagChartSheetQuery", "query"],
  ["smartTagChartSheetChartDataRefetchQuery", "query"],
  ["smartTagHoverCardQuery", "query"],
  ["watchlistListQuery", "query"],
  ["watchlistToggleAddMutation", "mutation"],
  ["watchlistToggleRemoveMutation", "mutation"],
  ["AudioSpaceById", "query"],
  ["spaceCardSubscribeMutation", "mutation"],
  ["BroadcastQuery", "query"],
  ["LatestBroadcastQuery", "query"],
  ["exploreLiveQuery", "query"],
  ["broadcastChatSessionSendMutation", "mutation"],
  ["broadcastChatModerationMuteMutation", "mutation"],
  ["broadcastChatModerationUnmuteMutation", "mutation"],
  ["broadcastChatModerationRemoveMutation", "mutation"],
  ["reactToMessageMutation", "mutation"],
  ["broadcastClipComposerQuery", "query"],
  ["broadcastClipEditorQuery", "query"],
  ["broadcastPageTitleFormMutation", "mutation"],
  ["broadcastViewerSessionMutation", "mutation"],
  ["blockedAccountsQuery", "query"],
  ["mutedAccountsQuery", "query"],
  ["downvoteButtonCreateMutation", "mutation"],
  ["downvoteButtonDeleteMutation", "mutation"],
  ["autoTranslateSettingsButtonQuery", "query"],
  ["autoTranslateSettingsButtonSaveMutation", "mutation"],
  ["StoryTopicStories", "query"],
  ["ExploreNewsFeed", "query"],
  ["SportsHubBySport", "query"],
  ["NBALiveGame", "query"],
  ["MLBGameHydrate", "query"],
  ["NFLGameOdds", "query"],
  ["NHLStandings", "query"],
  ["SoccerGameHydrate", "query"],
  ["FollowTeamRoster", "mutation"],
  ["electionsHubQuery", "query"],
  ["electionLiveResultsQuery", "query"],
  ["electionRaceForecastQuery", "query"],
  ["electionPollAveragesQuery", "query"],
  ["electionRacesQuery", "query"],
  ["liveEventTimelineQuery", "query"],
  ["liveEventReminderButtonMutation", "mutation"],
  ["immersiveTimelineQuery", "query"],
];

describe("Milestone 4 extended namespaces", () => {
  test("dispatches grok, dms, communities, articles, drafts, notes, cashtags, spaces, and 9 extra namespaces", async () => {
    const calls: TransportRequest[] = [];
    const catalog: XApiCatalog = {
      generatedAt: new Date().toISOString(),
      origin: "https://x.com",
      build: "m4",
      entry: null,
      graphql: {
        endpoint: "https://api.x.com/graphql",
        operations: OPS.map(([n, k]) => makeOp(n, k)),
      },
      rest: [],
    };
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req): Promise<TransportResponse> {
        calls.push(req);
        return {
          ok: true,
          status: 200,
          url: req.url,
          headers: {},
          text: '{"data":{}}',
          json: { data: {} },
        };
      },
    };
    const client = createTwitterClient({ catalog, transport });

    await client.grok.uploadAttachment(new Uint8Array([1, 2]), "image/png", { requestId: "xai-1" });
    await client.grok.getAttachment("m1");
    await client.grok.translate({ text: "bonjour" });
    await client.grok.accountJwt();
    await client.grok.share("s1");
    await client.grok.aiTrend("t1");
    await client.grok.updatePreferences({ allowGrokMemory: false });
    await client.grok.clearConversations();

    await client.dms.inbox();
    await client.dms.conversation("c1");
    await client.dms.send("c1", "hello");
    await client.dms.deleteMessage("dm1");
    await client.dms.markRead("c1", "dm1");
    await client.dms.addReaction("c1", "dm1", "like");
    await client.dms.removeReaction("c1", "dm1", "like");
    await client.dms.updateRelationshipState({ user_id: "1" });

    await client.communities.get("com1");
    await client.communities.join("com1");
    await client.communities.timeline("com1");
    await client.communities.members("com1");
    await client.communities.createRule("com1", "Be kind", "No spam");
    await client.communities.updateSpamKeywords("com1", ["spam"]);
    await client.communities.analytics("com1");

    await client.articles.getByEntityId("a1");
    await client.articles.createDraft("Title", {});
    await client.articles.publish("a1");

    await client.drafts.list();
    await client.drafts.save({ status: "draft" });
    await client.drafts.scheduled();
    await client.drafts.schedule(1800000000, { status: "later" });

    await client.notes.home();
    await client.notes.createNote({ tweetId: "t1", data: {} });
    await client.notes.mediaHistory("t1");

    await client.cashtags.tickerOverview("$BTC");
    await client.cashtags.tickerPosts("$BTC");
    await client.cashtags.addToWatchlist("btc1");

    await client.spaces.get("sp1");
    await client.spaces.subscribe("sp1");
    await client.spaces.broadcast("br1");
    await client.spaces.sendChat({ body: "hi" });

    await client.safety.blockedAccounts();
    await client.safety.downvote("t1");
    await client.safety.muteConversation("t1");
    await client.report.flow({ context: "tweet" });
    await client.translate.tweet("t1", "en");
    await client.topics.storyTopics("top1");
    await client.syndication.tweet("12345");
    await client.news.feed("news1");
    await client.sports.hub("NBA");
    await client.sports.nhlStandings();
    await client.elections.hub();
    await client.elections.liveEventTimeline("ev1");
    await client.immersive.timeline({ pageName: "videos" });

    expect(
      calls.some(
        (c) =>
          c.url.includes("/2/grok/attachment.json") && c.headers?.["x-xai-request-id"] === "xai-1",
      ),
    ).toBe(true);
    expect(calls.some((c) => c.url.includes("/1.1/dm/new2.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("communityJoinButtonJoinMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("articleComposerPublishMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("scheduleTweetCreateMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("useNoteEditorCreateMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("TickerOverviewQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("AudioSpaceById"))).toBe(true);
    expect(calls.some((c) => c.url.includes("cdn.syndication.twimg.com/tweet-result"))).toBe(true);
    expect(calls.some((c) => c.url.includes("SportsHubBySport"))).toBe(true);
    expect(calls.some((c) => c.url.includes("electionsHubQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("immersiveTimelineQuery"))).toBe(true);
  });
});
