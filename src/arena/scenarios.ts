import { TwitterApiError } from "../errors.ts";
import type { ArenaAccountHandle, ArenaContext, ArenaScenario } from "./runner.ts";

function pickPrimaryPublic(ctx: ArenaContext): ArenaAccountHandle {
  return ctx.publicAccounts[0] ?? ctx.requireAccount("A");
}

function pickPeer(ctx: ArenaContext, primary: ArenaAccountHandle): ArenaAccountHandle | null {
  return (
    ctx.publicAccounts.find((h) => h.slot !== primary.slot) ??
    Object.values(ctx.accounts).find((h): h is ArenaAccountHandle =>
      Boolean(h && h.slot !== primary.slot),
    ) ??
    null
  );
}

// Valid 1x1 transparent PNG used solely for safe Arena media-upload verification.
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

function nonce(): string {
  return crypto.randomUUID().slice(0, 8);
}

/**
 * All 7 group-only, free-account-safe Arena scenario suites covering every namespace
 * in `@drktgh/twitter`. Paid/Premium-only steps are marked `requiresPremium: true` so
 * they auto-skip cleanly when running on free accounts.
 */
export const ARENA_SCENARIOS: readonly ArenaScenario[] = [
  {
    id: "S1",
    name: "standing-and-authority",
    description:
      "Inspect viewer claims, standing, account settings, user lookups, and free-tier edit gates.",
    steps: [
      {
        name: "viewer-claims-and-standing",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          await a.client.authority.claims();
          await a.client.authority.standing({ forceRefresh: true });
          await a.client.account.settings();
          await a.client.account.listMultiAccounts();
        },
      },
      {
        name: "resolve-arena-group-users",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          const ids: string[] = [];
          for (const handle of Object.values(ctx.accounts)) {
            if (!handle) continue;
            const user = await a.client.users.getByUsername(handle.username);
            if (user?.id) {
              ctx.guard.registerMember(user.id, user.username);
              ids.push(user.id);
            }
          }
          if (ids.length > 0) {
            await a.client.users.getByIds(ids);
          }
          await a.client.users.about(a.username);
          await a.client.users.parodyLabel();
        },
      },
      {
        name: "preflight-edit-ineligible-on-free-account",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          const check = await a.client.authority.canEditTweet({
            id: "0",
            text: "probe",
            createdAt: null,
            lang: "en",
            author: null,
            conversationId: null,
            inReplyToTweetId: null,
            inReplyToUserId: null,
            quotedTweet: null,
            retweetedTweet: null,
            media: [],
            urls: [],
            hashtags: [],
            mentions: [],
            stats: { likes: 0, retweets: 0, replies: 0, quotes: 0, bookmarks: 0, views: null },
            viewer: { liked: false, retweeted: false, bookmarked: false },
            isNoteTweet: false,
            disclosure: null,
            card: null,
            communityNote: null,
            editControl: null,
            article: null,
            raw: {},
          });
          if (!a.isPremium && check.eligible) {
            throw new Error("Expected free account to be ineligible for Edit Tweet");
          }
        },
      },
    ],
  },
  {
    id: "S2",
    name: "content-lifecycle",
    description:
      "Create/read/engage/hide/disclosure lifecycle strictly among Arena accounts, with cleanup.",
    steps: [
      {
        name: "create-and-read-test-tweet",
        mutates: true,
        requiredSlots: ["A"],
        async run(ctx) {
          const a = pickPrimaryPublic(ctx);
          const created = await a.client.tweets.create(`[arena ${nonce()}] lifecycle smoke test`);
          if (created?.id) {
            ctx.guard.registerOwnedTweet(created.id);
            ctx.state.tweetId = created.id;
            ctx.state.primarySlot = a.slot;
            ctx.registerCleanup(async () => {
              await a.client.tweets.delete(created.id);
            });
            await a.client.tweets.get(created.id);
            await a.client.tweets.detail(created.id);
            await a.client.tweets.quotes(created.id);
            await a.client.tweets.favoriters(created.id);
            await a.client.tweets.retweeters(created.id);
          }
        },
      },
      {
        name: "peer-engage-and-reply-hide",
        mutates: true,
        requiredSlots: ["A", "B"],
        async run(ctx) {
          const tweetId = typeof ctx.state.tweetId === "string" ? ctx.state.tweetId : null;
          if (!tweetId) return;
          const a = pickPrimaryPublic(ctx);
          const b = pickPeer(ctx, a);
          if (!b) return;
          await b.client.tweets.like(tweetId);
          await b.client.tweets.unlike(tweetId);
          await b.client.tweets.retweet(tweetId);
          await b.client.tweets.unretweet(tweetId);
          await b.client.bookmarks.add(tweetId);
          await b.client.bookmarks.remove(tweetId);
          const reply = await b.client.tweets.create(`[arena ${nonce()}] peer reply`, {
            replyTo: tweetId,
          });
          if (reply?.id) {
            ctx.guard.registerOwnedTweet(reply.id);
            ctx.registerCleanup(async () => {
              await b.client.tweets.delete(reply.id);
            });
            await a.client.tweets.hideReply(reply.id);
            await a.client.tweets.hiddenReplies(tweetId);
            await a.client.tweets.unhideReply(reply.id);
          }
        },
      },
      {
        name: "create-note-tweet-premium-only",
        mutates: true,
        requiresPremium: true,
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          const note = await a.client.tweets.createNote(`[arena ${nonce()}] long note test`);
          if (note?.id) {
            ctx.guard.registerOwnedTweet(note.id);
            ctx.registerCleanup(async () => {
              await a.client.tweets.delete(note.id);
            });
          }
        },
      },
      {
        name: "highlight-tweet-premium-only",
        mutates: true,
        requiresPremium: true,
        requiredSlots: ["A"],
        async run(ctx) {
          const tweetId = typeof ctx.state.tweetId === "string" ? ctx.state.tweetId : null;
          if (!tweetId) return;
          const a = ctx.requireAccount("A");
          await a.client.tweets.highlight(tweetId);
          await a.client.tweets.unhighlight(tweetId);
        },
      },
      {
        name: "bookmark-folders-premium-only",
        mutates: true,
        requiresPremium: true,
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          await a.client.bookmarks.folders();
        },
      },
      {
        name: "drafts-list",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          await a.client.drafts.list();
        },
      },
    ],
  },
  {
    id: "S3",
    name: "social-clash-and-errors",
    description:
      "Mute/block/conversation-control clash strictly within Arena accounts and restore states.",
    steps: [
      {
        name: "mute-and-unmute-within-group",
        mutates: true,
        requiredSlots: ["A", "B"],
        async run(ctx) {
          const a = pickPrimaryPublic(ctx);
          const b = pickPeer(ctx, a);
          if (!b || !a.userId) return;
          ctx.guard.assertAllowedUser(a.userId, "S3 mute primary");
          await b.client.users.mute(a.userId);
          ctx.registerCleanup(async () => {
            await b.client.users.unmute(a.userId);
          });
        },
      },
      {
        name: "private-account-protected-clash",
        mutates: true,
        async run(ctx) {
          const priv = ctx.privateAccount;
          const pub = ctx.publicAccounts[0];
          if (!priv || !pub || !priv.userId) return;

          const lookup = await pub.client.users.getByUsername(priv.username);
          const alreadyFollowing = lookup?.relationship.following === true;
          const alreadyRequested = lookup?.relationship.followRequestSent === true;
          if (!alreadyFollowing && !alreadyRequested) {
            ctx.guard.assertAllowedUser(priv.userId, "S3 follow request private account");
            await pub.client.users.follow(priv.userId).catch(() => null);
            ctx.registerCleanup(async () => {
              await pub.client.users.cancelFollowRequest(priv.userId).catch(() => null);
            });
          }

          const protectedTweet = await priv.client.tweets.create(
            `[arena ${nonce()}] protected clash`,
          );
          if (protectedTweet?.id) {
            ctx.guard.registerOwnedTweet(protectedTweet.id);
            ctx.registerCleanup(async () => {
              await priv.client.tweets.delete(protectedTweet.id);
            });

            const tweetForCheck = {
              ...protectedTweet,
              author: protectedTweet.author
                ? { ...protectedTweet.author, protected: true }
                : {
                    id: priv.userId,
                    username: priv.username,
                    name: priv.username,
                    description: "",
                    location: null,
                    url: null,
                    avatarUrl: null,
                    avatarOriginalUrl: null,
                    bannerUrl: null,
                    createdAt: null,
                    verified: false,
                    isBlueVerified: false,
                    verifiedType: null,
                    protected: true,
                    stats: { followers: 0, following: 0, tweets: 0, likes: 0, media: 0, listed: 0 },
                    relationship: {
                      following: false,
                      followedBy: false,
                      blocking: false,
                      blockedBy: false,
                      muting: false,
                      followRequestSent: false,
                    },
                    raw: {},
                  },
            };
            const quoteCheck = await pub.client.authority.canPerform(tweetForCheck, "QuoteTweet");
            if (quoteCheck.allowed || !quoteCheck.reasons.includes("author_is_protected")) {
              throw new Error("Expected protected author QuoteTweet preflight check to deny");
            }

            // Capture real protected-tweet bookmark / view behavior (e.g. code 406 / 179).
            await pub.client.bookmarks.add(protectedTweet.id).catch((err) => {
              if (err instanceof TwitterApiError) {
                ctx.state.protectedBookmarkErrorCode = err.primaryCode;
              }
            });
            await pub.client.tweets.get(protectedTweet.id).catch((err) => {
              if (err instanceof TwitterApiError) {
                ctx.state.protectedViewErrorCode = err.primaryCode;
              }
            });
          }
        },
      },
      {
        name: "block-clash-within-group",
        mutates: true,
        requiredSlots: ["A", "C"],
        async run(ctx) {
          const a = pickPrimaryPublic(ctx);
          const c = pickPeer(ctx, a);
          if (!c || !a.userId) return;
          ctx.guard.assertAllowedUser(a.userId, "S3 block primary");
          await c.client.users.block(a.userId);
          ctx.registerCleanup(async () => {
            await c.client.users.unblock(a.userId);
          });
          // Verify interaction error code taxonomy when blocked.
          const restrictedTweet = await c.client.tweets.create(`[arena ${nonce()}] restricted`, {
            conversationControl: "ByInvitation",
          });
          if (restrictedTweet?.id) {
            ctx.guard.registerOwnedTweet(restrictedTweet.id);
            ctx.registerCleanup(async () => {
              await c.client.tweets.delete(restrictedTweet.id);
            });
            try {
              await a.client.tweets.create(`[arena ${nonce()}] blocked reply`, {
                replyTo: restrictedTweet.id,
              });
            } catch (err) {
              if (err instanceof TwitterApiError) {
                ctx.state.lastClashErrorCode = err.primaryCode;
              }
            }
          }
        },
      },
    ],
  },
  {
    id: "S4",
    name: "feeds-lists-bookmarks-notifications",
    description: "Read timelines/search/trends/notifications and run private group-only List CRUD.",
    steps: [
      {
        name: "timelines-search-trends-notifications",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          await a.client.timelines.home({ count: 5 });
          await a.client.timelines.homeLatest({ count: 5 });
          await a.client.search.tweets(a.username, { count: 5 });
          await a.client.search.users(a.username, { count: 5 });
          await a.client.search.typeahead(a.username);
          await a.client.trends.trends();
          await a.client.bookmarks.list({ count: 5 });
          await a.client.notifications.list({ count: 5 });
          await a.client.notifications.badgeCounts();
        },
      },
      {
        name: "private-list-crud-with-peer",
        mutates: true,
        requiredSlots: ["A", "B"],
        async run(ctx) {
          const a = pickPrimaryPublic(ctx);
          const b = pickPeer(ctx, a);
          if (!b) return;
          const list = await a.client.lists.create(`arena-${nonce()}`, {
            isPrivate: true,
            description: "Arena group test list",
          });
          if (list?.id) {
            ctx.guard.registerOwnedList(list.id);
            ctx.registerCleanup(async () => {
              await a.client.lists.delete(list.id);
            });
            if (b.userId) {
              ctx.guard.assertAllowedUser(b.userId, "S4 list add peer");
              await a.client.lists.addMember(list.id, b.userId);
              await a.client.lists.members(list.id);
              await a.client.lists.removeMember(list.id, b.userId);
            }
            await a.client.lists.tweets(list.id);
          }
        },
      },
    ],
  },
  {
    id: "S5",
    name: "discovery-communities-spaces-notes",
    description:
      "Probe communities, notes, spaces/proxsee, cashtags, news, sports, elections, and media upload.",
    steps: [
      {
        name: "read-only-discovery-probes",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          await a.client.spaces.exploreLive();
          await a.client.cashtags.typeahead("BTC");
          await a.client.safety.blockedAccounts();
          await a.client.safety.mutedAccounts();
          await a.client.news.feed("0");
          await a.client.elections.hub();
        },
      },
      {
        name: "media-upload-smoke",
        mutates: true,
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          await a.client.media.upload(TINY_PNG, {
            mimeType: "image/png",
            category: "tweet_image",
          });
        },
      },
    ],
  },
  {
    id: "S6",
    name: "federated-xchat-xcalls-grok",
    description: "Crawl federated chat.x.com & call.x.com remotes and probe XChat/Grok read APIs.",
    steps: [
      {
        name: "discover-federated-remotes-and-read-apis",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          await a.client.xchat.discoverRemote();
          ctx.state.juicebox = a.client.xchat.juiceboxConfig();
          if (a.userId) {
            await a.client.xchat.extractPublicKeys(a.userId);
          }
          await a.client.grok.categoryTopics();
          await a.client.grok.settings();
        },
      },
    ],
  },
  {
    id: "S7",
    name: "business-and-entitlements",
    description:
      "Probe free-tier responses across money, handles, studio, subscriptions, and premium.",
    steps: [
      {
        name: "free-tier-entitlement-probes",
        requiredSlots: ["A"],
        async run(ctx) {
          const a = ctx.requireAccount("A");
          const probes: readonly (() => Promise<unknown>)[] = [
            () => a.client.money.accessGate(),
            () => a.client.handles.drops(),
            () => a.client.subscriptions.subscribers(a.username),
            () => a.client.premium.hub(),
            () => a.client.devices.deviceFollow(),
          ];
          for (const probe of probes) {
            await probe().catch(() => null);
          }
        },
      },
    ],
  },
];
