import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Account — Notifications timeline, badge counts, mark seen, account settings, and profile updates.
 *
 * Run with:
 *   bun run examples/account/notifications-and-settings.ts
 */
const { client } = createDemoClient();

const allNotifs = await client.notifications.list({ timelineType: "All", count: 10 });
const mentions = await client.notifications.list({ timelineType: "Mentions", count: 10 });
const badges = await client.notifications.badgeCounts();
await client.notifications.markSeen("notif_cursor_1", { timelineType: "All", count: 10 });

printSection("Notifications", {
  all: allNotifs.items.map((n) => ({ id: n.id, message: n.message, icon: n.icon })),
  mentionsCount: mentions.items.length,
  badges,
});

const verified = await client.account.verifyCredentials();
const settings = await client.account.settings();
await client.account.updateSettings({ lang: "en" });
await client.account.updateProfile({
  name: "Demo Viewer",
  description: "Updated bio (offline demo)",
  location: "Localhost",
});

printSection("Account", {
  verifiedUser: verified?.username,
  settings: {
    screenName: settings.screenName,
    language: settings.language,
    protected: settings.protected,
  },
});
