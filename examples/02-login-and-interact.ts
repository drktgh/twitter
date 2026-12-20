import { createTwitterClient } from "../src/index.ts";

/**
 * Dynamic Castle + Jetfuel login followed by typical client interactions.
 *
 * Run with:
 *   X_USERNAME=... X_PASSWORD=... bun run examples/02-login-and-interact.ts
 */
const username = process.env.X_USERNAME;
const password = process.env.X_PASSWORD;
if (!username || !password) {
  throw new Error("Set X_USERNAME and X_PASSWORD to run this example");
}

await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  username,
  password,
  ...(process.env.X_EMAIL ? { email: process.env.X_EMAIL } : {}),
});

await client.saveSession(".cache/session.json");

const me = await client.users.viewer();
process.stdout.write(`Signed in as: ${me?.username ?? "unknown"}\n`);

const results = await client.search.tweets("typescript", { product: "Latest", count: 5 });
for (const tweet of results.items) {
  process.stdout.write(`@${tweet.author?.username ?? "?"}: ${tweet.text.slice(0, 80)}\n`);
}
