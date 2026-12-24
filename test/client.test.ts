import { describe, expect, test } from "bun:test";
import { createTwitterClient } from "../src/client.ts";
import type { DiscoveredGraphQLOperation, XApiCatalog } from "../src/discovery/catalog/index.ts";
import { TwitterApiError, TwitterRateLimitError } from "../src/errors.ts";
import type {
  ResponseHookInfo,
  TransportRequest,
  TransportResponse,
  TwitterTransport,
} from "../src/types.ts";

function op(
  name: string,
  kind: "query" | "mutation",
  providedVariables: readonly string[] = [],
  overrides: Partial<DiscoveredGraphQLOperation> = {},
): DiscoveredGraphQLOperation {
  const method = kind === "mutation" || overrides.metadata?.forcePost ? "POST" : "GET";
  return {
    name,
    id: `id_${name}`,
    kind,
    url: `https://api.x.com/graphql/id_${name}/${name}`,
    chunk: "assets/mock.js",
    metadata: {
      forcePost: false,
      keepalive: false,
      asLoggedInAccount: false,
      getSendVariables: false,
      headers: {},
      ...overrides.metadata,
    },
    request: { method, url: `https://api.x.com/graphql/id_${name}/${name}`, headers: [] },
    providedVariables,
    ...overrides,
  };
}

function makeCatalog(extraOps: readonly DiscoveredGraphQLOperation[] = []): XApiCatalog {
  return {
    generatedAt: new Date().toISOString(),
    origin: "https://x.com",
    build: "mock",
    entry: null,
    graphql: {
      endpoint: "https://api.x.com/graphql",
      operations: [
        op("TweetResultByRestId", "query"),
        op("TweetDetail", "query"),
        op("CreateTweet", "mutation"),
        op("deleteTweetMutation", "mutation"),
        op("FavoriteTweet", "mutation"),
        op("likeButtonControlUnfavoriteMutation", "mutation"),
        op("CreateRetweet", "mutation"),
        op("retweetButtonUnretweetMutation", "mutation"),
        op("tweetFavoritersQuery", "query"),
        op("tweetRetweetersQuery", "query"),
        op("viewerQuery", "query", [
          "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider",
        ]),
        op("UserByScreenName", "query"),
        op("UserTweets", "query"),
        op("followersQuery", "query"),
        op("followingQuery", "query"),
        op("HomeTimeline", "query", [
          "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider",
        ]),
        op("HomeLatestTimelineQuery", "query"),
        op("SearchByRawQuery", "query"),
        op("BookmarkTimeline", "query"),
        op("BookmarkAdd", "mutation"),
        op("BookmarkDelete", "mutation"),
        op("ListByIdQuery", "query"),
        op("ListCreate", "mutation"),
        op("NotificationsTimeline", "query"),
        op("fetchNotificationBadgeCountsQuery", "query"),
        op("exploreTrendsQuery", "query"),
        ...extraOps,
      ],
    },
    rest: [],
  };
}

function okResp(
  url: string,
  json: unknown,
  headers: Readonly<Record<string, string>> = {},
): TransportResponse {
  return { ok: true, status: 200, url, headers, text: JSON.stringify(json), json };
}

