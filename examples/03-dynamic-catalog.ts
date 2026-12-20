import { createTwitterClient } from "../src/index.ts";

/**
 * Inspect the live discovered x-web catalog and invoke any operation by name.
 *
 * Run with:
 *   X_CACHE_DIR=../virtual/apps/com/x/www/.cache bun run examples/03-dynamic-catalog.ts
 */
await using client = createTwitterClient({
  cacheDir: process.env.X_CACHE_DIR ?? ".cache",
});

const catalog = await client.ensureCatalog();
process.stdout.write(`Catalog stats: ${JSON.stringify(catalog.stats())}\n`);

const hits = catalog.search("Bookmark");
process.stdout.write(
  `Matching GraphQL ops: ${JSON.stringify(hits.graphql.map((op) => `${op.name} (${op.kind}, ${op.request.method})`))}\n`,
);

const fav = catalog.getOperation("FavoriteTweet");
process.stdout.write(`FavoriteTweet dynamic URL: ${fav?.url ?? "missing"}\n`);
