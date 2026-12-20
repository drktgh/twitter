import { createTwitterClient } from "../../src/index.ts";

/**
 * Auth — Sign in with username/password via dynamic Castle (`createRequestToken`)
 * and Jetfuel SDUI directly inside `@drktgh/virtual` (no Chrome required).
 *
 * Run with:
 *   X_USERNAME=tigerman X_PASSWORD=ilovetigers bun run examples/auth/castle-credentials-login.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });

const loginResult = await client.login({
  username: process.env.X_USERNAME ?? "tigerman",
  password: process.env.X_PASSWORD ?? "ilovetigers",
  email: process.env.X_EMAIL ?? "tigerman@example.com",
});

await client.saveSession(".cache/session.json");

const me = await client.users.viewer();
process.stdout.write(
  `${JSON.stringify(
    {
      loginResult,
      viewer: me ? { id: me.id, username: me.username, name: me.name } : null,
    },
    null,
    2,
  )}\n`,
);
