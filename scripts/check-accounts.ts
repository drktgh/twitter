import { existsSync, mkdirSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { dirname, join, resolve } from "node:path";
import { loadArenaEnvConfig, type ArenaAccountConfig } from "../src/arena/index.ts";
import { TwitterClient } from "../src/client.ts";
import { createSharedVirtualTransport } from "../src/runtime/session.ts";

function getFlag(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  const val = idx >= 0 ? process.argv[idx + 1] : undefined;
  return val && !val.startsWith("--") ? val : undefined;
}

const hasFlag = (flag: string): boolean => process.argv.includes(flag);
const sleep = (ms: number): Promise<void> =>
  ms <= 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms));

function parseSlots(): Set<string> | null {
  const idx = process.argv.indexOf("--slots");
  if (idx < 0) return null;
  const collected: string[] = [];
  for (let i = idx + 1; i < process.argv.length; i += 1) {
    const tok = process.argv[i];
    if (!tok || tok.startsWith("--")) break;
    for (const part of tok.split(",")) {
      const cleaned = part.trim().toUpperCase();
      if (cleaned) collected.push(cleaned);
    }
  }
  return collected.length > 0 ? new Set(collected) : null;
}

const envPath = getFlag("--env") ?? ".env";
const useSession = hasFlag("--session");
const noSave = hasFlag("--no-save");
const freshBridge = hasFlag("--fresh-bridge");

const cfg = loadArenaEnvConfig(envPath);
const slotFilter = parseSlots();
const accounts = slotFilter ? cfg.accounts.filter((a) => slotFilter.has(a.slot)) : cfg.accounts;

if (accounts.length === 0) {
  process.stderr.write(
    `No Arena accounts configured in ${envPath}. Copy .env.example to .env and fill in ARENA_A..D credentials.\n`,
  );
  process.exit(1);
}

const arenaDir = resolve(cfg.arenaDir);
const sharedBridge = freshBridge ? undefined : createSharedVirtualTransport();

interface AccountCheckResult {
  readonly slot: string;
  readonly username: string;
  readonly ok: boolean;
  readonly authMode: string;
  readonly userId: string | null;
  readonly screenName: string | null;
  readonly protectedAccount: boolean;
  readonly premium: boolean;
  readonly suspended: boolean;
  readonly restricted: boolean;
  readonly loginMs: number;
  readonly viewerMs: number;
  readonly totalMs: number;
  readonly error?: string;
}

