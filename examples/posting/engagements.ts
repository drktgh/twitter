import { createTwitterClient } from "../../src/index.ts";

/**
 * Posting — Fetch a tweet & its replies, like/unlike, retweet/unretweet, and list engagers.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/posting/engagements.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const tweetId = process.env.X_TWEET_ID ?? "1955729375623549327";

const single = await client.tweets.get(tweetId);
const detail = await client.tweets.detail(tweetId);

await client.tweets.like(tweetId);
await client.tweets.retweet(tweetId);

const [favoriters, retweeters] = await Promise.all([
  client.tweets.favoriters(tweetId, { count: 20 }),
  client.tweets.retweeters(tweetId, { count: 20 }),
]);

await client.tweets.unretweet(tweetId);
await client.tweets.unlike(tweetId);

process.stdout.write(
  `${JSON.stringify(
    {
      tweet: single ? { id: single.id, author: single.author?.username, text: single.text } : null,
      replyCount: detail.replies.length,
      favoriters: favoriters.items.map((u) => u.username),
      retweeters: retweeters.items.map((u) => u.username),
    },
    null,
    2,
  )}\n`,
);