describe("TwitterClient (mock transport)", () => {
  test("injects resolved providers and dispatches all 10 namespaces cleanly", async () => {
    const calls: TransportRequest[] = [];
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req): Promise<TransportResponse> {
        calls.push(req);
        let json: unknown = { data: { ok: true } };
        if (req.url.includes("CreateTweet")) {
          json = {
            data: {
              create_tweet: {
                tweet_results: { result: { rest_id: "t1", legacy: { full_text: "hi" } } },
              },
            },
          };
        } else if (req.url.includes("deleteTweetMutation")) {
          json = { data: { delete_tweet: { tweet_results: {} } } };
        } else if (req.url.includes("viewerQuery") || req.url.includes("UserByScreenName")) {
          json = {
            data: {
              viewer: {
                user_results: {
                  result: { rest_id: "u1", core: { screen_name: "me", name: "Me" } },
                },
              },
              user_result_by_screen_name: {
                result: { rest_id: "u2", core: { screen_name: "x", name: "X" } },
              },
            },
          };
        } else if (req.url.includes("ListByIdQuery")) {
          json = { data: { list_by_rest_id_v2: { id_str: "l1", name: "Dev" } } };
        } else if (req.url.includes("ListCreate")) {
          json = { data: { list_create_v2: { list: { id_str: "l2", name: "New" } } } };
        } else if (req.url.includes("account/settings.json")) {
          json = {
            screen_name: "me",
            language: "en",
            protected: false,
            discoverable_by_email: true,
          };
        } else if (req.url.includes("media/upload.json")) {
          json = { media_id_string: "m99", size: 4 };
        } else if (req.url.includes("friendships/create.json")) {
          json = { id_str: "u2", screen_name: "x", name: "X" };
        }
        return okResp(req.url, json);
      },
    };

    const client = createTwitterClient({ catalog: makeCatalog(), transport });

    const created = await client.tweets.create("hi");
    expect(created?.id).toBe("t1");
    expect(await client.tweets.delete("t1")).toBe(true);
    await client.tweets.like("t1");
    await client.tweets.unlike("t1");
    await client.tweets.retweet("t1");
    await client.tweets.unretweet("t1");

    const me = await client.users.viewer();
    expect(me?.username).toBe("me");
    const viewerReq = calls.find((c) => c.url.includes("viewerQuery"));
    expect(viewerReq?.url).toContain("xclientsfeaturesappviewerisloggedinrelayprovider%22%3Atrue");

    const x = await client.users.getByUsername("@x");
    expect(x?.username).toBe("x");
    const followed = await client.users.follow("u2");
    expect(followed?.id).toBe("u2");

    await client.timelines.home({ count: 5 });
    await client.search.tweets("bun", { product: "Latest" });
    await client.bookmarks.add("t1");
    await client.bookmarks.remove("t1");

    const list = await client.lists.create("New");
    expect(list?.id).toBe("l2");
    await client.notifications.list({ timelineType: "Mentions" });
    await client.trends.trends({ count: 10 });

    const settings = await client.account.settings();
    expect(settings.screenName).toBe("me");

    const media = await client.media.upload(new Uint8Array([1, 2, 3, 4]), {
      mimeType: "image/png",
      altText: "pixel",
    });
    expect(media.mediaId).toBe("m99");
    expect(calls.some((c) => c.multipart && c.multipart.length === 1)).toBe(true);
  });

  test("honors asLoggedInAccount, metadata.headers, forcePost, fieldToggles, graphqlEndpoint, raw rest, and text ops", async () => {
    const calls: TransportRequest[] = [];
    const transport: TwitterTransport = {
      isAuthenticated: false,
      async request(req): Promise<TransportResponse> {
        calls.push(req);
        return okResp(req.url, { data: { ok: true } }, { "x-custom-resp": "yes" });
      },
    };

    const client = createTwitterClient({
      catalog: makeCatalog([
        op("DelegationStrippedOp", "query", [], {
          metadata: {
            forcePost: true,
            keepalive: true,
            asLoggedInAccount: true,
            getSendVariables: false,
            headers: { "X-Twitter-Polling": "true" },
          },
        }),
        op("NonPersistedOp", "query", [], {
          id: "",
          text: "query NonPersistedOp { viewer { id } }",
        }),
      ]),
      graphqlEndpoint: "https://x.com/i/api/graphql",
      transport,
    });

    await client.graphql("DelegationStrippedOp", {
      variables: { id: "1" },
      fieldToggles: { withArticleRichContentState: true },
      headers: { "X-Act-As-User-Id": "999", "x-contributor-version": "1" },
      timeoutMs: 4_321,
    });

    const first = calls[0];
    expect(first?.method).toBe("POST");
    expect(first?.requireAuth).toBeUndefined();
    expect(first?.keepalive).toBe(true);
    expect(first?.timeoutMs).toBe(4_321);
    expect(first?.url).toBe(
      "https://x.com/i/api/graphql/id_DelegationStrippedOp/DelegationStrippedOp",
    );
    expect(first?.headers?.["x-twitter-polling"]).toBe("true");
    expect(first?.headers?.["x-act-as-user-id"]).toBeUndefined();
    expect(first?.headers?.["x-contributor-version"]).toBeUndefined();
    expect(typeof first?.body === "string" && JSON.parse(first.body).fieldToggles).toEqual({
      withArticleRichContentState: true,
    });

    await client.graphql("NonPersistedOp", { variables: { a: 1 } });
    const second = calls[1];
    expect(second?.method).toBe("POST");
    expect(second?.url).toBe("https://x.com/i/api/graphql");
    expect(typeof second?.body === "string" && JSON.parse(second.body).query).toContain(
      "NonPersistedOp",
    );

    const rawResp = (await client.rest("/1.1/test.json", { raw: true })) as TransportResponse;
    expect(rawResp.headers["x-custom-resp"]).toBe("yes");
  });

  test("narrows isLikelyStaleOperation and handles onResponse + 429 rate-limit retries", async () => {
    const generic400 = new TwitterApiError("bad param", {
      status: 400,
      url: "https://api.x.com/graphql/abc/Op",
      errors: [{ message: "Invalid variable" }],
    });
    expect(generic400.isLikelyStaleOperation).toBe(false);

    const code34 = new TwitterApiError("sorry", {
      status: 400,
      url: "https://api.x.com/graphql/abc/Op",
      errors: [{ message: "Page does not exist", code: 34 }],
    });
    expect(code34.isLikelyStaleOperation).toBe(true);

    const gql404 = new TwitterApiError("not found", {
      status: 404,
      url: "https://api.x.com/graphql/abc/Op",
    });
    expect(gql404.isLikelyStaleOperation).toBe(true);

    const observed: ResponseHookInfo[] = [];
    let attempt = 0;
    const retryTransport: TwitterTransport = {
      isAuthenticated: true,
      async request(req): Promise<TransportResponse> {
        attempt += 1;
        if (attempt === 1) {
          return {
            ok: false,
            status: 429,
            url: req.url,
            headers: { "retry-after": "0", "x-rate-limit-remaining": "0" },
            text: "{}",
            json: {},
          };
        }
        return okResp(req.url, { data: { ok: true } }, { "x-rate-limit-remaining": "149" });
      },
    };

    const retryingClient = createTwitterClient({
      catalog: makeCatalog(),
      transport: retryTransport,
      retryOnRateLimit: true,
      maxRateLimitRetries: 1,
      onResponse: (info) => observed.push(info),
    });

    await retryingClient.graphql("TweetDetail", { variables: { id: "1" } });
    expect(attempt).toBe(2);
    expect(observed.length).toBe(2);
    expect(observed[0]?.status).toBe(429);
    expect(observed[0]?.rateLimit.remaining).toBe(0);
    expect(observed[1]?.rateLimit.remaining).toBe(149);

    const noRetryClient = createTwitterClient({
      catalog: makeCatalog(),
      transport: {
        isAuthenticated: true,
        async request(req): Promise<TransportResponse> {
          return {
            ok: false,
            status: 429,
            url: req.url,
            headers: { "retry-after": "5" },
            text: "{}",
            json: {},
          };
        },
      },
    });
    await expect(noRetryClient.graphql("TweetDetail")).rejects.toBeInstanceOf(
      TwitterRateLimitError,
    );
  });

  test("users.getById resolves via setupProfileFlowSlotViewerProfileQuery, UsersByRestIds, and fallback chain", async () => {
    const mkTransport = (responder: (req: TransportRequest) => unknown): TwitterTransport => ({
      isAuthenticated: true,
      async request(req): Promise<TransportResponse> {
        return okResp(req.url, responder(req));
      },
    });

    const c1 = createTwitterClient({
      catalog: makeCatalog([op("setupProfileFlowSlotViewerProfileQuery", "query")]),
      transport: mkTransport(() => ({
        data: {
          user_result_by_rest_id: {
            result: { rest_id: "783214", core: { screen_name: "x", name: "X" } },
          },
        },
      })),
    });
    expect((await c1.users.getById("783214"))?.username).toBe("x");

    const c2 = createTwitterClient({
      catalog: makeCatalog([op("UsersByRestIds", "query")]),
      transport: mkTransport(() => ({
        data: { users: [{ result: { rest_id: "783214", core: { screen_name: "x", name: "X" } } }] },
      })),
    });
    expect((await c2.users.getById("783214"))?.name).toBe("X");

    const c3 = createTwitterClient({
      catalog: makeCatalog([op("intentFollowUserByRestIdQuery", "query")]),
      transport: mkTransport((req) =>
        req.url.includes("intentFollowUserByRestIdQuery")
          ? { data: { user_result_by_rest_id: { result: { core: { screen_name: "x" } } } } }
          : {
              data: {
                user_result_by_screen_name: {
                  result: { rest_id: "783214", core: { screen_name: "x", name: "X Corp" } },
                },
              },
            },
      ),
    });
    const full = await c3.users.getById("783214");
    expect(full?.id).toBe("783214");
    expect(full?.name).toBe("X Corp");
  });

  test("search.users parses People timeline users", async () => {
    const client = createTwitterClient({
      catalog: makeCatalog(),
      transport: {
        isAuthenticated: true,
        async request(req): Promise<TransportResponse> {
          expect(req.url).toContain("People");
          expect(req.url).toContain("withMediaGridTweet%22%3Afalse");
          return okResp(req.url, {
            data: {
              search_by_raw_query: {
                search_timeline: {
                  timeline: {
                    instructions: [
                      {
                        type: "TimelineAddEntries",
                        entries: [
                          {
                            entryId: "user-1",
                            content: {
                              itemContent: {
                                itemType: "TimelineUser",
                                user_results: {
                                  result: {
                                    rest_id: "42",
                                    core: { screen_name: "tigerman", name: "Tiger Man" },
                                  },
                                },
                              },
                            },
                          },
                        ],
                      },
                    ],
                  },
                },
              },
            },
          });
        },
      },
    });

    const page = await client.search.users("tigerman", { count: 5 });
    expect(page.items.length).toBe(1);
    expect(page.items[0]?.username).toBe("tigerman");
  });

  test("media.upload supports upload2.json, amplify_video 5 MiB chunks, 503 retries, AbortSignal, and status timeout", async () => {
    const calls: TransportRequest[] = [];
    let failAppendOnce = true;
    const client = createTwitterClient({
      catalog: makeCatalog(),
      transport: {
        isAuthenticated: true,
        async request(req): Promise<TransportResponse> {
          calls.push(req);
          if (req.url.includes("command=APPEND") && failAppendOnce) {
            failAppendOnce = false;
            return {
              ok: false,
              status: 503,
              url: req.url,
              headers: {},
              text: "unavailable",
              json: null,
            };
          }
          if (req.formFields?.command === "INIT") {
            return okResp(req.url, { media_id_string: "vid1" });
          }
          if (req.formFields?.command === "FINALIZE") {
            return okResp(req.url, {
              media_id_string: "vid1",
              processing_info: { state: "succeeded" },
            });
          }
          return okResp(req.url, { ok: true });
        },
      },
    });

    const videoBytes = new Uint8Array(6 * 1024 * 1024);
    const res = await client.media.upload(videoBytes, {
      mimeType: "video/mp4",
      useV2: true,
    });
    expect(res.mediaId).toBe("vid1");
    expect(calls[0]?.url).toContain("/i/media/upload2.json");
    expect(calls[0]?.formFields?.media_category).toBe("amplify_video");
    const appendCalls = calls.filter((c) => c.url.includes("command=APPEND"));
    expect(appendCalls.length).toBe(3); // 1 failed (503) + 2 segments (5 MiB + 1 MiB)

    const ctrl = new AbortController();
    ctrl.abort(new Error("cancelled"));
    await expect(
      client.media.upload(new Uint8Array([1]), { mimeType: "image/png", signal: ctrl.signal }),
    ).rejects.toThrow("cancelled");

    const timeoutClient = createTwitterClient({
      catalog: makeCatalog(),
      transport: {
        isAuthenticated: true,
        async request(req): Promise<TransportResponse> {
          if (req.formFields?.command === "INIT")
            return okResp(req.url, { media_id_string: "stuck" });
          return okResp(req.url, {
            processing_info: { state: "in_progress", check_after_secs: 0.05 },
          });
        },
      },
    });
    await expect(
      timeoutClient.media.upload(new Uint8Array([1, 2]), {
        mimeType: "video/mp4",
        maxPollAttempts: 1,
      }),
    ).rejects.toThrow("timed out");
  });

  test("supports content disclosures, brand partner reviews, user ID cache, elevation, multi-account, and delegation headers", async () => {
    const calls: TransportRequest[] = [];
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req): Promise<TransportResponse> {
        calls.push(req);
        if (req.url.includes("UserByScreenName")) {
          return okResp(req.url, {
            data: {
              user_result_by_screen_name: {
                result: { rest_id: "777", core: { screen_name: "tigerman", name: "Tiger Man" } },
              },
            },
          });
        }
        if (req.url.includes("account/multi/list.json")) {
          return okResp(req.url, {
            users: [
              {
                user_id: "101",
                screen_name: "acct_one",
                name: "One",
                avatar_image_url: null,
                is_protected: false,
              },
            ],
          });
        }
        return okResp(req.url, {
          data: {
            create_tweet: {
              tweet_results: { result: { rest_id: "d1", legacy: { full_text: "ok" } } },
            },
          },
        });
      },
    };

    const client = createTwitterClient({
      catalog: makeCatalog([
        op("contentDisclosureModalUpdateMutation", "mutation"),
        op("contentDisclosureModalRemoveMutation", "mutation"),
        op("brandPartnerReviewApproveMutation", "mutation"),
        op("brandPartnerReviewApproveCreatorMutation", "mutation"),
        op("brandPartnerReviewDenyMutation", "mutation"),
        op("likesQuery", "query"),
        op("LoggedInOnlyOp", "query", [], {
          metadata: {
            forcePost: false,
            keepalive: false,
            asLoggedInAccount: true,
            getSendVariables: false,
            headers: {},
          },
        }),
      ]),
      actAsUserId: "delegate_42",
      transport,
    });

    await client.tweets.create("Promo", {
      paidPartnership: true,
      aiGenerated: true,
      aiDetectionSource: "GrokSignature",
    });
    const createCall = calls.find((c) => c.url.includes("CreateTweet"));
    const createBody = typeof createCall?.body === "string" ? JSON.parse(createCall.body) : {};
    expect(createBody.variables.content_disclosure_options).toEqual({
      advertising_disclosure: { is_paid_promotion: true },
      ai_generated_disclosure: {
        has_ai_generated_media: true,
        ai_generated_detection_source: "GrokSignature",
      },
    });
    expect(createCall?.headers?.["x-act-as-user-id"]).toBe("delegate_42");
    expect(createCall?.headers?.["x-contributor-version"]).toBe("1");

    await client.tweets.updateDisclosure("d1", { paidPartnership: true });
    await client.tweets.removeDisclosure("d1");
    await client.tweets.approveBrandPartner("d1");
    await client.tweets.approveBrandPartnerCreator("d1", "999");
    await client.tweets.denyBrandPartner("d1");
    expect(calls.some((c) => c.url.includes("contentDisclosureModalUpdateMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("contentDisclosureModalRemoveMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("brandPartnerReviewApproveMutation"))).toBe(true);
    expect(calls.some((c) => c.url.includes("brandPartnerReviewApproveCreatorMutation"))).toBe(
      true,
    );
    expect(calls.some((c) => c.url.includes("brandPartnerReviewDenyMutation"))).toBe(true);

    // asLoggedInAccount strips delegation headers even when actAsUserId is set.
    await client.graphql("LoggedInOnlyOp");
    const loggedInCall = calls.find((c) => c.url.includes("LoggedInOnlyOp"));
    expect(loggedInCall?.headers?.["x-act-as-user-id"]).toBeUndefined();

    // multiUserId suppresses delegation headers.
    client.setMultiUserId("multi_88");
    await client.graphql("TweetDetail");
    const multiCall = calls.find((c) => c.url.includes("TweetDetail"));
    expect(multiCall?.headers?.["x-web-auth-multi-user-id"]).toBe("multi_88");
    expect(multiCall?.headers?.["x-act-as-user-id"]).toBeUndefined();

    // Bidirectional userId <-> screenName cache.
    expect(await client.users.resolveUserId("@tigerman")).toBe("777");
    expect(await client.users.resolveUsername("777")).toBe("tigerman");
    const userByNameCount = calls.filter((c) => c.url.includes("UserByScreenName")).length;
    await client.users.likes("@tigerman");
    expect(calls.filter((c) => c.url.includes("UserByScreenName")).length).toBe(userByNameCount);
    expect(calls.find((c) => c.url.includes("likesQuery"))?.url).toContain("777");

    // Elevation & multi-account endpoints.
    await client.account.elevate("ilovetigers");
    const accts = await client.account.listMultiAccounts();
    expect(accts[0]?.username).toBe("acct_one");
    await client.account.switchMultiAccount("101");
    await client.account.logoutAllMultiAccounts();
    expect(calls.some((c) => c.url.includes("verify_password.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("multi/switch.json"))).toBe(true);
    expect(calls.some((c) => c.url.includes("multi/logout_all.json"))).toBe(true);
  });
});
