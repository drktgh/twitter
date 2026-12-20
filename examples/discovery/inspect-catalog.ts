import { existsSync } from "node:fs";
import { createTwitterClient, resolveProvidedVariables } from "../../src/index.ts";
import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Discovery — Inspect the live `x-web` catalog and `__relay_internal__pv__*` resolution.
 *
 * Run offline (synthetic catalog):
 *   bun run examples/discovery/inspect-catalog.ts
 *
 * Run against a real cached `x-apis.json`:
 *   X_CACHE_DIR=../virtual/apps/com/x/www/.cache bun run examples/discovery/inspect-catalog.ts
 */
const cacheDir = process.env.X_CACHE_DIR;
const hasLiveCatalog = cacheDir ? existsSync(`${cacheDir}/x-apis.json`) : false;

const { client: demoClient } = createDemoClient();
const client = hasLiveCatalog && cacheDir ? createTwitterClient({ cacheDir }) : demoClient;
const catalog = await client.ensureCatalog();

printSection(
  `Catalog stats (${hasLiveCatalog ? "cached live x-apis.json" : "offline demo"})`,
  catalog.stats(),
);

const matches = catalog.search("Bookmark");
printSection(
  "Search('Bookmark') GraphQL ops",
  matches.graphql.map((op) => `${op.name} [${op.kind} ${op.request.method}]`),
);

const fav = catalog.getOperation("FavoriteTweet");
printSection("FavoriteTweet resolved template", {
  id: fav?.id,
  method: fav?.request.method,
  url: fav?.url,
});

const resolvedProviders = resolveProvidedVariables(
  fav?.providedVariables ?? [
    "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider",
    "__relay_internal__pv__replydownvoteenabledrelayprovider",
  ],
  { isLoggedIn: true, flags: demoClient.featureFlags },
);
printSection("Resolved Relay provider variables", resolvedProviders);
