import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Reading — Search tweets (`Top`, `Latest`, `Media`), typeahead, explore, and trends.
 *
 * Run with:
 *   bun run examples/reading/search-and-trends.ts
 */
const { client } = createDemoClient();

const topHits = await client.search.tweets("typescript virtual", { product: "Top", count: 5 });
const latestHits = await client.search.tweets("typescript virtual", { product: "Latest", count: 5 });
const mediaHits = await client.search.tweets("rust v8", { product: "Media", count: 5 });
const typeahead = await client.search.typeahead("drktgh");

printSection("Search results", {
  top: topHits.items.map((t) => ({ id: t.id, text: t.text })),
  latestCount: latestHits.items.length,
  mediaCount: mediaHits.items.length,
  typeahead,
});

const trends = await client.trends.trends({ count: 10 });
const forYou = await client.trends.forYou({ count: 10 });
const explore = await client.trends.explore();
const news = await client.trends.news("topic_demo_1", { limit: 5 });

printSection("Trends & Explore", {
  trends: trends.items.map((t) => ({ rank: t.rank, name: t.name, context: t.context })),
  forYouCount: forYou.items.length,
  hasExplore: Boolean(explore),
  news,
});
