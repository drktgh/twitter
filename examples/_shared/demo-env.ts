import {
  createTwitterClient,
  type DiscoveredGraphQLOperation,
  type TransportRequest,
  type TransportResponse,
  type TwitterClient,
  type TwitterTransport,
  type XApiCatalog,
} from "../../src/index.ts";

/**
 * Clearly fake credentials used so every example runs offline out of the box.
 * Replace these with environment variables and omit `transport`/`catalog` to hit live X.
 */
export const BOGUS_CREDENTIALS = {
  authToken: "bogus_auth_token_0000000000000000000000000000",
  ct0: "bogus_ct0_csrf_token_000000000000000000000000",
  username: "demo_user_not_real",
  password: "demo_password_not_real",
  email: "demo_user@example.invalid",
} as const;

export function printSection(title: string, value: unknown): void {
  process.stdout.write(`\n=== ${title} ===\n`);
  process.stdout.write(`${typeof value === "string" ? value : JSON.stringify(value, null, 2)}\n`);
}

function makeOp(
  name: string,
  kind: "query" | "mutation",
  providedVariables: readonly string[] = [],
): DiscoveredGraphQLOperation {
  const id = `demo_${name}`;
  const method = kind === "mutation" ? "POST" : "GET";
  const url = `https://api.x.com/graphql/${id}/${name}`;
  return {
    name,
    id,
    kind,
    url,
    chunk: "assets/demo-chunk.js",
    metadata: {
      forcePost: false,
      keepalive: false,
      asLoggedInAccount: false,
      getSendVariables: false,
      headers: {},
    },
    request: { method, url, headers: [] },
    providedVariables,
  };
}

const VIEWER_PV = [
  "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider",
] as const;
const TIMELINE_PV = [
  ...VIEWER_PV,
  "__relay_internal__pv__replydownvoteenabledrelayprovider",
] as const;

