import type { StorageState } from "@drktgh/virtual";
import { createTwitterClient } from "../../src/index.ts";
import { BOGUS_CREDENTIALS, createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Auth — Guest browsing, saved session file restore, and raw `StorageState` import.
 *
 * Run with:
 *   bun run examples/auth/guest-and-session-restore.ts
 */
const guestDemo = createDemoClient({ isAuthenticated: false });
const guestLogin = await guestDemo.client.login({ guest: true });
printSection("Guest mode", guestLogin);

const publicUser = await guestDemo.client.users.getByUsername("drktgh_demo");
printSection("Public profile fetched as guest", {
  username: publicUser?.username,
  followers: publicUser?.stats.followers,
});

const fakeStorageState: StorageState = {
  cookies: {
    entries: [
      {
        name: "auth_token",
        value: BOGUS_CREDENTIALS.authToken,
        domain: "x.com",
        path: "/",
        host_only: false,
        http_only: true,
        secure: true,
        same_site: "none",
        expires_ms: Date.now() + 86_400_000,
      },
    ],
  },
  storage: {},
};

const sessionDemo = createDemoClient();
const byPath = await sessionDemo.client.login({ sessionPath: ".cache/bogus-session.json" });
const byState = await sessionDemo.client.login({ storageState: fakeStorageState });
printSection("Session restore modes (offline demo)", { byPath, byState });

// A live client lazily boots `@drktgh/virtual` only when a request/login runs.
const liveClient = createTwitterClient({ cacheDir: ".cache" });
printSection("Lazy live client", { isAuthenticated: liveClient.isAuthenticated });
