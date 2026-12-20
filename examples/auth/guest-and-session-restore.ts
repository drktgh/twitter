import { createTwitterClient } from "../../src/index.ts";

/**
 * Auth — Guest browsing, restoring from a saved session file, and reusing an exported
 * `StorageState` snapshot across client instances.
 *
 * Run with:
 *   bun run examples/auth/guest-and-session-restore.ts
 */

// 1. Guest session (no account credentials required).
await using guestClient = createTwitterClient({ cacheDir: ".cache" });
await guestClient.login({ guest: true });

const publicProfile = await guestClient.users.getByUsername("x");
process.stdout.write(
  `Guest lookup -> @${publicProfile?.username ?? "?"} (${publicProfile?.stats.followers ?? 0} followers)\n`,
);

// 2. Restore from a previously saved session file.
await using fileClient = createTwitterClient({ cacheDir: ".cache" });
await fileClient.login({ sessionPath: process.env.X_SESSION_PATH ?? ".cache/session.json" });
const exportedState = await fileClient.exportSession();

// 3. Rehydrate another client instance directly from the in-memory `StorageState`.
await using restoredClient = createTwitterClient({ cacheDir: ".cache" });
await restoredClient.login({ storageState: exportedState });
const me = await restoredClient.users.viewer();
process.stdout.write(`Restored session -> @${me?.username ?? "unknown"}\n`);
