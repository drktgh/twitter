import { createTwitterClient } from "../../src/index.ts";

/**
 * Account — Notifications timeline, unread badge counts, mark seen,
 * account settings, and profile updates.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/account/notifications-and-settings.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const [allNotifs, mentions, badges] = await Promise.all([
  client.notifications.list({ timelineType: "All", count: 20 }),
  client.notifications.list({ timelineType: "Mentions", count: 20 }),
  client.notifications.badgeCounts(),
]);

if (allNotifs.cursorTop) {
  await client.notifications.markSeen(allNotifs.cursorTop, { timelineType: "All", count: 20 });
}

const verified = await client.account.verifyCredentials();
const settings = await client.account.settings();

await client.account.updateSettings({ lang: "en" });
await client.account.updateProfile({
  name: "Tiger Man",
  description: "I love tigers and dynamic APIs.",
  location: "Jakarta",
});

process.stdout.write(
  `${JSON.stringify(
    {
      notifications: {
        all: allNotifs.items.length,
        mentions: mentions.items.length,
        badges,
      },
      account: {
        verifiedUser: verified?.username,
        screenName: settings.screenName,
        language: settings.language,
        protected: settings.protected,
      },
    },
    null,
    2,
  )}\n`,
);
