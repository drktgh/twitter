import { createTwitterClient } from "../src/index.ts";

/**
 * Basic quickstart using a saved session file (or auth_token env var).
 *
 * Run with:
 *   X_AUTH_TOKEN=... bun run examples/01-quickstart.ts
 */
await using client = createTwitterClient({
  cacheDir: ".cache",
  browser: "chrome-desktop",
});

const authToken = process.env.X_AUTH_TOKEN;
const sessionPath = process.env.X_SESSION_PATH;

if (sessionPath) {
  await client.login({ sessionPath });
} else if (authToken) {
  await client.login({ authToken, ct0: process.env.X_CT0 });
} else {
  await client.login({ guest: true });
}

const profile = await client.users.getByUsername("x");
process.stdout.write(`Profile: ${profile?.username ?? "?"} followers: ${profile?.stats.followers ?? 0}\n`);

if (client.isAuthenticated) {
  const home = await client.timelines.home({ count: 5 });
  process.stdout.write(`Home timeline tweets: ${home.items.length}\n`);
  process.stdout.write(`Next cursor: ${home.cursorBottom ?? "none"}\n`);
}