/** Synthetic catalog matching live `x-web` Relay operation names. */
export function createDemoCatalog(): XApiCatalog {
  return {
    generatedAt: "2026-12-20T00:00:00.000Z",
    origin: "https://x.com",
    build: "demo-offline-build",
    entry: "https://abs.twimg.com/x-web/x-web/assets/entry-client-demo.js",
    graphql: {
      endpoint: "https://api.x.com/graphql",
      operations: [
        // Tweets
        makeOp("TweetResultByRestId", "query", VIEWER_PV),
        makeOp("TweetDetail", "query", TIMELINE_PV),
        makeOp("CreateTweet", "mutation"),
        makeOp("createTweetNoteTweetMutation", "mutation"),
        makeOp("deleteTweetMutation", "mutation"),
        makeOp("FavoriteTweet", "mutation"),
        makeOp("likeButtonControlUnfavoriteMutation", "mutation"),
        makeOp("CreateRetweet", "mutation"),
        makeOp("retweetButtonUnretweetMutation", "mutation"),
        makeOp("tweetFavoritersQuery", "query", TIMELINE_PV),
        makeOp("tweetRetweetersQuery", "query", TIMELINE_PV),
        // Users
        makeOp("viewerQuery", "query", VIEWER_PV),
        makeOp("UserByScreenName", "query", VIEWER_PV),
        makeOp("intentFollowUserByRestIdQuery", "query", VIEWER_PV),
        makeOp("UserTweets", "query", TIMELINE_PV),
        makeOp("UserRepliesTimeline", "query", TIMELINE_PV),
        makeOp("UserHighlightsTweets", "query", TIMELINE_PV),
        makeOp("UserPhotoTimeline", "query", TIMELINE_PV),
        makeOp("UserVideoTimeline", "query", TIMELINE_PV),
        makeOp("likesQuery", "query", TIMELINE_PV),
        makeOp("followersQuery", "query", TIMELINE_PV),
        makeOp("followingQuery", "query", TIMELINE_PV),
        // Timelines, Search, Trends
        makeOp("HomeTimeline", "query", TIMELINE_PV),
        makeOp("HomeLatestTimelineQuery", "query", TIMELINE_PV),
        makeOp("SearchByRawQuery", "query", TIMELINE_PV),
        makeOp("explorePageQuery", "query", TIMELINE_PV),
        makeOp("exploreTrendsQuery", "query", TIMELINE_PV),
        makeOp("exploreForYouQuery", "query", TIMELINE_PV),
        makeOp("ExploreNewsFeed", "query"),
        // Bookmarks & Lists
        makeOp("BookmarkTimeline", "query", TIMELINE_PV),
        makeOp("bookmarkSearchQuery", "query", TIMELINE_PV),
        makeOp("BookmarkAdd", "mutation"),
        makeOp("BookmarkDelete", "mutation"),
        makeOp("bookmarksCreateFolderModalMutation", "mutation"),
        makeOp("bookmarksFolderModalsDeleteMutation", "mutation"),
        makeOp("ListByIdQuery", "query", VIEWER_PV),
        makeOp("ListCreate", "mutation"),
        makeOp("listEditSlotUpdateMutation", "mutation"),
        makeOp("listEditSlotDeleteMutation", "mutation"),
        makeOp("listMembersQuery", "query", TIMELINE_PV),
        makeOp("setListMembershipRemoveMutation", "mutation"),
        makeOp("followListButtonSubscribeMutation", "mutation"),
        makeOp("followListButtonUnsubscribeMutation", "mutation"),
        // Notifications
        makeOp("NotificationsTimeline", "query", TIMELINE_PV),
        makeOp("fetchNotificationBadgeCountsQuery", "query"),
        makeOp("useReportNotificationsSeenMutation", "mutation"),
      ],
    },
    rest: [
      {
        path: "/1.1/friendships/create.json",
        url: "https://api.x.com/1.1/friendships/create.json",
        templated: false,
        chunk: "assets/demo-rest.js",
        request: { method: "POST", url: "https://api.x.com/1.1/friendships/create.json", headers: [] },
      },
      {
        path: "/1.1/account/settings.json",
        url: "https://api.x.com/1.1/account/settings.json",
        templated: false,
        chunk: "assets/demo-rest.js",
        request: { method: "GET", url: "https://api.x.com/1.1/account/settings.json", headers: [] },
      },
      {
        path: "/1.1/search/typeahead.json",
        url: "https://api.x.com/1.1/search/typeahead.json",
        templated: false,
        chunk: "assets/demo-rest.js",
        request: { method: "GET", url: "https://api.x.com/1.1/search/typeahead.json", headers: [] },
      },
    ],
  };
}

export function createDemoFeatureFlags(): Record<string, unknown> {
  return {
    reply_downvote_enabled: { value: true, source: "remote" },
    responsive_web_edit_tweet_api_enabled: { value: true, source: "default" },
  };
}

function demoUser(id: string, username: string, name: string, followers = 420): Record<string, unknown> {
  return {
    __typename: "User",
    rest_id: id,
    core: { screen_name: username, name, created_at: "2022-05-01T00:00:00.000Z" },
    avatar: { image_url: `https://pbs.twimg.com/profile_images/${id}/avatar_normal.jpg` },
    verification: { verified: true, verified_type: "Blue" },
    is_blue_verified: true,
    profile_bio: { description: `Demo account for @${username} (offline fixture)` },
    location: { location: "Localhost" },
    privacy: { protected: false },
    relationship_counts: { followers, following: 42 },
    tweet_counts: { tweets: 128, media_tweets: 14 },
    relationship_perspectives: { following: true },
  };
}

function demoTweet(
  id: string,
  text: string,
  author: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    __typename: "Tweet",
    rest_id: id,
    core: { user_results: { result: author } },
    views: { count: "1337" },
    legacy: {
      full_text: text,
      created_at: "Sun Dec 20 08:00:00 +0000 2026",
      lang: "en",
      favorite_count: 25,
      retweet_count: 7,
      reply_count: 3,
      quote_count: 1,
      bookmark_count: 9,
      favorited: false,
      retweeted: false,
      bookmarked: false,
      entities: { hashtags: [{ text: "virtual" }], urls: [], user_mentions: [] },
      ...extra,
    },
  };
}

