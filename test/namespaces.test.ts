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
    chunk: "assets/ns.js",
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

const OP_NAMES: readonly [string, "query" | "mutation"][] = [
  ["CreateTweet", "mutation"],
  ["pinTweetMutation", "mutation"],
  ["unpinTweetMutation", "mutation"],
  ["highlightItemHighlightMutation", "mutation"],
  ["highlightItemUndoMutation", "mutation"],
  ["hideReplyItemMutation", "mutation"],
  ["unhideReplyMutation", "mutation"],
  ["hiddenRepliesModeratedTimelineQuery", "query"],
  ["tweetEditHistoryQuery", "query"],
  ["changeConversationControlPutMutation", "mutation"],
  ["changeConversationControlDeleteMutation", "mutation"],
  ["SearchByRawQuery", "query"],
  ["leaveConversationMutation", "mutation"],
  ["postLabelPageSubmitAppealMutation", "mutation"],
  ["gifPickerModalQuery", "query"],
  ["UsersByRestIds", "query"],
  ["AboutAccountQuery", "query"],
  ["userExtendedProfileQuery", "query"],
  ["AccountParodyRadioQuery", "query"],
  ["AccountParodyUpdateLabelMutation", "mutation"],
  ["UserArticlesTweets", "query"],
  ["UserOriginalsTimeline", "query"],
  ["UserRepostsTimeline", "query"],
  ["UserLiveTimeline", "query"],
  ["UserSuperFollowTweets", "query"],
  ["verifiedFollowersQuery", "query"],
  ["followersYouFollowQuery", "query"],
  ["acceptFollowRequestMutation", "mutation"],
  ["denyFollowRequestMutation", "mutation"],
  ["cancelFollowRequestMutation", "mutation"],
  ["removeFollowerMutation", "mutation"],
  ["ListMemberAdd", "mutation"],
  ["ListTimeline", "query"],
  ["listSubscribersQuery", "query"],
  ["userListsQuery", "query"],
  ["listsManagementQuery", "query"],
  ["listsMembershipsQuery", "query"],
  ["ListsDiscovery", "query"],
  ["listSearchBoxQuery", "query"],
  ["pinListButtonPinMutation", "mutation"],
  ["pinListButtonUnpinMutation", "mutation"],
  ["listBannerFieldPutMutation", "mutation"],
  ["listEditSlotDeleteBannerMutation", "mutation"],
  ["bookmarkFolderPagesQuery", "query"],
  ["bookmarkCollectionQuery", "query"],
  ["bookmarksAddToFolderPutMutation", "mutation"],
  ["bookmarksAddToFolderRemoveMutation", "mutation"],
  ["bookmarksFolderModalsEditMutation", "mutation"],
  ["bookmarksFolderModalsDeleteMutation", "mutation"],
  ["historyClearMutation", "mutation"],
  ["pinnedTimelinesQuery", "query"],
  ["pinnedTimelinesManagementSheetUpdateMutation", "mutation"],
  ["immersiveTimelineQuery", "query"],
  ["feedbackContextApplyMutation", "mutation"],
  ["globalSearchTypeaheadQuery", "query"],
  ["mentionTypeaheadQuery", "query"],
  ["hashtagTypeaheadQuery", "query"],
  ["notificationDetailQuery", "query"],
  ["tweetNotificationsQuery", "query"],
];

function createRecordingClient() {
  const calls: TransportRequest[] = [];
  const catalog: XApiCatalog = {
    generatedAt: new Date().toISOString(),
    origin: "https://x.com",
    build: "m3",
    entry: null,
    graphql: {
      endpoint: "https://api.x.com/graphql",
      operations: OP_NAMES.map(([n, k]) => makeOp(n, k)),
    },
    rest: [],
  };

  const transport: TwitterTransport = {
    isAuthenticated: true,
    async request(req): Promise<TransportResponse> {
      calls.push(req);
      let json: unknown = { data: { ok: true } };
      if (req.url.includes("cards/create.json")) {
        json = { card_uri: "card://poll_123" };
      } else if (req.url.includes("CreateTweet")) {
        json = {
          data: {
            create_tweet: {
              tweet_results: { result: { rest_id: "pt1", legacy: { full_text: "poll" } } },
            },
          },
        };
      } else if (req.url.includes("UsersByRestIds")) {
        json = {
          data: {
            users: [
              { result: { rest_id: "1", core: { screen_name: "a", name: "A" } } },
              { result: { rest_id: "2", core: { screen_name: "b", name: "B" } } },
            ],
          },
        };
      } else if (req.url.includes("update_profile_image.json")) {
        json = { id_str: "1", screen_name: "a", name: "A" };
      } else if (req.url.includes("media/upload.json")) {
        json = { media_id_string: "m42", size: 3 };
      }
      return { ok: true, status: 200, url: req.url, headers: {}, text: JSON.stringify(json), json };
    },
  };

  return { client: createTwitterClient({ catalog, transport }), calls };
}

