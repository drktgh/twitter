import { createTwitterClient, resolveProvidedVariables } from "../../src/index.ts";

/**
 * Discovery — Inspect the live discovered `x-web` API catalog and see how Relay
 * `__relay_internal__pv__*` provider flags are resolved dynamically.
 *
 * Run with:
 *   X_CACHE_DIR=../virtual/apps/com/x/www/.cache bun run examples/discovery/inspect-catalog.ts
 */
await using client = createTwitterClient({
  cacheDir: process.env.X_CACHE_DIR ?? ".cache",
});

const catalog = await client.ensureCatalog();
const bookmarkOps = catalog.search("Bookmark");
const favOp = catalog.getOperation("FavoriteTweet");

const resolvedProviders = resolveProvidedVariables(favOp?.providedVariables ?? [], {
  isLoggedIn: client.isAuthenticated,
  flags: client.featureFlags,
});

process.stdout.write(
  `${JSON.stringify(
    {
      stats: catalog.stats(),
      bookmarkOperations: bookmarkOps.graphql.map(
        (op) => `${op.name} [${op.kind} ${op.request.method ?? "?"}]`,
      ),
      favoriteTweet: favOp
        ? { id: favOp.id, method: favOp.request.method, url: favOp.url }
        : null,
      resolvedProviders,
    },
    null,
    2,
  )}\n`,
);
