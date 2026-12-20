import { describe, expect, test } from "bun:test";
import { createTwitterClient } from "../src/client.ts";
import type { DiscoveredGraphQLOperation, XApiCatalog } from "../src/discovery/catalog.ts";
import type { TransportRequest, TransportResponse, TwitterTransport } from "../src/types.ts";

function op(
  name: string,
  kind: "query" | "mutation",
  providedVariables: readonly string[] = [],
): DiscoveredGraphQLOperation {
  const method = kind === "mutation" ? "POST" : "GET";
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
    },
    request: { method, url: `https://api.x.com/graphql/id_${name}/${name}`, headers: [] },
    providedVariables,
  };
}

function makeCatalog(): XApiCatalog {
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
        op("viewerQuery", "query", ["__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider"]),
        op("UserByScreenName", "query"),
        op("UserTweets", "query"),
        op("followersQuery", "query"),
        op("followingQuery", "query"),
        op("HomeTimeline", "query", ["__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider"]),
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
      ],
    },
    rest: [],
  };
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
          json = { data: { create_tweet: { tweet_results: { result: { rest_id: "t1", legacy: { full_text: "hi" } } } } } };
        } else if (req.url.includes("deleteTweetMutation")) {
          json = { data: { delete_tweet: { tweet_results: {} } } };
        } else if (req.url.includes("viewerQuery") || req.url.includes("UserByScreenName")) {
          json = { data: { viewer: { user_results: { result: { rest_id: "u1", core: { screen_name: "me", name: "Me" } } } }, user_result_by_screen_name: { result: { rest_id: "u2", core: { screen_name: "x", name: "X" } } } } };
        } else if (req.url.includes("ListByIdQuery")) {
          json = { data: { list_by_rest_id_v2: { id_str: "l1", name: "Dev" } } };
        } else if (req.url.includes("ListCreate")) {
          json = { data: { list_create_v2: { list: { id_str: "l2", name: "New" } } } };
        } else if (req.url.includes("account/settings.json")) {
          json = { screen_name: "me", language: "en", protected: false, discoverable_by_email: true };
        } else if (req.url.includes("media/upload.json")) {
          json = { media_id_string: "m99", size: 4 };
        } else if (req.url.includes("friendships/create.json")) {
          json = { id_str: "u2", screen_name: "x", name: "X" };
        }
        return { ok: true, status: 200, url: req.url, headers: {}, text: JSON.stringify(json), json };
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
});