describe("Milestone 3 namespace depth", () => {
  test("tweets: polls, pin, highlight, hideReply, editHistory, conversationControl, quotes, leave, appeal, gifs", async () => {
    const { client, calls } = createRecordingClient();

    await client.tweets.create("Best runtime?", {
      poll: { choices: ["Bun", "Node", "Deno"], durationMinutes: 60 },
    });
    expect(calls[0]?.url).toBe("https://caps.x.com/v2/cards/create.json");
    const createBody = typeof calls[1]?.body === "string" ? JSON.parse(calls[1].body) : {};
    expect(createBody.variables.card_uri).toBe("card://poll_123");

    await client.tweets.pin("t1");
    await client.tweets.unpin("t1");
    await client.tweets.highlight("t1");
    await client.tweets.unhighlight("t1");
    await client.tweets.hideReply("t2");
    await client.tweets.unhideReply("t2");
    await client.tweets.hiddenReplies("t1");
    await client.tweets.editHistory("t1");
    await client.tweets.updateConversationControl("t1", "ByInvitation");
    await client.tweets.updateConversationControl("t1", null);
    await client.tweets.quotes("t1");
    await client.tweets.leaveConversation("t1");
    await client.tweets.appealLabel("t1", "false positive");
    await client.tweets.searchGifs("tiger");

    expect(calls.some((c) => c.url.includes("pinTweetMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("unpinTweetMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("highlightItemHighlightMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("highlightItemUndoMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("hideReplyItemMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("unhideReplyMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("hiddenRepliesModeratedTimelineQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("tweetEditHistoryQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("changeConversationControlPutMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("changeConversationControlDeleteMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("quoted_tweet_id%3At1"))).toBe(true);
    expect(calls.some((c) => c.url.includes("leaveConversationMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("postLabelPageSubmitAppealMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("gifPickerModalQuery"))).toBe(true);
  });

  test("users: batch getByIds, about, parody, extra timelines, follow requests, avatar/banner, muted keywords", async () => {
    const { client, calls } = createRecordingClient();
    const batch = await client.users.getByIds(["1", "2"]);
    expect(batch.map((u) => u.username)).toEqual(["a", "b"]);

    await client.users.about("@tigerman");
    await client.users.extendedProfile();
    await client.users.parodyLabel();
    await client.users.setParodyLabel("Parody");
    await client.users.articles("tigerman");
    await client.users.originals("tigerman");
    await client.users.reposts("tigerman");
    await client.users.live("tigerman");
    await client.users.superFollowTweets("tigerman");
    await client.users.verifiedFollowers("tigerman");
    await client.users.followersYouFollow("tigerman");
    await client.users.acceptFollowRequest("9");
    await client.users.denyFollowRequest("9");
    await client.users.cancelFollowRequest("9");
    await client.users.removeFollower("9");
    expect((await client.users.updateAvatar(new Uint8Array([1, 2, 3])))?.id).toBe("1");
    await client.users.updateBanner(new Uint8Array([4, 5, 6]));
    await client.users.mutedKeywords();
    await client.users.createMutedKeyword("spoiler");
    await client.users.updateMutedKeyword("mk1", { keyword: "spoilers" });
    await client.users.deleteMutedKeyword(["mk1", "mk2"]);
    await client.users.advancedMuteFilters();
    await client.users.updateAdvancedMuteFilters({ filter_default_profile_image: true });

    expect(calls.some((c) => c.url.includes("AboutAccountQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("UserArticlesTweets"))).toBe(true);
    expect(calls.some((c) => c.url.includes("mutes/keywords/create.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("mutes/advanced_filters.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("update_profile_banner.json"))).toBe(true);
  });

  test("lists, bookmarks, timelines, search, notifications, and media depth", async () => {
    const { client, calls } = createRecordingClient();

    await client.lists.addMember("l1", "u1");
    await client.lists.tweets("l1");
    await client.lists.subscribers("l1");
    await client.lists.owned();
    await client.lists.owned("tigerman");
    await client.lists.memberships("tigerman");
    await client.lists.discover();
    await client.lists.search("rust");
    await client.lists.pin("l1");
    await client.lists.unpin("l1");
    await client.lists.setBanner("l1", "m1");
    await client.lists.deleteBanner("l1");

    await client.bookmarks.folders();
    await client.bookmarks.folderTweets("f1");
    await client.bookmarks.addToFolder("f1", "t1");
    await client.bookmarks.removeFromFolder("f1", "t1");
    await client.bookmarks.renameFolder("f1", "Renamed");
    await client.bookmarks.deleteFolder("f1");
    await client.bookmarks.clearAll();

    await client.timelines.pinned();
    await client.timelines.updatePinned(["item1"]);
    await client.timelines.immersive({ pageName: "videos" });
    await client.timelines.applyFeedback("encoded_fb");

    await client.search.globalTypeahead("$BTC");
    await client.search.mentionTypeahead("tiger");
    await client.search.hashtagTypeahead("bun");
    await client.search.getSafety("u1");
    await client.search.updateSafety("u1", { optInFiltering: true });

    await client.notifications.detail("n1");
    await client.notifications.tweetNotifications();
    await client.notifications.restBadgeCounts();
    await client.notifications.updateSettings("push", { mentions: true });

    await client.media.addSubtitles("m1", "amplify_video", [
      { media_id: "sub1", language_code: "en", display_name: "English" },
    ]);
    await client.media.deleteMediaTags("t1");

    const badgeCall = calls.find((c) => c.url.includes("badge_count.json"));
    expect(badgeCall?.headers?.["x-twitter-active-user"]).toBe("no");
    expect(calls.some((c) => c.url.includes("ListMemberAdd"))).toBe(true);
    expect(calls.some((c) => c.url.includes("bookmarkCollectionQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("historyClearMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("immersiveTimelineQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("globalSearchTypeaheadQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("searchSafetyReadonly"))).toBe(true);
    expect(calls.some((c) => c.url.includes("notifications/settings/push.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("media/subtitles/create.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("media/media_tags/delete.json"))).toBe(true);
  });
});
