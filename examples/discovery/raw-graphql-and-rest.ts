import { createTwitterClient } from "../../src/index.ts";

/**
 * Discovery — Call any discovered Relay GraphQL operation or REST endpoint directly
 * with zero hardcoded query IDs.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/discovery/raw-graphql-and-rest.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

// Call any operation discovered in the live catalog by name:
const news = await client.graphql("ExploreNewsFeed", {
  variables: { restId: "1894012345678901234", limit: 10 },
});

// Supply fallback aliases in case X renames an operation across deployments:
const latest = await client.graphql(["HomeLatestTimelineQuery", "HomeLatestTimeline"], {
  variables: { count: 10 },
});

// Call any REST endpoint directly with automatic Bearer / CSRF / tx-id signing:
const typeahead = await client.rest("/1.1/search/typeahead.json", {
  method: "GET",
  query: {
    q: "tigerman",
    src: "search_box",
    result_type: "users,topics",
  },
});

process.stdout.write(`${JSON.stringify({ news, latest, typeahead }, null, 2)}\n`);
