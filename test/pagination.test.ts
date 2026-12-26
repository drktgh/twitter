import { describe, expect, test } from "bun:test";
import type { TimelinePage } from "../src/models/types.ts";
import { collectPages, paginate } from "../src/pagination.ts";

describe("pagination helpers", () => {
  test("paginate advances cursors, stops on duplicate/empty cursor, and respects maxPages", async () => {
    const pages: Record<string, TimelinePage<{ readonly id: string }>> = {
      start: { items: [{ id: "1" }, { id: "2" }], cursorTop: "t1", cursorBottom: "c2", raw: null },
      c2: { items: [{ id: "2" }, { id: "3" }], cursorTop: "t2", cursorBottom: "c3", raw: null },
      c3: { items: [{ id: "4" }], cursorTop: "t3", cursorBottom: "c2", raw: null }, // duplicate cycle
    };

    const collected = await collectPages(
      async (cursor) =>
        pages[cursor ?? "start"] ?? { items: [], cursorTop: null, cursorBottom: null, raw: null },
    );
    expect(collected.map((x) => x.id)).toEqual(["1", "2", "3", "4"]);

    const limited: Array<TimelinePage<{ readonly id: string }>> = [];
    for await (const p of paginate(
      async (cursor) =>
        pages[cursor ?? "start"] ?? { items: [], cursorTop: null, cursorBottom: null, raw: null },
      { maxPages: 2 },
    )) {
      limited.push(p);
    }
    expect(limited.length).toBe(2);

    const capped = await collectPages(
      async (cursor) =>
        pages[cursor ?? "start"] ?? { items: [], cursorTop: null, cursorBottom: null, raw: null },
      { maxItems: 3 },
    );
    expect(capped.map((x) => x.id)).toEqual(["1", "2", "3"]);
  });

  test("paginate honors AbortSignal", async () => {
    const ctrl = new AbortController();
    ctrl.abort(new Error("stop paging"));
    await expect(
      collectPages(
        async () => ({ items: [{ id: "1" }], cursorTop: null, cursorBottom: "next", raw: null }),
        { signal: ctrl.signal },
      ),
    ).rejects.toThrow("stop paging");
  });

  test("paginate stops after consecutive empty pages even when cursorBottom keeps changing", async () => {
    let calls = 0;
    const seenPages: Array<TimelinePage<{ readonly id: string }>> = [];
    for await (const page of paginate(async () => {
      calls += 1;
      return {
        items: [],
        cursorTop: null,
        cursorBottom: `changing-cursor-${calls}`,
        raw: null,
      };
    })) {
      seenPages.push(page);
    }
    expect(calls).toBe(2);
    expect(seenPages.length).toBe(2);
  });
});
