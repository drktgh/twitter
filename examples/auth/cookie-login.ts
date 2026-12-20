import { BOGUS_CREDENTIALS, createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Auth — Sign in using an existing `auth_token` (and optional `ct0`) cookie.
 *
 * Offline demo by default with bogus values. For live X via `@drktgh/virtual`:
 *   await using client = createTwitterClient({ cacheDir: ".cache" });
 *   await client.login({ authToken: process.env.X_AUTH_TOKEN ?? "" });
 *
 * Run with:
 *   bun run examples/auth/cookie-login.ts
 */
const { client, requests } = createDemoClient();

const loginResult = await client.login({
  authToken: BOGUS_CREDENTIALS.authToken,
  ct0: BOGUS_CREDENTIALS.ct0,
});
printSection("Login result", loginResult);

const viewer = await client.users.viewer();
printSection("Viewer profile", {
  isAuthenticated: client.isAuthenticated,
  id: viewer?.id,
  username: viewer?.username,
  name: viewer?.name,
});

printSection(
  "Dispatched requests",
  requests.map((r) => `${r.method} ${r.url.split("?")[0]}`),
);
