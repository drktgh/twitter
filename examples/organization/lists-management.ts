import { createTwitterClient } from "../../src/index.ts";

/**
 * Organization — Full list lifecycle: create, read, update, inspect members,
 * remove a member, subscribe/unsubscribe, and delete.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token bun run examples/organization/lists-management.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const created = await client.lists.create("Big Cats & TypeScript", {
  description: "Favorite engineers and wildlife photographers",
  isPrivate: true,
});

const listId = created?.id ?? "189000111222333444";
const fetched = await client.lists.get(listId);
const updated = await client.lists.update(listId, {
  name: "Tigers & TypeScript",
  description: "Updated description",
  isPrivate: false,
});
const members = await client.lists.members(listId, { count: 20 });

await client.lists.removeMember(listId, "44196397");
await client.lists.subscribe(listId);
await client.lists.unsubscribe(listId);
await client.lists.delete(listId);

process.stdout.write(
  `${JSON.stringify(
    {
      created: created ? { id: created.id, name: created.name } : null,
      fetched: fetched ? { id: fetched.id, name: fetched.name } : null,
      updated: updated
        ? { id: updated.id, name: updated.name, isPrivate: updated.isPrivate }
        : null,
      memberCount: members.items.length,
    },
    null,
    2,
  )}\n`,
);