async function checkAccount(acc: ArenaAccountConfig): Promise<AccountCheckResult> {
  const started = performance.now();
  const sessionFile = join(arenaDir, `${acc.slot.toLowerCase()}.session.json`);
  const useSessionFile = useSession && existsSync(sessionFile);
  const useCookie = useSession && !useSessionFile && Boolean(acc.authToken);
  const authMode = useSessionFile
    ? "session"
    : useCookie
      ? "cookie"
      : acc.password
        ? "password"
        : "none";

  const client = new TwitterClient({
    cacheDir: ".cache",
    ...(sharedBridge ? { virtualTransport: sharedBridge } : {}),
  });

  try {
    if (authMode === "none") {
      throw new Error(
        useSession
          ? "No session file, authToken, or password configured"
          : "No password configured (pass --session to allow saved session or authToken)",
      );
    }

    const loginStart = performance.now();
    const loginRes = useSessionFile
      ? await client.login({ sessionPath: sessionFile })
      : useCookie && acc.authToken
        ? await client.login({
            authToken: acc.authToken,
            ...(acc.ct0 ? { ct0: acc.ct0 } : {}),
          })
        : await client.login({
            username: acc.username,
            password: acc.password ?? "",
            ...(process.stdin.isTTY
              ? {
                  onChallenge: async (challenge) => {
                    const rl = createInterface({ input: process.stdin, output: process.stdout });
                    try {
                      const prompt = challenge.prompt ?? `Complete ${challenge.kind} challenge`;
                      const answer = await rl.question(
                        `[CHALLENGE] ${acc.slot} @${acc.username} (${challenge.kind}): ${prompt}\nEnter code (or press Enter to skip): `,
                      );
                      const trimmed = answer.trim();
                      return trimmed.length > 0 ? trimmed : null;
                    } finally {
                      rl.close();
                    }
                  },
                }
              : {}),
          });
    const loginMs = Math.round(performance.now() - loginStart);

    if (!loginRes.ok || !loginRes.isAuthenticated) {
      throw new Error(
        `Login did not authenticate (mode=${loginRes.mode}, csrf=${loginRes.hasCsrfToken})`,
      );
    }

    const viewerStart = performance.now();
    const standing = await client.authority.viewer();
    const viewerMs = Math.round(performance.now() - viewerStart);

    const healthy = Boolean(standing.userId) && !standing.isSuspended;
    if (healthy && !useSessionFile && !noSave) {
      mkdirSync(dirname(sessionFile), { recursive: true, mode: 0o700 });
      await client.saveSession(sessionFile);
    }
    return {
      slot: acc.slot,
      username: acc.username,
      ok: healthy,
      authMode,
      userId: standing.userId,
      screenName: standing.screenName,
      protectedAccount: standing.isProtected,
      premium: standing.entitlements.isAnyPremiumSubscriber,
      suspended: standing.isSuspended,
      restricted: standing.isRestrictedSession,
      loginMs,
      viewerMs,
      totalMs: Math.round(performance.now() - started),
      ...(standing.isSuspended ? { error: "Account is suspended" } : {}),
      ...(!standing.userId ? { error: "viewerQuery returned empty userId" } : {}),
    };
  } catch (err) {
    return {
      slot: acc.slot,
      username: acc.username,
      ok: false,
      authMode,
      userId: null,
      screenName: null,
      protectedAccount: false,
      premium: false,
      suspended: false,
      restricted: false,
      loginMs: 0,
      viewerMs: 0,
      totalMs: Math.round(performance.now() - started),
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}

const isPasswordCheck = (acc: ArenaAccountConfig): boolean => {
  if (!useSession) return Boolean(acc.password);
  const sessionFile = join(arenaDir, `${acc.slot.toLowerCase()}.session.json`);
  return !existsSync(sessionFile) && !acc.authToken && Boolean(acc.password);
};

const totalStart = performance.now();
const results: AccountCheckResult[] = [];

try {
  // Boot first account to warm shared bridge caches, then run non-password checks in parallel
  // while keeping password logins paced.
  const [first, ...rest] = accounts;
  if (first) {
    results.push(await checkAccount(first));
    if (isPasswordCheck(first) && rest.some(isPasswordCheck)) {
      await sleep(3_000);
    }
  }
  const fastRest = rest.filter((acc) => !isPasswordCheck(acc));
  const passwordRest = rest.filter((acc) => isPasswordCheck(acc));
  if (fastRest.length > 0) {
    results.push(...(await Promise.all(fastRest.map((acc) => checkAccount(acc)))));
  }
  for (let i = 0; i < passwordRest.length; i += 1) {
    const acc = passwordRest[i];
    if (!acc) continue;
    results.push(await checkAccount(acc));
    if (i < passwordRest.length - 1) {
      await sleep(3_000);
    }
  }
} finally {
  sharedBridge?.dispose();
}

const slotOrder = new Map(accounts.map((a, i) => [a.slot, i]));
results.sort(
  (a, b) =>
    (slotOrder.get(a.slot as ArenaAccountConfig["slot"]) ?? 99) -
    (slotOrder.get(b.slot as ArenaAccountConfig["slot"]) ?? 99),
);

let passed = 0;
let failed = 0;
for (const r of results) {
  if (r.ok) {
    passed += 1;
    const flags = [
      r.protectedAccount ? "protected" : "public",
      r.premium ? "premium" : "free",
      ...(r.restricted ? ["restricted"] : []),
    ].join(", ");
    process.stdout.write(
      `[OK]   ${r.slot} @${r.screenName ?? r.username} (id=${r.userId}, ${r.authMode}, ${flags}) login=${r.loginMs}ms viewer=${r.viewerMs}ms total=${r.totalMs}ms\n`,
    );
  } else {
    failed += 1;
    process.stdout.write(
      `[FAIL] ${r.slot} @${r.username} (${r.authMode}, total=${r.totalMs}ms): ${r.error ?? "unknown error"}\n`,
    );
  }
}

const totalMs = Math.round(performance.now() - totalStart);
process.stdout.write(
  `\nChecked ${results.length} account(s) in ${totalMs}ms: ${passed} ok, ${failed} failed.\n`,
);
if (failed > 0) {
  process.exitCode = 1;
}
