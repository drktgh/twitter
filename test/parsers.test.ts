import { describe, expect, test } from "bun:test";
import {
  parseList,
  parseNotifications,
  parseTimeline,
  parseTrends,
  parseTweet,
  parseUser,
  parseUserTimeline,
} from "../src/models/parsers.ts";

describe("models/parsers", () => {
  test("parseUser handles modern x-web Relay shape", () => {
    const user = parseUser({
      __typename: "User",
      rest_id: "42",
      core: { screen_name: "drktgh", name: "Drk", created_at: "2020-01-01" },
      avatar: { image_url: "https://pbs.twimg.com/profile_images/1/pic_normal.jpg" },
      verification: { verified: true, verified_type: "Business" },
      is_blue_verified: true,
      relationship_counts: { followers: 1200, following: 50 },
      tweet_counts: { tweets: 300, media_tweets: 40 },
      profile_bio: { description: "builder" },
      location: { location: "Jakarta" },
      privacy: { protected: false },
      relationship_perspectives: { following: true },
    });

    expect(user).not.toBeNull();
    expect(user?.id).toBe("42");
    expect(user?.username).toBe("drktgh");
    expect(user?.avatarOriginalUrl).toBe("https://pbs.twimg.com/profile_images/1/pic.jpg");
    expect(user?.stats.followers).toBe(1200);
    expect(user?.stats.following).toBe(50);
    expect(user?.stats.tweets).toBe(300);
    expect(user?.verifiedType).toBe("Business");
    expect(user?.relationship.following).toBe(true);
  });

  test("parseTweet handles note tweets, quotes, entities, and media", () => {
    const tweet = parseTweet({
      __typename: "Tweet",
      rest_id: "1001",
      core: {
        user_results: {
          result: { rest_id: "42", legacy: { screen_name: "alice", name: "Alice" } },
        },
      },
      note_tweet: { note_tweet_results: { result: { text: "Full long-form note tweet" } } },
      views: { count: "9876" },
      legacy: {
        full_text: "Truncated...",
        lang: "en",
        favorite_count: 10,
        retweet_count: 2,
        reply_count: 3,
        quote_count: 1,
        bookmark_count: 5,
        favorited: true,
        entities: {
          hashtags: [{ text: "bun" }],
          urls: [{ url: "https://t.co/x", expanded_url: "https://x.com", display_url: "x.com" }],
          user_mentions: [{ id_str: "99", screen_name: "bob", name: "Bob" }],
        },
        extended_entities: {
          media: [
            {
              id_str: "m1",
              type: "photo",
              media_url_https: "https://pbs.twimg.com/media/m1.jpg",
              ext_alt_text: "diagram",
              original_info: { width: 1200, height: 675 },
            },
          ],
        },
      },
      quoted_status_result: {
        result: { rest_id: "999", legacy: { full_text: "Quoted text" } },
      },
    });

    expect(tweet?.id).toBe("1001");
    expect(tweet?.text).toBe("Full long-form note tweet");
    expect(tweet?.isNoteTweet).toBe(true);
    expect(tweet?.author?.username).toBe("alice");
    expect(tweet?.stats.views).toBe(9876);
    expect(tweet?.viewer.liked).toBe(true);
    expect(tweet?.hashtags).toEqual(["bun"]);
    expect(tweet?.mentions[0]?.username).toBe("bob");
    expect(tweet?.media[0]?.altText).toBe("diagram");
    expect(tweet?.quotedTweet?.id).toBe("999");
  });

  test("parseTimeline and parseUserTimeline extract entries and cursors", () => {
    const rawTweets = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: "TimelineAddEntries",
                entries: [
                  {
                    entryId: "tweet-1",
                    content: {
                      itemContent: {
                        tweet_results: { result: { rest_id: "1", legacy: { full_text: "hello" } } },
                      },
                    },
                  },
                  {
                    entryId: "cursor-top-1",
                    content: { cursorType: "Top", value: "TOP_CURSOR" },
                  },
                  {
                    entryId: "cursor-bottom-1",
                    content: { cursorType: "Bottom", value: "BOT_CURSOR" },
                  },
                ],
              },
            ],
          },
        },
      },
    };
    const page = parseTimeline(rawTweets);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe("1");
    expect(page.cursorTop).toBe("TOP_CURSOR");
    expect(page.cursorBottom).toBe("BOT_CURSOR");

    const usersPage = parseUserTimeline({
      data: {
        user_result_by_screen_name: {
          result: {
            timeline: {
              instructions: [
                {
                  entries: [
                    {
                      entryId: "user-7",
                      content: {
                        itemContent: {
                          user_results: {
                            result: { rest_id: "7", core: { screen_name: "seven", name: "Seven" } },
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
    expect(usersPage.items[0]?.username).toBe("seven");
  });

  test("parseList, parseNotifications, and parseTrends handle standard payloads", () => {
    const list = parseList({
      data: {
        list_by_rest_id_v2: {
          id_str: "list1",
          name: "Builders",
          description: "JS/Rust",
          mode: "Private",
          member_count: 12,
          subscriber_count: 4,
          following: true,
        },
      },
    });
    expect(list?.id).toBe("list1");
    expect(list?.isPrivate).toBe(true);
    expect(list?.memberCount).toBe(12);

    const notifs = parseNotifications({
      data: {
        viewer_v2: {
          notifications_timeline: {
            timeline: {
              instructions: [
                {
                  entries: [
                    {
                      entryId: "n1",
                      content: {
                        itemContent: {
                          notification: {
                            id: "n1",
                            timestampMs: "1700000000000",
                            message: { text: "Alice liked your post" },
                            icon: { id: "heart_icon" },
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
    expect(notifs.items[0]?.message).toBe("Alice liked your post");

    const trends = parseTrends({
      data: {
        trending_explore_mixer_timeline: {
          timeline: {
            instructions: [
              {
                entries: [
                  {
                    entryId: "t1",
                    content: {
                      itemContent: {
                        trend: {
                          name: "#TypeScript",
                          trend_metadata: { domain_context: "Technology" },
                          trend_url: { url: "twitter://search?query=%23TypeScript" },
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
    });
    expect(trends.items[0]?.name).toBe("#TypeScript");
    expect(trends.items[0]?.context).toBe("Technology");
  });
});
