import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Reading — Home & latest timelines with two-page cursor pagination.
 *
 * Run with:
 *   bun run examples/reading/timelines-and-pagination.ts
 */
const { client } = createDemoClient();

const page1 = await client.timelines.home({ count: 2 });
const seenIds = page1.items.map((t) => t.id);

const page2 = page1.cursorBottom
  ? await client.timelines.home({
      count: 2,
      cursor: page1.cursorBottom,
      seenTweetIds: seenIds,
    })
  : { items: [], cursorBottom: null };

printSection("Home timeline pagination", {
  page1Count: page1.items.length,
  page1Cursor: page1.cursorBottom,
  page2Count: page2.items.length,
  page2Tweets: page2.items.map((t) => ({ id: t.id, text: t.text })),
  page2Cursor: page2.cursorBottom,
});

const latest = await client.timelines.homeLatest({ count: 5, enableRanking: false });
printSection("Home Latest", {
  count: latest.items.length,
  authors: latest.items.map((t) => t.author?.username),
});
