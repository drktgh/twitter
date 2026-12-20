import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Organization — Add, list, search, remove bookmarks, and manage bookmark folders.
 *
 * Run with:
 *   bun run examples/organization/bookmarks-and-folders.ts
 */
const { client } = createDemoClient();

await client.bookmarks.add("820");
const saved = await client.bookmarks.list({ count: 10 });
const filtered = await client.bookmarks.search("typescript", { count: 10 });
const folder = await client.bookmarks.createFolder("Reading List");
await client.bookmarks.deleteFolder("folder_1");
await client.bookmarks.remove("820");

printSection("Bookmarks & folders", {
  savedCount: saved.items.length,
  firstSaved: saved.items[0]?.text,
  searchHits: filtered.items.map((t) => ({ id: t.id, text: t.text })),
  createdFolder: folder,
});
