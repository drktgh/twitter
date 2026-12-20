import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Discovery — Call any discovered GraphQL operation or REST endpoint directly
 * with zero hardcoded query IDs.
 *
 * Run with:
 *   bun run examples/discovery/raw-graphql-and-rest.ts
 */
const { client, requests } = createDemoClient();

const news = await client.graphql("ExploreNewsFeed", {
  variables: { restId: "topic_demo_1", limit: 5 },
});
printSection("Dynamic client.graphql('ExploreNewsFeed')", news);

const typeahead = await client.rest("/1.1/search/typeahead.json", {
  method: "GET",
  query: {
    q: "drktgh",
    src: "search_box",
    result_type: "users,topics",
  },
});
printSection("Dynamic client.rest('/1.1/search/typeahead.json')", typeahead);

// Automatic alias fallback when X renames a persisted query:
const timeline = await client.graphql(["HomeLatestTimelineQuery", "HomeLatestTimeline"], {
  variables: { count: 2 },
});
printSection("Alias-resolved GraphQL call", {
  hasData: Boolean(timeline && typeof timeline === "object" && "data" in timeline),
});

printSection(
  "Dispatched requests",
  requests.map((r) => `${r.method} ${r.url.split("?")[0]}`),
);
