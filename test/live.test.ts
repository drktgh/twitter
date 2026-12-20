import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { createTwitterClient } from "../src/client.ts";

const RUN_LIVE = process.env.X_LIVE_TEST === "1";
const SHARED_CACHE = "/home/drktgh/github/drktgh/virtual/apps/com/x/www/.cache";
const SHARED_SESSION = `${SHARED_CACHE}/session.json`;

describe("live X integration (opt-in X_LIVE_TEST=1)", () => {
  test.skipIf(!RUN_LIVE)(
    "auto-discovers bridge, loads dynamic catalog, authenticates, and calls live X APIs",
    async () => {
      await using client = createTwitterClient({
        cacheDir: SHARED_CACHE,
        timeoutMs: 30_000,
      });

      const catalog = await client.ensureCatalog();
      expect(catalog.stats().graphqlCount).toBeGreaterThan(500);
      expect(catalog.stats().restCount).toBeGreaterThan(50);

      if (existsSync(SHARED_SESSION)) {
        await client.login({ sessionPath: SHARED_SESSION });
        const viewer = await client.users.viewer();
        expect(viewer?.id).toBeTruthy();

        const home = await client.timelines.home({ count: 5 });
        expect(home.items.length).toBeGreaterThan(0);
      } else {
        await client.login({ guest: true });
      }

      const diag = await client.diagnose();
      expect(diag).toBeTruthy();

      const xUser = await client.users.getByUsername("x");
      expect(xUser?.username.toLowerCase()).toBe("x");
      expect(xUser?.id).toBeTruthy();

      if (xUser?.id) {
        const byId = await client.users.getById(xUser.id);
        expect(byId?.username.toLowerCase()).toBe("x");
      }

      if (client.isAuthenticated) {
        const people = await client.search.users("x", { count: 3 });
        expect(people.items.length).toBeGreaterThan(0);
      }
    },
    60_000,
  );
});
