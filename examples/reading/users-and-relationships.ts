import { createTwitterClient } from "../../src/index.ts";

/**
 * Reading — User profiles, profile timelines, follower graphs, and relationship actions.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/reading/users-and-relationships.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const handle = process.env.X_TARGET_USER ?? "tigerman";
const [me, profile] = await Promise.all([
  client.users.viewer(),
  client.users.getByUsername(handle),
]);

const userId = profile?.id ?? "44196397";
const byId = await client.users.getById(userId);

const [tweets, replies, highlights, photos, videos, likes] = await Promise.all([
  client.users.tweets(handle, { count: 10 }),
  client.users.replies(handle, { count: 10 }),
  client.users.highlights(handle, { count: 10 }),
  client.users.photos(handle, { count: 10 }),
  client.users.videos(handle, { count: 10 }),
  client.users.likes(userId, { count: 10 }),
]);

const [followers, following] = await Promise.all([
  client.users.followers(handle, { count: 20 }),
  client.users.following(handle, { count: 20 }),
]);

await client.users.follow(userId);
await client.users.unfollow(userId);
await client.users.mute(userId);
await client.users.unmute(userId);
await client.users.block(userId);
await client.users.unblock(userId);

process.stdout.write(
  `${JSON.stringify(
    {
      me: me?.username,
      profile: profile
        ? { id: profile.id, username: profile.username, followers: profile.stats.followers }
        : null,
      byId: byId?.username,
      timelines: {
        tweets: tweets.items.length,
        replies: replies.items.length,
        highlights: highlights.items.length,
        photos: photos.items.length,
        videos: videos.items.length,
        likes: likes.items.length,
      },
      followers: followers.items.length,
      following: following.items.length,
    },
    null,
    2,
  )}\n`,
);
