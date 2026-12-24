import { describe, expect, test } from "bun:test";
import {
  findInstructions,
  parseAbbreviatedCount,
  parseCard,
  parseList,
  parseNotifications,
  parseTimeline,
  parseTrends,
  parseTweet,
  parseUser,
  parseUserTimeline,
} from "../src/models/parsers/index.ts";

describe("models/parsers", () => {
  test("parseUser handles modern x-web Relay shape", () => {
    const user = parseUser({
      __typename: "User",
      rest_id: "44196397",
      core: {
        screen_name: "elonmusk",
        name: "Elon Musk",
        created_at: "Tue Jun 02 20:12:29 +0000 2009",
      },
      avatar: { image_url: "https://pbs.twimg.com/profile_images/1/pic_normal.jpg" },
      verification: { is_blue_verified: true, verified_type: "Business" },
      relationship_counts: { followers: 1000, following: 500 },
      tweet_counts: { tweets: 25000, media_tweets: 300 },
      relationship_perspectives: { following: true, followed_by: false },
      profile_bio: { description: "Bio" },
      location: { location: "Mars" },
    });
    expect(user?.id).toBe("44196397");
    expect(user?.username).toBe("elonmusk");
    expect(user?.avatarOriginalUrl).toBe("https://pbs.twimg.com/profile_images/1/pic.jpg");
    expect(user?.isBlueVerified).toBe(true);
    expect(user?.stats.followers).toBe(1000);
    expect(user?.stats.tweets).toBe(25000);
    expect(user?.relationship.following).toBe(true);
  });

  test("parseTweet handles note tweets, note entity_set, quotes, entities, and media", () => {
    const tweet = parseTweet({
      __typename: "Tweet",
      rest_id: "123",
      core: {
        user_results: { result: { rest_id: "1", core: { screen_name: "alice", name: "Alice" } } },
      },
      views: { count: "4200" },
      note_tweet: {
        note_tweet_results: {
          result: {
            text: "Long note tweet body",
            entity_set: {
              hashtags: [{ text: "NoteTag" }],
              urls: [
                {
                  url: "https://t.co/n1",
                  expanded_url: "https://example.org/note",
                  display_url: "example.org/note",
                },
              ],
              user_mentions: [{ id_str: "99", screen_name: "bob", name: "Bob" }],
            },
          },
        },
      },
      legacy: {
        full_text: "Short",
        lang: "en",
        favorite_count: 10,
        retweet_count: 2,
        bookmark_count: 3,
        favorited: true,
        entities: {
          hashtags: [{ text: "rust" }],
          urls: [
            {
              url: "https://t.co/abc",
              expanded_url: "https://example.com",
              display_url: "example.com",
            },
          ],
        },
        extended_entities: {
          media: [
            {
              id_str: "999",
              type: "video",
              media_url_https: "https://pbs.twimg.com/thumb.jpg",
              ext_alt_text: "Demo video",
              original_info: { width: 1280, height: 720 },
              video_info: {
                variants: [
                  {
                    bitrate: 832000,
                    content_type: "video/mp4",
                    url: "https://video.twimg.com/v.mp4",
                  },
                ],
              },
            },
          ],
        },
      },
      quoted_status_result: {
        result: {
          rest_id: "456",
          legacy: { full_text: "Quoted tweet" },
        },
      },
    });
    expect(tweet?.id).toBe("123");
    expect(tweet?.isNoteTweet).toBe(true);
    expect(tweet?.text).toBe("Long note tweet body");
    expect(tweet?.stats.views).toBe(4200);
    expect(tweet?.viewer.liked).toBe(true);
    expect(tweet?.hashtags).toEqual(["rust", "NoteTag"]);
    expect(tweet?.urls.length).toBe(2);
    expect(tweet?.mentions[0]?.username).toBe("bob");
    expect(tweet?.quotedTweet?.id).toBe("456");
    expect(tweet?.media[0]?.variants[0]?.bitrate).toBe(832000);
  });

  test("parseTweet parses paid sponsorship, brand partner, AI detection sources, and Grok provenance", () => {
    const sponsored = parseTweet({
      rest_id: "700",
      legacy: { full_text: "Sponsored launch" },
      content_disclosure: {
        advertising_disclosure: {
          is_paid_promotion: true,
          brand_partner: {
            status: "Approved",
            allow_brand_boost: true,
            brand_user_results: {
              result: { rest_id: "88", core: { screen_name: "acme", name: "Acme Corp" } },
            },
          },
        },
        ai_generated_disclosure: {
          has_ai_generated_media: true,
          can_edit: true,
          ai_generated_detection_source: "GrokSignature",
        },
      },
      media_entities2: [
        {
          media_key: "3_900",
          type: "photo",
          media_url_https: "https://pbs.twimg.com/g.jpg",
          grok_post_id: "grok-xyz",
        },
      ],
    });
    expect(sponsored?.disclosure).toMatchObject({
      isPaidPromotion: true,
      isAiGenerated: true,
      aiDetectionSource: "GrokSignature",
      canEditAiDisclosure: true,
      isMadeByGrok: true,
      grokPostIds: ["grok-xyz"],
      brandPartner: {
        status: "Approved",
        allowBrandBoost: true,
      },
    });
    expect(sponsored?.disclosure?.brandPartner?.user?.username).toBe("acme");
    expect(sponsored?.media[0]?.grokPostId).toBe("grok-xyz");

    const grokMediaOnly = parseTweet({
      rest_id: "701",
      legacy: {
        full_text: "Image generated by Grok",
        extended_entities: {
          media: [
            { media_key: "3_1", type: "photo", media_url_https: "https://pbs.twimg.com/a.jpg" },
          ],
        },
      },
      media_entities2: [{ media_key: "3_1", grok_post_id: "gp-42" }],
    });
    expect(grokMediaOnly?.disclosure?.isMadeByGrok).toBe(true);
    expect(grokMediaOnly?.disclosure?.grokPostIds).toEqual(["gp-42"]);
    expect(grokMediaOnly?.media[0]?.grokPostId).toBe("gp-42");

    for (const source of ["UserDeclared", "C2paClient", "AgentApplied"] as const) {
      const t = parseTweet({
        rest_id: `src-${source}`,
        legacy: { full_text: "AI" },
        content_disclosure: {
          ai_generated_disclosure: {
            has_ai_generated_media: true,
            ai_generated_detection_source: source,
          },
        },
      });
      expect(t?.disclosure?.aiDetectionSource).toBe(source);
      expect(t?.disclosure?.isMadeByGrok).toBe(false);
    }
  });

  test("parseTweet handles TweetWithVisibilityResults, TweetPreviewDisplay, TweetTombstone, card, communityNote, editControl, and article", () => {
    const wrapped = parseTweet({
      __typename: "TweetWithVisibilityResults",
      tweetInterstitial: { text: { text: "Sensitive content" }, reason: "Nsfw" },
      tweet: {
        __typename: "TweetPreviewDisplay",
        tweet: {
          rest_id: "800",
          legacy: { full_text: "Preview body" },
          birdwatch_pivot: {
            title: "Readers added context",
            subtitle: { text: "Source link" },
            shorttitle: "Context",
            note: { rest_id: "note-1" },
          },
          edit_control: {
            edit_control_initial: {
              edit_tweet_ids: ["800", "801"],
              edits_remaining: 4,
              editable_until_msecs: "1800000000000",
              is_edit_eligible: true,
            },
          },
          article: {
            article_results: {
              result: {
                rest_id: "art-1",
                title: "Deep Dive",
                preview_text: "Intro",
                cover_media: {
                  media_info: { original_img_url: "https://pbs.twimg.com/cover.jpg" },
                },
              },
            },
          },
          card: {
            legacy: {
              name: "poll2choice_text_only",
              binding_values: [
                { key: "choice1_label", value: { string_value: "Yes" } },
                { key: "choice1_count", value: { string_value: "120" } },
                { key: "choice2_label", value: { string_value: "No" } },
                { key: "choice2_count", value: { string_value: "30" } },
                { key: "counts_are_final", value: { boolean_value: true } },
              ],
            },
          },
        },
      },
    });
    expect(wrapped?.id).toBe("800");
    expect(wrapped?.isPreview).toBe(true);
    expect(wrapped?.visibility?.text).toBe("Sensitive content");
    expect(wrapped?.communityNote?.noteId).toBe("note-1");
    expect(wrapped?.editControl?.editsRemaining).toBe(4);
    expect(wrapped?.article?.title).toBe("Deep Dive");
    expect(wrapped?.card?.poll?.totalVotes).toBe(150);

    expect(parseTweet({ __typename: "TweetTombstone", text: { text: "Deleted" } })).toBeNull();
    const tomb = parseTweet(
      { __typename: "TweetTombstone", text: { text: "This Post was deleted" } },
      { includeTombstones: true },
    );
    expect(tomb?.tombstone?.text).toBe("This Post was deleted");

    const unified = parseCard({
      name: "unified_card",
      binding_values: {
        unified_card: {
          string_value: JSON.stringify({
            component_objects: {
              d1: { data: { title: { content: "Card Title" }, subtitle: { content: "Sub" } } },
            },
            destination_objects: {
              u1: { data: { url_data: { url: "https://x.com", vanity: "x.com" } } },
            },
            media_entities: { m1: { media_url_https: "https://pbs.twimg.com/uc.jpg" } },
          }),
        },
      },
    });
    expect(unified?.title).toBe("Card Title");
    expect(unified?.url).toBe("https://x.com");
    expect(unified?.imageUrl).toBe("https://pbs.twimg.com/uc.jpg");
  });

  test("findInstructions performs cycle-safe DFS and parseTimeline handles snake_case, pins, ShowMore, and ad filtering", () => {
    const circular: Record<string, unknown> = { data: { custom: { wrapper: {} } } };
    const wrapper = (circular.data as Record<string, unknown>).custom as Record<string, unknown>;
    wrapper.self = circular;
    wrapper.instructions = [
      {
        type: "TimelinePinEntry",
        entry: {
          entry_id: "pinned-1",
          content: {
            content: {
              item_content: {
                tweet_results: { result: { rest_id: "p1", legacy: { full_text: "Pinned" } } },
              },
            },
          },
        },
      },
      {
        type: "TimelineAddEntries",
        entries: [
          {
            entry_id: "promoted-tweet-ad1",
            content: {
              item_content: {
                promoted_metadata: { impression_id: "imp" },
                tweet_results: { result: { rest_id: "ad1", legacy: { full_text: "Buy now" } } },
              },
            },
          },
          {
            entry_id: "tweet-2",
            content: {
              item_content: {
                tweet_results: { result: { rest_id: "2", legacy: { full_text: "Organic" } } },
              },
            },
          },
          {
            entry_id: "cursor-showmore-1",
            content: { cursor_type: "ShowMore", value: "SHOW_MORE_CUR" },
          },
          {
            entry_id: "cursor-bottom-1",
            content: { cursor_type: "Bottom", value: "BOT_CUR" },
          },
        ],
      },
    ];

    expect(findInstructions(circular).length).toBe(2);
    const noAds = parseTimeline(circular);
    expect(noAds.pinnedItem?.id).toBe("p1");
    expect(noAds.items.map((t) => t.id)).toEqual(["p1", "2"]);
    expect(noAds.showMoreCursors).toEqual(["SHOW_MORE_CUR"]);
    expect(noAds.cursorBottom).toBe("BOT_CUR");

    const withAds = parseTimeline(circular, { includeAds: true });
    expect(withAds.items.map((t) => t.id)).toEqual(["p1", "ad1", "2"]);
    expect(withAds.items[1]?.isPromoted).toBe(true);
  });

  test("parseTimeline and parseUserTimeline extract entries and cursors", () => {
    const timeline = parseTimeline({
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
                        tweet_results: { result: { rest_id: "1", legacy: { full_text: "Hello" } } },
                      },
                    },
                  },
                  { entryId: "cursor-top-1", content: { cursorType: "Top", value: "TOP_CUR" } },
                  {
                    entryId: "cursor-bottom-1",
                    content: { cursorType: "Bottom", value: "BOT_CUR" },
                  },
                ],
              },
            ],
          },
        },
      },
    });
    expect(timeline.items).toHaveLength(1);
    expect(timeline.items[0]?.text).toBe("Hello");
    expect(timeline.cursorTop).toBe("TOP_CUR");
    expect(timeline.cursorBottom).toBe("BOT_CUR");

    const users = parseUserTimeline({
      data: {
        user_result_by_screen_name: {
          result: {
            timeline: {
              timeline: {
                instructions: [
                  {
                    type: "TimelineAddEntries",
                    entries: [
                      {
                        entryId: "user-10",
                        content: {
                          itemContent: {
                            user_results: {
                              result: { rest_id: "10", core: { screen_name: "bob", name: "Bob" } },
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
    });
    expect(users.items).toHaveLength(1);
    expect(users.items[0]?.username).toBe("bob");
  });

  test("parseList, Relay parseNotifications, and parseTrends abbreviated counts", () => {
    const list = parseList({
      data: {
        list_by_rest_id_v2: { id_str: "77", name: "Rust", mode: "Private", member_count: 5 },
      },
    });
    expect(list?.isPrivate).toBe(true);
    expect(list?.memberCount).toBe(5);

    const notifs = parseNotifications({
      data: {
        notifications_timeline: {
          instructions: [
            {
              entries: [
                {
                  entry_id: "n1",
                  content: {
                    item_content: {
                      notification_id: "n1",
                      rich_message: { text: "Alice liked your post" },
                      timestamp_ms: "1700000000000",
                      from_users: [
                        {
                          user_results: {
                            result: {
                              rest_id: "u1",
                              core: { screen_name: "alice", name: "Alice" },
                            },
                          },
                        },
                      ],
                      target_objects: [{ tweet_results: { result: { rest_id: "t9" } } }],
                    },
                  },
                },
              ],
            },
          ],
        },
      },
    });
    expect(notifs.items[0]?.message).toBe("Alice liked your post");
    expect(notifs.items[0]?.timestampMs).toBe("1700000000000");
    expect(notifs.items[0]?.userIds).toEqual(["u1"]);
    expect(notifs.items[0]?.users?.[0]?.username).toBe("alice");
    expect(notifs.items[0]?.tweetIds).toEqual(["t9"]);

    expect(parseAbbreviatedCount("12.5K posts")).toBe(12500);
    expect(parseAbbreviatedCount("1.2M Tweets")).toBe(1200000);
    expect(parseAbbreviatedCount("3,450 posts")).toBe(3450);

    const trends = parseTrends({
      data: {
        explore_page: {
          body: {
            instructions: [
              {
                entries: [
                  {
                    entryId: "t1",
                    content: {
                      itemContent: {
                        name: "TypeScript",
                        trend_metadata: { meta_description: "12.5K posts" },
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
    expect(trends.items[0]?.name).toBe("TypeScript");
    expect(trends.items[0]?.tweetCount).toBe(12500);
  });
});
