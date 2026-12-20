import { createTwitterClient } from "../../src/index.ts";

/**
 * Auth — Sign in using an existing `auth_token` (and optional `ct0`) cookie,
 * fetch the signed-in account, and save the session for later reuse.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/auth/cookie-login.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });

const loginResult = await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const viewer = await client.users.viewer();
await client.saveSession(".cache/session.json");

process.stdout.write(
  `${JSON.stringify(
    {
      loginResult,
      viewer: viewer ? { id: viewer.id, username: viewer.username, name: viewer.name } : null,
    },
    null,
    2,
  )}\n`,
);