function wrapTweetTimeline(tweets: readonly Record<string, unknown>[], bottomCursor = "CURSOR_PAGE_2"): Record<string, unknown> {
  return {
    instructions: [
      {
        type: "TimelineAddEntries",
        entries: [
          ...tweets.map((tweet, idx) => ({
            entryId: `tweet-${String(tweet.rest_id ?? idx)}`,
            content: { itemContent: { tweet_results: { result: tweet } } },
          })),
          { entryId: "cursor-top-1", content: { cursorType: "Top", value: "CURSOR_TOP" } },
          { entryId: "cursor-bottom-1", content: { cursorType: "Bottom", value: bottomCursor } },
        ],
      },
    ],
  };
}

function wrapUserTimeline(users: readonly Record<string, unknown>[]): Record<string, unknown> {
  return {
    instructions: [
      {
        type: "TimelineAddEntries",
        entries: [
          ...users.map((user, idx) => ({
            entryId: `user-${String(user.rest_id ?? idx)}`,
            content: { itemContent: { user_results: { result: user } } },
          })),
          { entryId: "cursor-bottom-1", content: { cursorType: "Bottom", value: "CURSOR_USERS_2" } },
        ],
      },
    ],
  };
}

function buildMockResponse(
  req: TransportRequest,
  seq: number,
): { readonly status: number; readonly json: unknown } {
  const viewer = demoUser("1001", "demo_viewer", "Demo Viewer", 150);
  const alice = demoUser("2002", "drktgh_demo", "Drk Demo", 9800);
  const bob = demoUser("3003", "bob_demo", "Bob Demo", 540);
  const url = req.url;

  if (url.includes("/viewerQuery")) {
    return { status: 200, json: { data: { viewer: { user_results: { result: viewer } } } } };
  }
  if (url.includes("/UserByScreenName")) {
    return { status: 200, json: { data: { user_result_by_screen_name: { result: alice } } } };
  }
  if (url.includes("/intentFollowUserByRestIdQuery")) {
    return { status: 200, json: { data: { user_result_by_rest_id: { result: bob } } } };
  }
  if (url.includes("/CreateTweet") || url.includes("/createTweetNoteTweetMutation")) {
    const parsed = typeof req.body === "string" ? (JSON.parse(req.body) as { variables?: { tweet_text?: string } }) : {};
    const text = parsed.variables?.tweet_text ?? "Demo post";
    const id = `9000${seq}`;
    const tweet = demoTweet(id, text, viewer);
    return {
      status: 200,
      json: {
        data: {
          create_tweet: { tweet_results: { result: tweet } },
          notetweet_create: { tweet_results: { result: { ...tweet, note_tweet: { note_tweet_results: { result: { text } } } } } },
        },
      },
    };
  }
  if (url.includes("/deleteTweetMutation")) {
    return { status: 200, json: { data: { delete_tweet: { tweet_results: {} } } } };
  }
  if (url.includes("/FavoriteTweet")) {
    return { status: 200, json: { data: { favorite_tweet: "Done" } } };
  }
  if (url.includes("/likeButtonControlUnfavoriteMutation")) {
    return { status: 200, json: { data: { unfavorite_tweet: "Done" } } };
  }
  if (url.includes("/CreateRetweet")) {
    return { status: 200, json: { data: { create_retweet: { retweet_results: { result: { rest_id: "rt_1" } } } } } };
  }
  if (url.includes("/retweetButtonUnretweetMutation")) {
    return { status: 200, json: { data: { unretweet: { source_tweet_results: {} } } } };
  }
  if (url.includes("/TweetResultByRestId")) {
    return { status: 200, json: { data: { tweet_result_by_rest_id: { result: demoTweet("555", "Single focal tweet", alice) } } } };
  }
  if (url.includes("/TweetDetail")) {
    return {
      status: 200,
      json: {
        data: {
          threaded_conversation_with_injections_v2: wrapTweetTimeline([
            demoTweet("555", "Root thread tweet", alice),
            demoTweet("556", "First reply to 555", bob, { in_reply_to_status_id_str: "555" }),
          ]),
        },
      },
    };
  }
  if (url.includes("/tweetFavoritersQuery") || url.includes("/tweetRetweetersQuery")) {
    return { status: 200, json: { data: { favoriters_timeline: { timeline: wrapUserTimeline([alice, bob]) } } } };
  }
  if (url.includes("/HomeTimeline") || url.includes("/HomeLatestTimelineQuery")) {
    const isPage2 = url.includes("CURSOR_PAGE_2");
    const tweets = isPage2
      ? [demoTweet("703", "Page 2 tweet from @bob_demo", bob)]
      : [
          demoTweet("701", "Hello from @drktgh/twitter running on @drktgh/virtual!", alice),
          demoTweet("702", "Zero hardcoded query IDs, 100% dynamic.", bob),
        ];
    return { status: 200, json: { data: { home: { home_timeline_urt: wrapTweetTimeline(tweets, isPage2 ? "CURSOR_END" : "CURSOR_PAGE_2") } } } };
  }
  if (
    url.includes("/UserTweets") ||
    url.includes("/UserRepliesTimeline") ||
    url.includes("/UserHighlightsTweets") ||
    url.includes("/UserPhotoTimeline") ||
    url.includes("/UserVideoTimeline") ||
    url.includes("/likesQuery")
  ) {
    return { status: 200, json: { data: { user_result_by_screen_name: { result: { timeline: wrapTweetTimeline([demoTweet("801", "User timeline entry", alice)]) } } } } };
  }
  if (url.includes("/followersQuery") || url.includes("/followingQuery") || url.includes("/listMembersQuery")) {
    return { status: 200, json: { data: { user_result_by_screen_name: { result: { timeline: wrapUserTimeline([alice, bob]) } } } } };
  }
  if (url.includes("/SearchByRawQuery") || url.includes("/bookmarkSearchQuery")) {
    return { status: 200, json: { data: { search_by_raw_query: { search_timeline: { timeline: wrapTweetTimeline([demoTweet("810", "Search hit for typescript + virtual", alice)]) } } } } };
  }
  if (url.includes("/BookmarkTimeline")) {
    return { status: 200, json: { data: { bookmark_timeline_v2: { timeline: wrapTweetTimeline([demoTweet("820", "Saved bookmark tweet", bob)]) } } } };
  }
  if (url.includes("/BookmarkAdd") || url.includes("/BookmarkDelete")) {
    return { status: 200, json: { data: { tweet_bookmark_put: "Done", tweet_bookmark_delete: "Done" } } };
  }
  if (url.includes("/bookmarksCreateFolderModalMutation")) {
    return { status: 200, json: { data: { bookmark_collection_create: { id: "folder_1", name: "Reading List" } } } };
  }
  if (url.includes("/bookmarksFolderModalsDeleteMutation")) {
    return { status: 200, json: { data: { bookmark_collection_delete: { ok: true } } } };
  }
  if (url.includes("/ListCreate")) {
    return { status: 200, json: { data: { list_create_v2: { list: { id_str: "list_42", name: "Rust & TS Builders", description: "Demo list", mode: "Private", member_count: 2, subscriber_count: 1, following: true, user_results: { result: viewer } } } } } };
  }
  if (url.includes("/ListByIdQuery")) {
    return { status: 200, json: { data: { list_by_rest_id_v2: { id_str: "list_42", name: "Rust & TS Builders", description: "Demo list", mode: "Public", member_count: 2, subscriber_count: 5, following: true, user_results: { result: viewer } } } } };
  }
  if (url.includes("/listEditSlotUpdateMutation")) {
    return { status: 200, json: { data: { list_update_v2: { list: { id_str: "list_42", name: "Updated Builders", description: "Updated desc", mode: "Public", member_count: 2, subscriber_count: 5, following: true } } } } };
  }
  if (
    url.includes("/listEditSlotDeleteMutation") ||
    url.includes("/setListMembershipRemoveMutation") ||
    url.includes("/followListButtonSubscribeMutation") ||
    url.includes("/followListButtonUnsubscribeMutation")
  ) {
    return { status: 200, json: { data: { ok: true } } };
  }
  if (url.includes("/NotificationsTimeline")) {
    return {
      status: 200,
      json: {
        data: {
          viewer_v2: {
            notifications_timeline: {
              timeline: {
                instructions: [
                  {
                    entries: [
                      {
                        entryId: "notif-1",
                        content: {
                          itemContent: {
                            notification: {
                              id: "notif-1",
                              timestampMs: "1797753600000",
                              message: { text: "drktgh_demo liked your post" },
                              icon: { id: "heart_icon" },
                              template: {
                                aggregateUserActionsV1: {
                                  fromUsers: [{ user: { id: "2002" } }],
                                  targetObjects: [{ tweet: { id: "701" } }],
                                },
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
      },
    };
  }
  if (url.includes("/fetchNotificationBadgeCountsQuery")) {
    return { status: 200, json: { data: { viewer_v2: { notification_badge_count: { unread_count: 3 } } } } };
  }
  if (url.includes("/useReportNotificationsSeenMutation")) {
    return { status: 200, json: { data: { user_set_notification_last_seen_cursor: "ok" } } };
  }
  if (url.includes("/exploreTrendsQuery") || url.includes("/exploreForYouQuery")) {
    return {
      status: 200,
      json: {
        data: {
          trending_explore_mixer_timeline: {
            timeline: {
              instructions: [
                {
                  entries: [
                    { entryId: "trend-1", content: { itemContent: { trend: { name: "#TypeScript", trend_metadata: { domain_context: "Technology" }, trend_url: { url: "twitter://search?query=%23TypeScript" }, rank: 1 } } } },
                    { entryId: "trend-2", content: { itemContent: { trend: { name: "Rust V8", trend_metadata: { domain_context: "Programming" }, trend_url: { url: "twitter://search?query=Rust+V8" }, rank: 2 } } } },
                  ],
                },
              ],
            },
          },
        },
      },
    };
  }
  if (url.includes("/explorePageQuery")) {
    return { status: 200, json: { data: { explore_page: { body: { initialTimeline: { id: "explore" } } } } } };
  }
  if (url.includes("/ExploreNewsFeed")) {
    return { status: 200, json: { data: { story_topic: { id: "news_1", items: ["Demo headline"] } } } };
  }
  if (url.includes("/1.1/friendships/") || url.includes("/1.1/blocks/") || url.includes("/1.1/mutes/")) {
    return { status: 200, json: bob };
  }
  if (url.includes("/1.1/search/typeahead.json")) {
    return { status: 200, json: { users: [{ screen_name: "drktgh_demo", name: "Drk Demo" }], topics: [] } };
  }
  if (url.includes("/1.1/account/settings.json")) {
    return { status: 200, json: { screen_name: "demo_viewer", language: "en", protected: false, discoverable_by_email: true } };
  }
  if (url.includes("/1.1/account/update_profile.json")) {
    return { status: 200, json: { ...viewer, description: "Updated bio (demo)" } };
  }
  if (url.includes("/i/media/upload.json")) {
    if (req.url.includes("command=APPEND")) return { status: 204, json: null };
    return { status: 200, json: { media_id_string: "media_demo_777", size: 4096, expires_after_secs: 86400 } };
  }
  if (url.includes("/1.1/media/metadata/create.json")) {
    return { status: 200, json: { ok: true } };
  }
  return { status: 200, json: { data: { ok: true } } };
}

/** Create an offline demo {@link TwitterClient} plus a log of every dispatched request. */
export function createDemoClient(options?: {
  readonly isAuthenticated?: boolean;
  readonly overrideHandler?: (req: TransportRequest) => { readonly status: number; readonly json: unknown } | null;
}): {
  readonly client: TwitterClient;
  readonly requests: readonly TransportRequest[];
} {
  const requests: TransportRequest[] = [];
  let seq = 0;

  const transport: TwitterTransport = {
    isAuthenticated: options?.isAuthenticated ?? true,
    async request(req): Promise<TransportResponse> {
      seq += 1;
      requests.push(req);
      const custom = options?.overrideHandler?.(req);
      const res = custom ?? buildMockResponse(req, seq);
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        url: req.url,
        headers: { "content-type": "application/json" },
        text: res.json === null ? "" : JSON.stringify(res.json),
        json: res.json,
      };
    },
  };

  const client = createTwitterClient({
    catalog: createDemoCatalog(),
    featureFlags: createDemoFeatureFlags(),
    transport,
  });

  return { client, requests };
}
