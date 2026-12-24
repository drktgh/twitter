import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { parseSync } from "oxc-parser";
import {
  ARENA_SCENARIOS,
  ArenaGroupGuard,
  ArenaSafetyError,
  FlightRecorder,
  detectSchemaDrift,
  formatDriftReport,
  generateInferredTypes,
  inferCorpusFromCaptures,
  loadRecordedExchanges,
  redactHeaders,
  redactValue,
  runArena,
  wrapGuardedTransport,
  type TransportRequest,
  type TwitterTransport,
  type XApiCatalog,
} from "../src/index.ts";

function makeArenaMockCatalog(): XApiCatalog {
  const ops = [
    "viewerQuery",
    "ViewerClaimsQuery",
    "UserByScreenName",
    "UsersByRestIds",
    "AboutAccountQuery",
    "AccountParodyRadioQuery",
    "AccountParodyLabelQuery",
    "CreateTweet",
    "deleteTweetMutation",
    "TweetResultByRestId",
    "TweetDetail",
    "FavoriteTweet",
    "UnfavoriteTweet",
    "CreateRetweet",
    "DeleteRetweet",
    "BookmarkAdd",
    "BookmarkDelete",
    "BookmarkTimeline",
    "hideReplyItemMutation",
    "unhideReplyMutation",
    "hiddenRepliesModeratedTimelineQuery",
    "Favoriters",
    "Retweeters",
    "draftPostsQuery",
    "HomeTimeline",
    "HomeLatestTimelineQuery",
    "SearchByRawQuery",
    "exploreTrendsQuery",
    "NotificationsTimeline",
    "fetchNotificationBadgeCountsQuery",
    "ListCreate",
    "ListDelete",
    "ListMemberAdd",
    "setListMembershipRemoveMutation",
    "listMembersQuery",
    "ListTimeline",
    "exploreLiveQuery",
    "cashtagTypeaheadQuery",
    "blockedAccountsQuery",
    "mutedAccountsQuery",
    "ExploreNewsFeed",
    "electionsHubQuery",
    "grokCategoryTopicsQuery",
    "GrokCategoryTopics",
    "grokSettingsQuery",
    "moneyAccessGateQuery",
    "dropsListQuery",
    "creatorSubscriptionsManageQuery",
    "PremiumHubQuery",
    "UserSessionsList",
    "pinTweetMutation",
    "unpinTweetMutation",
  ];
  return {
    generatedAt: new Date().toISOString(),
    origin: "https://x.com",
    build: "arena-test",
    entry: null,
    graphql: {
      endpoint: "https://api.x.com/graphql",
      operations: ops.map((name) => ({
        name,
        id: `id_${name}`,
        kind:
          name.endsWith("Mutation") ||
          name.startsWith("Create") ||
          name.startsWith("Delete") ||
          name.startsWith("Bookmark") ||
          name === "ListCreate" ||
          name === "ListDelete" ||
          name === "ListMemberAdd" ||
          name === "FavoriteTweet" ||
          name === "UnfavoriteTweet"
            ? "mutation"
            : "query",
        url: `https://api.x.com/graphql/id_${name}/${name}`,
        chunk: "assets/test.js",
        metadata: {
          forcePost: false,
          keepalive: false,
          asLoggedInAccount: false,
          getSendVariables: false,
          headers: {},
        },
        request: { method: "GET", url: "", headers: [] },
      })),
    },
    rest: [],
  };
}

describe("ArenaGroupGuard & wrapGuardedTransport", () => {
  test("allows group members and owned artifacts; hard-blocks external targets before transport", async () => {
    const guard = new ArenaGroupGuard();
    guard.registerMember("1001", "platfurm_");
    guard.registerMember("1002", "wikifigures");
    guard.registerOwnedTweet("55555");

    const seen: TransportRequest[] = [];
    const rawTransport: TwitterTransport = {
      isAuthenticated: true,
      async request(req) {
        seen.push(req);
        return { ok: true, status: 200, url: req.url, headers: {}, text: "", json: { ok: true } };
      },
    };
    const guarded = wrapGuardedTransport(rawTransport, guard);

    // Allowed member interaction
    await guarded.request({
      method: "POST",
      url: "https://api.x.com/1.1/mutes/users/create.json",
      formFields: { user_id: "1002" },
    });
    expect(seen).toHaveLength(1);

    // Allowed owned tweet reply
    await guarded.request({
      method: "POST",
      url: "https://api.x.com/graphql/abc/CreateTweet",
      body: JSON.stringify({ variables: { reply: { in_reply_to_tweet_id: "55555" } } }),
    });
    expect(seen).toHaveLength(2);

    // Blocked external user
    await expect(
      guarded.request({
        method: "POST",
        url: "https://api.x.com/1.1/friendships/create.json",
        formFields: { user_id: "999999999" },
      }),
    ).rejects.toBeInstanceOf(ArenaSafetyError);
    expect(seen).toHaveLength(2);

    // Blocked external tweet
    await expect(
      guarded.request({
        method: "POST",
        url: "https://api.x.com/graphql/abc/FavoriteTweet",
        body: JSON.stringify({ variables: { tweet_id: "888888888" } }),
      }),
    ).rejects.toBeInstanceOf(ArenaSafetyError);
    expect(seen).toHaveLength(2);
  });
});

