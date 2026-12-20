import {
  TwitterApiError,
  TwitterAuthError,
  TwitterCatalogError,
  createTwitterClient,
} from "../../src/index.ts";

/**
 * Account — Handling `TwitterCatalogError`, `TwitterApiError`, and `TwitterAuthError`.
 *
 * Run with:
 *   X_CACHE_DIR=../virtual/apps/com/x/www/.cache bun run examples/account/error-handling.ts
 */
await using client = createTwitterClient({
  cacheDir: process.env.X_CACHE_DIR ?? ".cache",
});

// 1. Missing session file -> TwitterAuthError
try {
  await client.login({ sessionPath: ".cache/missing-session.json" });
} catch (err) {
  if (err instanceof TwitterAuthError) {
    process.stdout.write(`Auth error (${err.code}): ${err.message}\n`);
  }
}

// 2. Unknown GraphQL operation -> TwitterCatalogError with closest suggestions
try {
  await client.ensureCatalog();
  await client.graphql("FavoriteMissingOp");
} catch (err) {
  if (err instanceof TwitterCatalogError) {
    process.stdout.write(
      `Catalog error (${err.code}): ${err.message} | suggestions=${err.suggestions.join(", ")}\n`,
    );
  }
}

// 3. HTTP / GraphQL errors -> TwitterApiError (auto-refreshes once if stale queryId)
try {
  await client.tweets.like("1955729375623549327");
} catch (err) {
  if (err instanceof TwitterApiError) {
    process.stdout.write(
      `API error (HTTP ${err.status}, stale=${err.isLikelyStaleOperation}): ${err.message}\n`,
    );
  } else if (err instanceof TwitterAuthError) {
    process.stdout.write(`Sign in first before liking tweets: ${err.message}\n`);
  }
}
