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
    chunk: "assets/biz.js",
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
  ["chatInviteHandoffQuery", "query"],
  ["dmReportMessageListSlotQuery", "query"],
  ["screenNameMessagesCreateQuery", "query"],
  ["xchatUnreadCountShowAllGrokBotsQuery", "query"],
  ["moneyAccessGateQuery", "query"],
  ["paymentsSessionCreateAuthTokenMutation", "mutation"],
  ["likeTransferViewerQuery", "query"],
  ["likeTransferRecipientQuery", "query"],
  ["likeTransferCreateTransferMutation", "mutation"],
  ["MoneyClaimMetadataQuery", "query"],
  ["MoneyAccountInvitationMetadataQuery", "query"],
  ["moneyAuthorizeConfigQuery", "query"],
  ["moneyCreatorHandoffQuery", "query"],
  ["moneyCreatorHandoffLinkPayoutMutation", "mutation"],
  ["moneyCreatorHandoffUpdateEntityMutation", "mutation"],
  ["xmoneyApiLinkCheckoutSessionPreviewQuery", "query"],
  ["dropsListQuery", "query"],
  ["handlePageQuery", "query"],
  ["handlesViewerQuery", "query"],
  ["requestsListQuery", "query"],
  ["watchButtonAddMutation", "mutation"],
  ["watchButtonRemoveMutation", "mutation"],
  ["watchButtonRefetchQuery", "query"],
  ["watchlistListQuery", "query"],
  ["accountOverviewDailyQuery", "query"],
  ["postDetailsProviderQuery", "query"],
  ["tweetAnalyticsQuery", "query"],
  ["videoDetailsProviderQuery", "query"],
  ["businessInsightsOverviewTabQuery", "query"],
  ["businessInsightsMonitorTabPostsQuery", "query"],
  ["createInsightInputMutation", "mutation"],
  ["toggleAlertNotificationMutation", "mutation"],
  ["creatorSubscribePaywallQuery", "query"],
  ["creatorSubscribersQuery", "query"],
  ["creatorSubscriptionsManageCancelMutation", "mutation"],
  ["PremiumHubQuery", "query"],
  ["verifiedAffiliatesQuery", "query"],
  ["verifiedOrgCheckoutMutation", "mutation"],
  ["verifiedCancelSubscriptionMutation", "mutation"],
  ["boostedPostsQuery", "query"],
  ["boostMyPostsQuery", "query"],
  ["preRollAdsEligibilityQuery", "query"],
  ["quickPromoteBudgetSelectBudgetsQuery", "query"],
  ["passkeyQuery", "query"],
  ["login_verificationQuery", "query"],
  ["delegateAccountsQuery", "query"],
  ["GroupsDelegateQuery", "query"],
  ["GroupDetailDelegateQuery", "query"],
  ["MembersDelegateQuery", "query"],
  ["professionalHomeQuery", "query"],
  ["professionalProfileModalSwitchToPersonalMutation", "mutation"],
];

describe("Milestone 5 xchat, money, handles, studio, insights & business surfaces", () => {
  test("dispatches all Milestone 5 namespaces with proper auth headers and paths", async () => {
    const calls: TransportRequest[] = [];
    const catalog: XApiCatalog = {
      generatedAt: new Date().toISOString(),
      origin: "https://x.com",
      build: "m5",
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

    await client.xchat.extractPublicKeys("u1");
    await client.xchat.deleteKeyRegistry("reg1");
    await client.xchat.inviteHandoff("inv1");
    await client.xchat.createFromScreenName("@tigerman");
    await client.xchat.unreadGrokBots();

    await client.money.accessGate();
    await client.money.createLikeTransfer(
      { amountLocalMicro: 1_000_000, postId: "p1", receiverTwitterUserId: "u2" },
      { forwardedWith: "fwd_tok", authToken: "xp_tok" },
    );
    await client.money.claimMetadata("lnk1");
    await client.money.linkCreatorPayout({ forwardedWith: "fwd_2" });
    await client.money.checkoutSessionPreview("tok");

    await client.handles.drops();
    await client.handles.get("@rare");
    await client.handles.watch("@rare");
    await client.handles.unwatch("wl1");

    await client.studio.postDetails("p1");
    await client.studio.videoDetails({ id: "v1", startTimeMs: 1000, endTimeMs: 2000 });
    await client.studio.tweetAnalytics("p1");

    await client.insights.overview();
    await client.insights.createInput({ title: "AI", advancedQuery: "AI lang:en" });
    await client.insights.toggleAlert({
      id: "i1",
      advancedQuery: "AI",
      notificationsEnabled: true,
    });

    await client.subscriptions.paywall("u1");
    await client.subscriptions.subscribers("tigerman");
    await client.subscriptions.cancel("sub_1", "https://x.com");

    await client.premium.hub();
    await client.premium.affiliates();
    await client.premium.cancelSubscription();

    await client.ads.boostedPosts("u1");
    await client.ads.quickPromoteBudgets("US");
    await client.ads.logPromotedContent({ impression_id: "imp" });
    await client.ads.videoPrerolls({ tweet_ids: ["1"] });

    await client.devices.passkeys();
    await client.devices.twoFactorSettings("u1");
    await client.devices.unregister({ token: "t" });

    await client.webpush.updatePermissionsState("web", "dev1", "notifications", { enabled: true });
    await client.delegates.accounts("u1");
    await client.delegates.groups();
    await client.professional.home({ now: 1, past7Days: 2, past14Days: 3 });
    await client.professional.switchToPersonal("u1");

    const moneyCall = calls.find((c) => c.url.includes("likeTransferCreateTransferMutation"));
    expect(moneyCall?.headers?.["x-xp-forwarded-with"]).toBe("fwd_tok");
    expect(moneyCall?.headers?.["x-xp-auth-token"]).toBe("xp_tok");
    expect(calls.some((c) => c.url.includes("/1.1/keyregistry/extract_public_keys/u1"))).toBe(true);
    expect(calls.some((c) => c.url.includes("/1.1/keyregistry/delete/reg1"))).toBe(true);
    expect(calls.some((c) => c.url.includes("videoDetailsProviderQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("businessInsightsOverviewTabQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("verifiedAffiliatesQuery"))).toBe(true);
    expect(calls.some((c) => c.url.includes("/1.1/promoted_content/log.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("/clients/permissionsState"))).toBe(true);
    expect(calls.some((c) => c.url.includes("GroupsDelegateQuery"))).toBe(true);
    expect(
      calls.some((c) => c.url.includes("professionalProfileModalSwitchToPersonalMutation")),
    ).toBe(true);
  });
});
