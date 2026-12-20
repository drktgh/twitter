import { BOGUS_CREDENTIALS, createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Auth — Dynamic Castle SDK (`createRequestToken`) + Jetfuel SDUI credentials login.
 *
 * Runs offline here with bogus credentials. On a live `@drktgh/virtual` client, omit
 * `transport`/`catalog` so Castle tokens are minted in-process without Chrome:
 *   await using client = createTwitterClient({ cacheDir: ".cache" });
 *   await client.login({
 *     username: process.env.X_USERNAME ?? "",
 *     password: process.env.X_PASSWORD ?? "",
 *     email: process.env.X_EMAIL,
 *   });
 *   await client.saveSession(".cache/session.json");
 *
 * Run with:
 *   bun run examples/auth/castle-credentials-login.ts
 */
const { client } = createDemoClient();

const result = await client.login({
  username: BOGUS_CREDENTIALS.username,
  password: BOGUS_CREDENTIALS.password,
  email: BOGUS_CREDENTIALS.email,
});
printSection("Castle + Jetfuel login result (offline demo)", result);

const me = await client.users.viewer();
printSection("Signed-in viewer", { id: me?.id, username: me?.username });
