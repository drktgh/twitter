import { createTwitterClient } from "../../src/index.ts";

/**
 * Organization — Add, list, search, remove bookmarks, and manage bookmark folders.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/organization/bookmarks-and-folders.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const tweetId = process.env.X_TWEET_ID ?? "1955729375623549327";

await client.bookmarks.add(tweetId);
const saved = await client.bookmarks.list({ count: 20 });
const filtered = await client.bookmarks.search("typescript", { count: 20 });

const folder = await client.bookmarks.createFolder("Weekend Reading");
await client.bookmarks.deleteFolder("folder_id_here");
await client.bookmarks.remove(tweetId);

process.stdout.write(
  `${JSON.stringify(
    {
      savedCount: saved.items.length,
      filteredCount: filtered.items.length,
      folder,
    },
    null,
    2,
  )}\n`,
);
