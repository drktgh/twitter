import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Posting — Read a tweet & thread replies, like/unlike, retweet/unretweet, and list engagers.
 *
 * Run with:
 *   bun run examples/posting/engagements.ts
 */
const { client } = createDemoClient();

const single = await client.tweets.get("555");
const detail = await client.tweets.detail("555");
printSection("Tweet & detail", {
  single: { id: single?.id, text: single?.text },
  focal: detail.tweet?.id,
  replyCount: detail.replies.length,
  firstReply: detail.replies[0]?.text,
});

await client.tweets.like("555");
await client.tweets.unlike("555");
await client.tweets.retweet("555");
await client.tweets.unretweet("555");

const favoriters = await client.tweets.favoriters("555", { count: 10 });
const retweeters = await client.tweets.retweeters("555", { count: 10 });
printSection("Engagers", {
  favoriters: favoriters.items.map((u) => u.username),
  retweeters: retweeters.items.map((u) => u.username),
});
