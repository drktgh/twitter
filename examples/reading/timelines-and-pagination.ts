import { createTwitterClient } from "../../src/index.ts";

/**
 * Reading — Home & latest timelines with two-page cursor pagination.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/reading/timelines-and-pagination.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const page1 = await client.timelines.home({ count: 20 });
const seenTweetIds = page1.items.map((tweet) => tweet.id);

const page2 = page1.cursorBottom
  ? await client.timelines.home({
      count: 20,
      cursor: page1.cursorBottom,
      seenTweetIds,
    })
  : { items: [], cursorBottom: null };

const latest = await client.timelines.homeLatest({ count: 20, enableRanking: false });

process.stdout.write(
  `${JSON.stringify(
    {
      page1Count: page1.items.length,
      page2Count: page2.items.length,
      nextCursor: page2.cursorBottom,
      latestCount: latest.items.length,
    },
    null,
    2,
  )}\n`,
);