describe("FlightRecorder & redaction", () => {
  test("redacts headers, sensitive body keys, and emails, and round-trips to disk", () => {
    const dir = mkdtempSync(join(tmpdir(), "arena-rec-"));
    try {
      const h = redactHeaders({
        Authorization: "Bearer secret",
        Cookie: "auth_token=abc; ct0=def",
        "x-csrf-token": "csrf123",
        "content-type": "application/json",
      });
      expect(h.authorization).toBe("[REDACTED]");
      expect(h.cookie).toBe("[REDACTED]");
      expect(h["x-csrf-token"]).toBe("[REDACTED]");
      expect(h["content-type"]).toBe("application/json");

      const v = redactValue({
        password: "pw",
        note: "contact alice@example.com now",
        nested: { auth_token: "xyz", safe: 42 },
      }) as Record<string, unknown>;
      expect(v.password).toBe("[REDACTED]");
      expect(v.note).toBe("contact [REDACTED_EMAIL] now");
      expect((v.nested as Record<string, unknown>).auth_token).toBe("[REDACTED]");
      expect((v.nested as Record<string, unknown>).safe).toBe(42);

      const recorder = new FlightRecorder({ capturesDir: dir });
      recorder.setScenario("S1:test");
      recorder.record(
        "A",
        {
          method: "GET",
          url: "https://api.x.com/graphql/qid/UserByScreenName?variables=%7B%22screen_name%22%3A%22platfurm_%22%7D",
          headers: { authorization: "Bearer secret" },
        },
        {
          ok: true,
          status: 200,
          url: "https://api.x.com/graphql/qid/UserByScreenName",
          headers: { "set-cookie": "ct0=abc" },
          text: "",
          json: { data: { user: { __typename: "User", rest_id: "1001" } } },
        },
        12,
      );

      const loaded = loadRecordedExchanges(dir);
      expect(loaded).toHaveLength(1);
      expect(loaded[0]?.kind).toBe("graphql");
      expect(loaded[0]?.key).toBe("UserByScreenName");
      expect(loaded[0]?.requestHeaders.authorization).toBe("[REDACTED]");
      expect(loaded[0]?.responseHeaders["set-cookie"]).toBe("[REDACTED]");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("schema inference, module augmentation codegen & drift detection", () => {
  test("infers __typename discriminated unions, optionality, enums, and parses cleanly with zero any", () => {
    const baseExchanges = [
      {
        id: 1,
        scenario: "S2",
        actor: "A",
        kind: "graphql" as const,
        key: "TweetResultByRestId",
        method: "GET",
        url: "https://api.x.com/graphql/id/TweetResultByRestId",
        requestHeaders: {},
        requestVariables: { restId: "1", withFocalTweet: true },
        status: 200,
        ok: true,
        responseHeaders: {},
        responseBody: {
          data: {
            result: { __typename: "Tweet", rest_id: "1", mode: "Normal" },
          },
        },
        errorCodes: [],
        durationMs: 5,
        capturedAt: new Date().toISOString(),
      },
      {
        id: 2,
        scenario: "S2",
        actor: "B",
        kind: "graphql" as const,
        key: "TweetResultByRestId",
        method: "GET",
        url: "https://api.x.com/graphql/id/TweetResultByRestId",
        requestHeaders: {},
        requestVariables: { restId: "2", withFocalTweet: false },
        status: 200,
        ok: true,
        responseHeaders: {},
        responseBody: {
          data: {
            result: { __typename: "TweetTombstone", text: "Deleted", extra: true },
          },
        },
        errorCodes: [],
        durationMs: 6,
        capturedAt: new Date().toISOString(),
      },
    ];

    const corpus = inferCorpusFromCaptures(baseExchanges);
    const code = generateInferredTypes({ corpus });
    expect(code).toContain('declare module "@drktgh/twitter"');
    expect(code).toContain("TwitterGraphQLRegistry");
    expect(code).toContain('"Tweet"');
    expect(code).toContain('"TweetTombstone"');
    expect(code).not.toMatch(/:\s*any\b|\bas\s+any\b/);
    const parsed = parseSync("x-api-types.d.ts", code, { sourceType: "module" });
    expect(parsed.errors).toHaveLength(0);

    const first = baseExchanges[0];
    if (!first) throw new Error("missing base exchange");
    const nextCorpus = inferCorpusFromCaptures([
      ...baseExchanges,
      {
        ...first,
        id: 3,
        key: "BrandNewOp",
        responseBody: { data: { ok: true } },
        errorCodes: [433],
      },
    ]);
    const drift = detectSchemaDrift(corpus, nextCorpus);
    expect(drift.summary.addedEndpoints).toBe(1);
    const md = formatDriftReport(drift);
    expect(md).toContain("BrandNewOp");
  });
});

describe("runArena (4 mock free accounts)", () => {
  test("executes S1–S7, skips paid steps cleanly, runs cleanup, and records captures", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arena-run-"));
    let createdTweetSeq = 1000;
    const makeMockTransport = (
      slotId: string,
      handle: string,
      isProtected = false,
    ): TwitterTransport => ({
      isAuthenticated: true,
      async request(req) {
        if (req.url.includes("viewerQuery")) {
          return {
            ok: true,
            status: 200,
            url: req.url,
            headers: {},
            text: "",
            json: {
              data: {
                viewer_v2: {
                  claims: [],
                  user_results: {
                    result: {
                      rest_id: slotId,
                      core: { screen_name: handle },
                      privacy: { protected: isProtected },
                    },
                  },
                },
              },
            },
          };
        }
        if (req.url.includes("UserByScreenName")) {
          const u = new URL(req.url);
          const v = JSON.parse(u.searchParams.get("variables") ?? "{}") as { screen_name?: string };
          const idMap: Record<string, string> = {
            platfurm_: "101",
            wikifigures: "102",
            drktgh: "103",
            dorktigaah: "104",
          };
          const sn = v.screen_name ?? handle;
          return {
            ok: true,
            status: 200,
            url: req.url,
            headers: {},
            text: "",
            json: {
              data: {
                user: { result: { rest_id: idMap[sn] ?? slotId, core: { screen_name: sn } } },
              },
            },
          };
        }
        if (req.url.includes("CreateTweet")) {
          createdTweetSeq += 1;
          const id = String(createdTweetSeq);
          return {
            ok: true,
            status: 200,
            url: req.url,
            headers: {},
            text: "",
            json: {
              data: {
                create_tweet: {
                  tweet_results: { result: { rest_id: id, legacy: { full_text: "ok" } } },
                },
              },
            },
          };
        }
        if (req.url.includes("ListCreate")) {
          return {
            ok: true,
            status: 200,
            url: req.url,
            headers: {},
            text: "",
            json: { data: { list: { id_str: "7001", name: "arena" } } },
          };
        }
        if (req.url.includes("media/upload")) {
          return {
            ok: true,
            status: 200,
            url: req.url,
            headers: {},
            text: "",
            json: { media_id_string: "9001" },
          };
        }
        return {
          ok: true,
          status: 200,
          url: req.url,
          headers: {},
          text: "",
          json: { data: {} },
        };
      },
    });

    try {
      const report = await runArena({
        arenaDir: dir,
        pacingMs: 0,
        freeAccountsOnly: true,
        catalog: makeArenaMockCatalog(),
        scenarios: ARENA_SCENARIOS.filter((s) => ["S1", "S2", "S3", "S4", "S7"].includes(s.id)),
        accounts: [
          { slot: "A", username: "platfurm_", transport: makeMockTransport("101", "platfurm_") },
          {
            slot: "B",
            username: "wikifigures",
            transport: makeMockTransport("102", "wikifigures"),
          },
          { slot: "C", username: "drktgh", transport: makeMockTransport("103", "drktgh", true) },
          { slot: "D", username: "dorktigaah", transport: makeMockTransport("104", "dorktigaah") },
        ],
      });

      expect(report.accounts.find((a) => a.slot === "C")?.isProtected).toBe(true);
      expect(report.accounts.find((a) => a.slot === "A")?.isProtected).toBe(false);

      const s3 = report.scenarios.find((s) => s.id === "S3");
      expect(s3?.steps.find((st) => st.step === "private-account-protected-clash")?.status).toBe(
        "passed",
      );

      const s2 = report.scenarios.find((s) => s.id === "S2");
      const paidSteps =
        s2?.steps.filter((st) => st.status === "skipped_requires_subscription") ?? [];
      expect(paidSteps.length).toBeGreaterThanOrEqual(3);
      const failures = report.scenarios.flatMap((sc) =>
        sc.steps
          .filter((st) => st.status === "failed")
          .map((st) => `${sc.id}/${st.step}: ${st.error}`),
      );
      expect(failures).toEqual([]);
      expect(report.summary.failed).toBe(0);
      expect(report.totalExchanges).toBeGreaterThan(10);
      for (const sc of report.scenarios) {
        expect(sc.cleanupErrors).toEqual([]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
