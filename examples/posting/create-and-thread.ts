import { createTwitterClient } from "../../src/index.ts";

/**
 * Posting — Create tweets, replies, quotes, edits, long-form notes, threads, and deletes.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/posting/create-and-thread.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const post = await client.tweets.create("Morning coffee and fresh TypeScript ☕");
const postId = post?.id ?? "1955729375623549327";

const reply = await client.tweets.create("Also replies stay strictly typed.", {
  replyTo: postId,
  conversationControl: "ByInvitation",
});

const quote = await client.tweets.create("Worth revisiting this idea.", {
  quoteTweetId: postId,
});

const edited = await client.tweets.create("Morning espresso and fresh TypeScript ☕", {
  editTweetId: postId,
});

const note = await client.tweets.createNote(
  "Long-form Note Tweet explaining why runtime discovery beats hardcoded query IDs...",
);

const thread = await client.tweets.createThread([
  "1/3 Spinning up a thread directly from @drktgh/twitter.",
  "2/3 Each tweet chains replyTo automatically.",
  { text: "3/3 And sets BatchFirst / BatchSubsequent batch_compose.", sensitive: false },
]);

const deleted = await client.tweets.delete(postId);

process.stdout.write(
  `${JSON.stringify(
    {
      post: post?.id,
      reply: reply?.id,
      quote: quote?.id,
      edited: edited?.id,
      note: note?.id,
      threadIds: thread.map((t) => t?.id),
      deleted,
    },
    null,
    2,
  )}\n`,
);
