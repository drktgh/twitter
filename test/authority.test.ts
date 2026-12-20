import { describe, expect, test } from "bun:test";
import {
  SUBSCRIPTION_PRODUCT_IDS,
  TwitterClient,
  canEditList,
  evaluateEditTweetEligibility,
  evaluateTweetAction,
  getCommunityRole,
  isDelegateAdminOnlyRoute,
  isRouteBlockedForDelegate,
  parseLimitedActions,
  parseTweet,
  parseViewerClaims,
  parseViewerStanding,
  type TransportRequest,
  type TwitterTransport,
  type XApiCatalog,
} from "../src/index.ts";

function makeMockCatalog(names: readonly string[]): XApiCatalog {
  return {
    generatedAt: new Date().toISOString(),
    origin: "https://x.com",
    build: "test",
    entry: null,
    graphql: {
      endpoint: "https://api.x.com/graphql",
      operations: names.map((name) => ({
        name,
        id: `id_${name}`,
        kind: name.endsWith("Mutation") ? "mutation" : "query",
        url: `https://api.x.com/graphql/id_${name}/${name}`,
        chunk: "assets/test.js",
        metadata: {
          forcePost: false,
          keepalive: false,
          asLoggedInAccount: name === "actAsAdminGateQuery",
          getSendVariables: false,
          headers: {},
        },
        request: { method: "GET", url: "", headers: [] },
      })),
    },
    rest: [],
  };
}

describe("authority: viewer claims & 13 subscription buckets", () => {
  test("SUBSCRIPTION_PRODUCT_IDS exposes all 13 canonical buckets", () => {
    expect(Object.keys(SUBSCRIPTION_PRODUCT_IDS)).toHaveLength(13);
    expect(SUBSCRIPTION_PRODUCT_IDS.premium_standard).toContain("rogue-one-prod-2");
  });

  test("parseViewerClaims strips prefix, hydrates client_feature_switch, and sets holdsUnifiedPlan", () => {
    const entitlements = parseViewerClaims({
      data: {
        viewer_v2: {
          claims: [
            {
              rest_id: "sub:premium-plus",
              origin: "Commerce",
              resources: [
                { rest_id: "client_feature_switch/subscriptions_feature_labs_1004/true" },
                { rest_id: "client_feature_switch/subscriptions_feature_highlights/true" },
              ],
            },
            {
              rest_id: "verified-organizations-gov-affiliate-prod-1",
              origin: "Legacy",
              resources: [],
            },
          ],
        },
      },
    });
    expect(entitlements.hasSubscription("premium_plus")).toBe(true);
    expect(entitlements.hasSubscription("verified_org_gov_affiliate")).toBe(true);
    expect(entitlements.holdsUnifiedPlan).toBe(true);
    expect(entitlements.isAnyPremiumSubscriber).toBe(true);
    expect(entitlements.isGovVerifiedOrg).toBe(true);
    expect(entitlements.isVerifiedOrgAffiliate).toBe(true);
    expect(entitlements.hasFeature("subscriptions_feature_labs_1004")).toBe(true);
    expect(entitlements.hasFeature("subscriptions_feature_highlights")).toBe(true);
  });

  test("parseViewerStanding reads standing flags and pinned items", () => {
    const standing = parseViewerStanding(
      {
        data: {
          viewer_v2: {
            is_tfe_restricted_session: false,
            is_active_creator: true,
            claims: [],
            user_results: {
              result: {
                rest_id: "42",
                has_graduated_access: true,
                core: { screen_name: "tigerman" },
                privacy: { suspended: false, protected: true },
                verification: { is_blue_verified: true, verified_type: "Business" },
                pinned_items: { tweet_ids_str: ["999"] },
              },
            },
          },
        },
      },
      { isDelegated: true, canAccessPayments: true },
    );
    expect(standing.userId).toBe("42");
    expect(standing.screenName).toBe("tigerman");
    expect(standing.isActiveCreator).toBe(true);
    expect(standing.hasGraduatedAccess).toBe(true);
    expect(standing.isProtected).toBe(true);
    expect(standing.isBlueVerified).toBe(true);
    expect(standing.verifiedType).toBe("Business");
    expect(standing.pinnedTweetIds).toEqual(["999"]);
    expect(standing.isDelegated).toBe(true);
    expect(standing.canAccessPayments).toBe(false);
  });
});

