import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Organization — Full list lifecycle (create, get, update, members, subscribe, delete).
 *
 * Run with:
 *   bun run examples/organization/lists-management.ts
 */
const { client } = createDemoClient();

const created = await client.lists.create("Rust & TS Builders", {
  description: "Demo list",
  isPrivate: true,
});
const listId = created?.id ?? "list_42";

const fetched = await client.lists.get(listId);
const updated = await client.lists.update(listId, {
  name: "Updated Builders",
  description: "Public demo list",
  isPrivate: false,
});
const members = await client.lists.members(listId, { count: 10 });

await client.lists.removeMember(listId, "3003");
await client.lists.subscribe(listId);
await client.lists.unsubscribe(listId);
await client.lists.delete(listId);

printSection("List lifecycle", {
  created: { id: created?.id, name: created?.name, isPrivate: created?.isPrivate },
  fetched: { id: fetched?.id, name: fetched?.name },
  updated: { id: updated?.id, name: updated?.name, isPrivate: updated?.isPrivate },
  members: members.items.map((u) => u.username),
});
