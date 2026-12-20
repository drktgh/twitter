import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Reading — User profiles, profile timelines, follower graphs, and relationship actions.
 *
 * Run with:
 *   bun run examples/reading/users-and-relationships.ts
 */
const { client } = createDemoClient();

const me = await client.users.viewer();
const alice = await client.users.getByUsername("@drktgh_demo");
const bob = await client.users.getById("3003");
printSection("Users", {
  me: me?.username,
  alice: { id: alice?.id, username: alice?.username, followers: alice?.stats.followers },
  bob: { id: bob?.id, username: bob?.username },
});

const [tweets, replies, highlights, photos, videos, likes] = await Promise.all([
  client.users.tweets("drktgh_demo", { count: 5 }),
  client.users.replies("drktgh_demo", { count: 5 }),
  client.users.highlights("drktgh_demo", { count: 5 }),
  client.users.photos("drktgh_demo", { count: 5 }),
  client.users.videos("drktgh_demo", { count: 5 }),
  client.users.likes("2002", { count: 5 }),
]);
printSection("Profile timelines", {
  tweets: tweets.items.length,
  replies: replies.items.length,
  highlights: highlights.items.length,
  photos: photos.items.length,
  videos: videos.items.length,
  likes: likes.items.length,
});

const followers = await client.users.followers("drktgh_demo", { count: 10 });
const following = await client.users.following("drktgh_demo", { count: 10 });
printSection("Social graph", {
  followers: followers.items.map((u) => u.username),
  following: following.items.map((u) => u.username),
});

const targetId = bob?.id ?? "3003";
await client.users.follow(targetId);
await client.users.unfollow(targetId);
await client.users.mute(targetId);
await client.users.unmute(targetId);
await client.users.block(targetId);
await client.users.unblock(targetId);
printSection("Relationship actions completed", { targetId });
