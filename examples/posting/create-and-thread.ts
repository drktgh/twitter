import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Posting — Create tweets, replies, quotes, long-form notes, threads, edits, and deletes.
 *
 * Run with:
 *   bun run examples/posting/create-and-thread.ts
 */
const { client } = createDemoClient();

const plain = await client.tweets.create("Hello from @drktgh/twitter!");
const reply = await client.tweets.create("Replying to myself cleanly.", {
  replyTo: plain?.id ?? "90001",
  conversationControl: "ByInvitation",
});
const quote = await client.tweets.create("Quoting the post above.", {
  quoteTweetId: plain?.id ?? "90001",
});
const edited = await client.tweets.create("Edited tweet text.", {
  editTweetId: plain?.id ?? "90001",
});
const note = await client.tweets.createNote("A long-form Note Tweet posted via Relay.");

printSection("Single posts", {
  plain: { id: plain?.id, text: plain?.text },
  reply: { id: reply?.id, text: reply?.text },
  quote: { id: quote?.id, text: quote?.text },
  edited: { id: edited?.id, text: edited?.text },
  note: { id: note?.id, text: note?.text },
});

const thread = await client.tweets.createThread([
  "1/3 Starting a dynamic thread via @drktgh/twitter",
  "2/3 Each item chains replyTo automatically",
  { text: "3/3 And sets BatchFirst / BatchSubsequent batch_compose.", sensitive: false },
]);
printSection(
  "Created thread",
  thread.map((t) => ({ id: t?.id, text: t?.text })),
);

const deleted = await client.tweets.delete(plain?.id ?? "90001");
printSection("Deleted tweet", { id: plain?.id, deleted });