describe("authority: 9-condition edit eligibility & 18 limited_actions", () => {
  const baseTweetRaw = {
    __typename: "TweetWithVisibilityResults",
    limited_action_results: {
      limited_actions: [
        {
          limited_action_type: "Reply",
          prompt: {
            headline: { text: "Replies limited" },
            subtext: { text: "Only mentioned accounts can reply" },
            cta_type: "SeeConversation",
          },
        },
      ],
    },
    tweet: {
      __typename: "Tweet",
      rest_id: "100",
      conversation_control: { policy: "ByInvitation" },
      core: {
        user_results: {
          result: {
            rest_id: "42",
            core: { screen_name: "tigerman" },
            privacy: { protected: true },
          },
        },
      },
      edit_control: {
        edit_tweet_ids: ["99", "100"],
        edits_remaining: "4",
        editable_until_msecs: String(2_000_000),
        is_edit_eligible: true,
      },
      legacy: { full_text: "hello world" },
    },
  };

  test("parseLimitedActions & parseTweet capture limited_actions and conversationControlPolicy", () => {
    const parsed = parseLimitedActions(baseTweetRaw.limited_action_results);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.type).toBe("Reply");
    expect(parsed[0]?.headline).toBe("Replies limited");

    const tweet = parseTweet(baseTweetRaw);
    expect(tweet).not.toBeNull();
    expect(tweet?.limitedActions?.[0]?.type).toBe("Reply");
    expect(tweet?.conversationControlPolicy).toBe("ByInvitation");
  });

  test("evaluateEditTweetEligibility enforces all 9 exact x-web conditions", () => {
    const tweet = parseTweet(baseTweetRaw);
    if (!tweet) throw new Error("expected tweet");
    const claims = parseViewerClaims([
      {
        rest_id: "premium-basic",
        resources: [{ rest_id: "client_feature_switch/subscriptions_feature_labs_1004/true" }],
      },
    ]);
    const flags = { subscriptions_feature_labs_1004: true };

    // All 9 conditions pass
    expect(
      evaluateEditTweetEligibility(tweet, {
        viewerId: "42",
        pinnedTweetIds: [],
        claims,
        featureFlags: flags,
        nowMs: 1_500_000,
      }),
    ).toEqual({ eligible: true, reasons: [] });

    // Failures across author, pinned, expired window, missing claim/flag
    const failing = evaluateEditTweetEligibility(tweet, {
      viewerId: "77",
      pinnedTweetIds: ["100"],
      claims: parseViewerClaims([]),
      featureFlags: {},
      nowMs: 3_000_000,
    });
    expect(failing.eligible).toBe(false);
    expect(failing.reasons).toContain("edit_window_expired");
    expect(failing.reasons).toContain("not_tweet_author");
    expect(failing.reasons).toContain("tweet_is_pinned");
    expect(failing.reasons).toContain("missing_edit_entitlement");
  });

  test("evaluateTweetAction enforces limited_actions, protected quote block, and delegate SendViaDm", () => {
    const tweet = parseTweet(baseTweetRaw);
    if (!tweet) throw new Error("expected tweet");

    const reply = evaluateTweetAction(tweet, "Reply");
    expect(reply.allowed).toBe(false);
    expect(reply.prompt?.ctaType).toBe("SeeConversation");

    const quote = evaluateTweetAction(tweet, "QuoteTweet");
    expect(quote.allowed).toBe(false);
    expect(quote.reasons).toContain("author_is_protected");

    const dm = evaluateTweetAction(tweet, "SendViaDm", { isDelegated: true });
    expect(dm.allowed).toBe(false);
    expect(dm.reasons).toContain("delegate_blocked");
  });

  test("community role, list ownership, and delegate route gates", () => {
    expect(getCommunityRole({ viewer_relationship: { role: "Moderator" } })).toEqual({
      role: "Moderator",
      canModerate: true,
    });
    expect(getCommunityRole({ viewer_relationship: { role: "Member" } })).toEqual({
      role: "Member",
      canModerate: false,
    });
    expect(canEditList({ owner_results: { result: { rest_id: "42" } } }, "42")).toBe(true);
    expect(canEditList({ owner_results: { result: { rest_id: "42" } } }, "99")).toBe(false);

    expect(isDelegateAdminOnlyRoute("/settings/delegate/members")).toBe(true);
    expect(isRouteBlockedForDelegate("/settings/explore")).toBe(false);
    expect(isRouteBlockedForDelegate("/i/chat")).toBe(true);
    expect(isRouteBlockedForDelegate("/settings/account")).toBe(true);
  });

  test("client.authority hydrates claim features and calls actAsAdminGateQuery without delegation headers", async () => {
    const seen: TransportRequest[] = [];
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req) {
        seen.push(req);
        if (req.url.includes("ViewerClaimsQuery")) {
          return {
            ok: true,
            status: 200,
            url: req.url,
            headers: {},
            text: "",
            json: {
              data: {
                viewer_v2: {
                  claims: [
                    {
                      rest_id: "premium-basic",
                      origin: "Commerce",
                      resources: [
                        { rest_id: "client_feature_switch/subscriptions_feature_labs_1004/true" },
                      ],
                    },
                  ],
                },
              },
            },
          };
        }
        return {
          ok: true,
          status: 200,
          url: req.url,
          headers: {},
          text: "",
          json: {
            data: {
              viewer_v2: {
                list_delegation_groups: [
                  { handle_results: { result: { __typename: "User", rest_id: "888" } } },
                ],
              },
            },
          },
        };
      },
    };

    const client = new TwitterClient({
      transport,
      actAsUserId: "888",
      catalog: makeMockCatalog(["ViewerClaimsQuery", "actAsAdminGateQuery"]),
    });

    const claims = await client.authority.claims();
    expect(claims.holdsUnifiedPlan).toBe(true);
    expect(client.featureFlags.subscriptions_feature_labs_1004).toBe(true);

    const isAdmin = await client.authority.isDelegateAdmin();
    expect(isAdmin).toBe(true);
    expect(seen[1]?.headers?.["x-act-as-user-id"]).toBeUndefined();
  });
});
