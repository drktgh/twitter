import { createTwitterClient } from "../../src/index.ts";

/**
 * Reading — Search tweets (`Top`, `Latest`, `Media`), typeahead, explore, and trends.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/reading/search-and-trends.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const [topHits, latestHits, mediaHits, typeahead] = await Promise.all([
  client.search.tweets("typescript", { product: "Top", count: 10 }),
  client.search.tweets("typescript", { product: "Latest", count: 10 }),
  client.search.tweets("tigers", { product: "Media", count: 10 }),
  client.search.typeahead("tigerman"),
]);

const [trends, forYou, explore, news] = await Promise.all([
  client.trends.trends({ count: 10 }),
  client.trends.forYou({ count: 10 }),
  client.trends.explore(),
  client.trends.news("1894012345678901234", { limit: 5 }),
]);

process.stdout.write(
  `${JSON.stringify(
    {
      search: {
        top: topHits.items.length,
        latest: latestHits.items.length,
        media: mediaHits.items.length,
        typeahead,
      },
      trends: trends.items.map((item) => ({
        rank: item.rank,
        name: item.name,
        context: item.context,
      })),
      forYouCount: forYou.items.length,
      hasExplore: Boolean(explore),
      news,
    },
    null,
    2,
  )}\n`,
);
