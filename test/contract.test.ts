import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { CatalogIndex, loadCatalogFile } from "../src/discovery/catalog/index.ts";

const LIVE_CATALOG = "/home/drktgh/github/drktgh/virtual/apps/com/x/www/.cache/x-apis.json";

const CORE_OPS = [
  "viewerQuery",
  "UserByScreenName",
  "UsersByRestIds",
  "setupProfileFlowSlotViewerProfileQuery",
  "UserTweets",
  "HomeTimeline",
  "HomeLatestTimelineQuery",
  "SearchByRawQuery",
  "TweetDetail",
  "TweetResultByRestId",
  "CreateTweet",
  "FavoriteTweet",
  "CreateRetweet",
  "contentDisclosureModalUpdateMutation",
  "contentDisclosureModalRemoveMutation",
  "brandPartnerReviewApproveMutation",
  "pinTweetMutation",
  "unpinTweetMutation",
  "highlightItemHighlightMutation",
  "hideReplyItemMutation",
  "tweetEditHistoryQuery",
  "AboutAccountQuery",
  "UserArticlesTweets",
  "ListByIdQuery",
  "ListTimeline",
  "ListMemberAdd",
  "BookmarkTimeline",
  "bookmarkCollectionQuery",
  "historyClearMutation",
  "NotificationsTimeline",
  "notificationDetailQuery",
  "exploreTrendsQuery",
  "grokAccountJwtQuery",
  "GrokShare",
  "CommunityByRestId",
  "communityTimelineQuery",
  "ArticleByEntityIdQuery",
  "draftPostsQuery",
  "scheduledPostsQuery",
  "CommunityNotesHomePageQuery",
  "TickerOverviewQuery",
  "AudioSpaceById",
  "blockedAccountsQuery",
  "SportsHubBySport",
  "electionsHubQuery",
  "immersiveTimelineQuery",
  "moneyAccessGateQuery",
  "dropsListQuery",
  "accountOverviewDailyQuery",
  "videoDetailsProviderQuery",
  "businessInsightsOverviewTabQuery",
  "PremiumHubQuery",
  "boostedPostsQuery",
  "delegateAccountsQuery",
  "professionalHomeQuery",
] as const;

describe("automated catalog contract verification", () => {
  test.skipIf(!existsSync(LIVE_CATALOG))(
    "every core namespace GraphQL operation resolves in live cached x-apis.json",
    () => {
      const raw = loadCatalogFile(LIVE_CATALOG);
      expect(raw).not.toBeNull();
      if (!raw) return;

      const index = new CatalogIndex(raw);
      const missing: string[] = [];
      for (const opName of CORE_OPS) {
        if (!index.getOperation(opName)) {
          missing.push(opName);
        }
      }
      expect(missing).toEqual([]);
    },
  );
});
