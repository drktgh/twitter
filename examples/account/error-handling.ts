import {
  TwitterApiError,
  TwitterAuthError,
  TwitterCatalogError,
  createTwitterClient,
} from "../../src/index.ts";
import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Account — Catching and inspecting typed errors (`TwitterCatalogError`, `TwitterApiError`,
 * and `TwitterAuthError`).
 *
 * Run with:
 *   bun run examples/account/error-handling.ts
 */
const { client } = createDemoClient({
  overrideHandler: (req) => {
    if (req.url.includes("FavoriteTweet")) {
      return {
        status: 404,
        json: { errors: [{ message: "Persisted query not found", code: 34 }] },
      };
    }
    return null;
  },
});

const results: Record<string, unknown> = {};

// 1. Unknown GraphQL operation -> TwitterCatalogError with suggestions.
try {
  await client.graphql("FavoriteMissingOp");
} catch (err) {
  if (err instanceof TwitterCatalogError) {
    results.catalogError = {
      code: err.code,
      message: err.message,
      suggestions: err.suggestions,
    };
  }
}

// 2. Stale persisted query ID -> TwitterApiError with `isLikelyStaleOperation: true`.
try {
  await client.tweets.like("555");
} catch (err) {
  if (err instanceof TwitterApiError) {
    results.apiError = {
      code: err.code,
      status: err.status,
      message: err.message,
      isLikelyStaleOperation: err.isLikelyStaleOperation,
      errorCodes: err.errors.map((e) => e.code),
    };
  }
}

// 3. Missing session file on live client -> TwitterAuthError.
const liveClient = createTwitterClient({ cacheDir: ".cache" });
try {
  await liveClient.login({ sessionPath: ".cache/definitely-missing-session.json" });
} catch (err) {
  if (err instanceof TwitterAuthError) {
    results.authError = { code: err.code, message: err.message };
  }
}

printSection("Structured error handling", results);
