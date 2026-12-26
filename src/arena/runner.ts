import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { VirtualRpcTransport } from "@drktgh/virtual/transport";
import { TwitterClient } from "../client.ts";
import { createSharedVirtualTransport } from "../runtime/session.ts";
import type { XApiCatalog } from "../discovery/catalog/index.ts";
import { TwitterApiError } from "../errors.ts";
import {
  redactValue,
  resolveLogger,
  serializeError,
  startTimer,
  type LogLevel,
  type TwitterLogger,
} from "../logger.ts";
import type { ViewerStanding } from "../namespaces/authority.ts";
import type { TwitterTransport } from "../types.ts";
import { ArenaGroupGuard, ArenaSafetyError, wrapGuardedTransport } from "./guard.ts";
import { FlightRecorder, wrapRecordingTransport } from "./recorder.ts";

export type ArenaSlot = "A" | "B" | "C" | "D";

export const ARENA_SLOTS: readonly ArenaSlot[] = ["A", "B", "C", "D"];

export interface ArenaAccountConfig {
  readonly slot: ArenaSlot;
  readonly username: string;
  readonly password?: string;
  readonly authToken?: string;
  readonly ct0?: string;
  readonly transport?: TwitterTransport;
}

export interface ArenaEnvConfig {
  readonly accounts: readonly ArenaAccountConfig[];
  readonly arenaDir: string;
  readonly pacingMs: number;
  readonly freeAccountsOnly: boolean;
}

export interface ArenaAccountHandle {
  readonly slot: ArenaSlot;
  readonly username: string;
  readonly userId: string;
  readonly client: TwitterClient;
  readonly standing: ViewerStanding | null;
  readonly isPremium: boolean;
  readonly isProtected: boolean;
}

export interface ArenaContext {
  readonly accounts: Readonly<Partial<Record<ArenaSlot, ArenaAccountHandle>>>;
  readonly privateAccount: ArenaAccountHandle | null;
  readonly publicAccounts: readonly ArenaAccountHandle[];
  readonly guard: ArenaGroupGuard;
  readonly recorder: FlightRecorder;
  readonly freeAccountsOnly: boolean;
  readonly readOnly: boolean;
  readonly dryRun: boolean;
  readonly pacingMs: number;
  readonly state: Record<string, unknown>;
  readonly registerCleanup: (fn: () => Promise<void>) => void;
  readonly pace: () => Promise<void>;
  readonly requireAccount: (slot: ArenaSlot) => ArenaAccountHandle;
}

export type ArenaStepStatus =
  | "passed"
  | "failed"
  | "skipped_requires_subscription"
  | "skipped_read_only"
  | "skipped_dry_run"
  | "skipped_missing_account";

export interface ArenaStep {
  readonly name: string;
  readonly mutates?: boolean;
  readonly requiresPremium?: boolean;
  readonly requiredSlots?: readonly ArenaSlot[];
  readonly run: (ctx: ArenaContext) => Promise<void>;
}

export interface ArenaScenario {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly steps: readonly ArenaStep[];
}

export interface ArenaStepResult {
  readonly scenarioId: string;
  readonly step: string;
  readonly status: ArenaStepStatus;
  readonly durationMs: number;
  readonly error?: string;
  readonly errorCode?: number | null;
}

export interface ArenaScenarioResult {
  readonly id: string;
  readonly name: string;
  readonly steps: readonly ArenaStepResult[];
  readonly cleanupErrors: readonly string[];
}

export interface ArenaRunReport {
  readonly generatedAt: string;
  readonly arenaDir: string;
  readonly accounts: readonly {
    readonly slot: ArenaSlot;
    readonly username: string;
    readonly userId: string;
    readonly isPremium: boolean;
    readonly isProtected: boolean;
  }[];
  readonly loginErrors: readonly {
    readonly slot: ArenaSlot;
    readonly username: string;
    readonly error: string;
  }[];
  readonly scenarios: readonly ArenaScenarioResult[];
  readonly totalExchanges: number;
  readonly summary: {
    readonly passed: number;
    readonly failed: number;
    readonly skipped: number;
  };
}

export interface RunArenaOptions {
  readonly accounts: readonly ArenaAccountConfig[];
  readonly scenarios: readonly ArenaScenario[];
  readonly suiteFilter?: readonly string[];
  readonly arenaDir?: string;
  readonly catalog?: XApiCatalog;
  readonly pacingMs?: number;
  readonly readOnly?: boolean;
  readonly dryRun?: boolean;
  readonly freeAccountsOnly?: boolean;
  /** Optional shared `@drktgh/virtual` bridge transport reused across all live Arena slots. */
  readonly virtualTransport?: VirtualRpcTransport;
  readonly logger?: TwitterLogger;
  readonly logLevel?: LogLevel;
}

function unquoteEnvValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseDotEnvFile(path: string): Record<string, string> {
  const full = resolve(path);
  if (!existsSync(full)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(full, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = unquoteEnvValue(trimmed.slice(eq + 1));
    out[key] = val;
  }
  return out;
}

/** Load Arena configuration from `process.env` overlaid with an optional `.env` file. */
export function loadArenaEnvConfig(envPath = ".env"): ArenaEnvConfig {
  const fileVars = parseDotEnvFile(envPath);
  const get = (key: string): string | undefined => process.env[key] ?? fileVars[key];

  const accounts: ArenaAccountConfig[] = [];
  for (const slot of ARENA_SLOTS) {
    const username = get(`ARENA_${slot}_USERNAME`);
    const password = get(`ARENA_${slot}_PASSWORD`);
    const authToken = get(`ARENA_${slot}_AUTH_TOKEN`);
    const ct0 = get(`ARENA_${slot}_CT0`);
    if (username && username.trim()) {
      accounts.push({
        slot,
        username: username.trim().replace(/^@/, ""),
        ...(password ? { password } : {}),
        ...(authToken ? { authToken } : {}),
        ...(ct0 ? { ct0 } : {}),
      });
    }
  }

  const rawPacing = Number(get("ARENA_PACING_MS") ?? "1500");
  return {
    accounts,
    arenaDir: get("ARENA_DIR") ?? ".arena",
    pacingMs: Number.isFinite(rawPacing) && rawPacing >= 0 ? Math.trunc(rawPacing) : 1500,
    freeAccountsOnly: (get("ARENA_FREE_ACCOUNTS") ?? "true").toLowerCase() !== "false",
  };
}

function sleep(ms: number): Promise<void> {
  return ms <= 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms));
}

/**
 * Execute Arena scenarios across 1–4 accounts with strict group-only guard enforcement,
 * auto-redacting Flight Recorder capture, free-tier gating, organic pacing, and guaranteed cleanup.
 */
export async function runArena(options: RunArenaOptions): Promise<ArenaRunReport> {
  const arenaDir = resolve(options.arenaDir ?? ".arena");
  const capturesDir = join(arenaDir, "captures");
  const pacingMs = Math.max(0, options.pacingMs ?? 1500);
  const readOnly = options.readOnly ?? false;
  const dryRun = options.dryRun ?? false;
  const freeAccountsOnly = options.freeAccountsOnly ?? true;

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const log = resolveLogger(options.logger, options.logLevel, { module: "arena", runId });
  log.info(
    {
      accounts: options.accounts.map((a) => ({ slot: a.slot, username: a.username })),
      pacingMs,
      readOnly,
      dryRun,
      freeAccountsOnly,
    },
    "arena run start",
  );
  const guard = new ArenaGroupGuard();
  const recorder = new FlightRecorder({ capturesDir: dryRun ? null : capturesDir });
  const handles: Partial<Record<ArenaSlot, ArenaAccountHandle>> = {};

  // Pre-register every configured handle before any network call.
  for (const acc of options.accounts) {
    guard.registerMember(null, acc.username);
  }

  const closeClients: TwitterClient[] = [];
  const loginErrors: Array<{
    readonly slot: ArenaSlot;
    readonly username: string;
    readonly error: string;
  }> = [];

  const needsSharedBridge =
    !dryRun && !options.virtualTransport && options.accounts.some((acc) => !acc.transport);
  const sharedBridge: VirtualRpcTransport | undefined =
    options.virtualTransport ?? (needsSharedBridge ? createSharedVirtualTransport() : undefined);
  const ownsSharedBridge = needsSharedBridge && !options.virtualTransport;

  const isPasswordLogin = (acc: ArenaAccountConfig): boolean => {
    if (acc.transport || dryRun) return false;
    const sessionFile = join(arenaDir, `${acc.slot.toLowerCase()}.session.json`);
    return !existsSync(sessionFile) && !acc.authToken && Boolean(acc.password);
  };

  const bootAccount = async (acc: ArenaAccountConfig): Promise<void> => {
    const slotLog = log.child({ slot: acc.slot, username: acc.username });
    const bootElapsed = startTimer();
    slotLog.info("slot boot start");
    let baseClient: TwitterClient;
    const wrapTransport = (t: TwitterTransport): TwitterTransport =>
      wrapGuardedTransport(
        wrapRecordingTransport(t, recorder, acc.slot),
        guard,
        slotLog.child({ module: "guard" }),
      );
    if (acc.transport) {
      baseClient = new TwitterClient({
        transport: acc.transport,
        transportWrapper: wrapTransport,
        logger: slotLog,
        ...(options.catalog ? { catalog: options.catalog } : {}),
      });
    } else {
      baseClient = new TwitterClient({
        cacheDir: ".cache",
        ...(sharedBridge ? { virtualTransport: sharedBridge } : {}),
        transportWrapper: wrapTransport,
        logger: slotLog,
        ...(options.catalog ? { catalog: options.catalog } : {}),
      });
      const sessionFile = join(arenaDir, `${acc.slot.toLowerCase()}.session.json`);
      if (!dryRun) {
        try {
          if (existsSync(sessionFile)) {
            await baseClient.login({ sessionPath: sessionFile });
          } else if (acc.authToken) {
            await baseClient.login({
              authToken: acc.authToken,
              ...(acc.ct0 ? { ct0: acc.ct0 } : {}),
            });
          } else if (acc.password) {
            await baseClient.login({ username: acc.username, password: acc.password });
          }
        } catch (err) {
          slotLog.error(
            { elapsedMs: bootElapsed(), error: serializeError(err) },
            "slot login failed",
          );
          loginErrors.push({
            slot: acc.slot,
            username: acc.username,
            error: String(redactValue(err instanceof Error ? err.message : String(err))),
          });
          await baseClient.close().catch(() => undefined);
          return;
        }
      }
    }
    closeClients.push(baseClient);

    let standing: ViewerStanding | null = null;
    let userId = "";
    let isPremium = false;
    let isProtected = false;

    if (!dryRun) {
      try {
        standing = await baseClient.authority.viewer();
        userId = standing.userId ?? "";
        isPremium = standing.entitlements.isAnyPremiumSubscriber;
        isProtected = standing.isProtected;
      } catch (viewerErr) {
        // Fallback to users.getByUsername if viewerQuery fails in limited fixtures.
        try {
          const u = await baseClient.users.getByUsername(acc.username);
          userId = u?.id ?? "";
          isProtected = u?.protected === true;
        } catch {
          userId = "";
        }
        if (!userId && !acc.transport) {
          loginErrors.push({
            slot: acc.slot,
            username: acc.username,
            error:
              viewerErr instanceof Error
                ? `viewer verification failed: ${viewerErr.message}`
                : `viewer verification failed: ${String(viewerErr)}`,
          });
          await baseClient.close().catch(() => undefined);
          return;
        }
      }
      if (!acc.transport && userId && !standing?.isSuspended) {
        const sessionFile = join(arenaDir, `${acc.slot.toLowerCase()}.session.json`);
        if (!existsSync(sessionFile)) {
          mkdirSync(dirname(sessionFile), { recursive: true, mode: 0o700 });
          await baseClient.saveSession(sessionFile);
        }
      }
    }

    if (userId) {
      guard.registerMember(userId, acc.username);
    }

    handles[acc.slot] = {
      slot: acc.slot,
      username: acc.username,
      userId,
      client: baseClient,
      standing,
      isPremium,
      isProtected,
    };
  };

  try {
    // Boot the first account to warm the shared bridge's V8 bytecode cache,
    // SharedImmutableCache, TLS/H2 pool, and runtime-discovery.json, then boot
    // remaining non-password accounts concurrently while keeping password logins paced.
    const [firstAccount, ...restAccounts] = options.accounts;
    if (firstAccount) {
      await bootAccount(firstAccount);
      if (isPasswordLogin(firstAccount) && restAccounts.some(isPasswordLogin)) {
        await sleep(3_000);
      }
    }
    const fastRest = restAccounts.filter((acc) => !isPasswordLogin(acc));
    const passwordRest = restAccounts.filter((acc) => isPasswordLogin(acc));
    if (fastRest.length > 0) {
      await Promise.all(fastRest.map((acc) => bootAccount(acc)));
    }
    for (let i = 0; i < passwordRest.length; i += 1) {
      const acc = passwordRest[i];
      if (!acc) continue;
      await bootAccount(acc);
      if (i < passwordRest.length - 1) {
        await sleep(3_000);
      }
    }

    const allHandles = Object.values(handles).filter((h): h is ArenaAccountHandle => Boolean(h));
    const privateAccount = allHandles.find((h) => h.isProtected) ?? null;
    const publicAccounts = allHandles.filter((h) => !h.isProtected);

    const filterSet =
      options.suiteFilter && options.suiteFilter.length > 0
        ? new Set(options.suiteFilter.map((s) => s.toUpperCase()))
        : null;
    const selected = options.scenarios.filter(
      (s) => !filterSet || filterSet.has(s.id.toUpperCase()) || filterSet.has(s.name.toUpperCase()),
    );

    const scenarioResults: ArenaScenarioResult[] = [];
    let passed = 0;
    let failed = 0;
    let skipped = 0;

    for (const scenario of selected) {
      recorder.setScenario(`${scenario.id}:${scenario.name}`);
      const cleanups: Array<() => Promise<void>> = [];
      const cleanupErrors: string[] = [];
      const stepResults: ArenaStepResult[] = [];
      const state: Record<string, unknown> = {};

      const ctx: ArenaContext = {
        accounts: handles,
        privateAccount,
        publicAccounts,
        guard,
        recorder,
        freeAccountsOnly,
        readOnly,
        dryRun,
        pacingMs,
        state,
        registerCleanup: (fn) => cleanups.push(fn),
        pace: () => sleep(dryRun ? 0 : pacingMs),
        requireAccount: (slot) => {
          const handle = handles[slot];
          if (!handle) throw new ArenaSafetyError("slot", slot, `Missing account for slot ${slot}`);
          return handle;
        },
      };

      try {
        for (const step of scenario.steps) {
          const started = performance.now();
          const hasMissingSlot = (step.requiredSlots ?? []).some((slot) => !handles[slot]);
          if (hasMissingSlot) {
            skipped += 1;
            stepResults.push({
              scenarioId: scenario.id,
              step: step.name,
              status: "skipped_missing_account",
              durationMs: 0,
            });
            continue;
          }
          if (
            step.requiresPremium &&
            (freeAccountsOnly || !Object.values(handles).some((h) => h?.isPremium))
          ) {
            skipped += 1;
            stepResults.push({
              scenarioId: scenario.id,
              step: step.name,
              status: "skipped_requires_subscription",
              durationMs: 0,
            });
            continue;
          }
          if (readOnly && step.mutates) {
            skipped += 1;
            stepResults.push({
              scenarioId: scenario.id,
              step: step.name,
              status: "skipped_read_only",
              durationMs: 0,
            });
            continue;
          }
          if (dryRun) {
            skipped += 1;
            stepResults.push({
              scenarioId: scenario.id,
              step: step.name,
              status: "skipped_dry_run",
              durationMs: 0,
            });
            continue;
          }

          try {
            await step.run(ctx);
            passed += 1;
            stepResults.push({
              scenarioId: scenario.id,
              step: step.name,
              status: "passed",
              durationMs: Math.round(performance.now() - started),
            });
            if (step.mutates) await ctx.pace();
          } catch (err) {
            failed += 1;
            stepResults.push({
              scenarioId: scenario.id,
              step: step.name,
              status: "failed",
              durationMs: Math.round(performance.now() - started),
              error: String(redactValue(err instanceof Error ? err.message : String(err))),
              errorCode: err instanceof TwitterApiError ? err.primaryCode : null,
            });
          }
        }
      } finally {
        for (const fn of cleanups.reverse()) {
          try {
            await fn();
          } catch (err) {
            cleanupErrors.push(err instanceof Error ? err.message : String(err));
          }
        }
      }

      scenarioResults.push({
        id: scenario.id,
        name: scenario.name,
        steps: stepResults,
        cleanupErrors,
      });
    }

    const report: ArenaRunReport = {
      generatedAt: new Date().toISOString(),
      arenaDir,
      accounts: allHandles.map((h) => ({
        slot: h.slot,
        username: h.username,
        userId: h.userId,
        isPremium: h.isPremium,
        isProtected: h.isProtected,
      })),
      loginErrors,
      scenarios: scenarioResults,
      totalExchanges: recorder.exchanges.length,
      summary: { passed, failed, skipped },
    };

    if (!dryRun) {
      const reportPath = join(arenaDir, "last-report.json");
      mkdirSync(dirname(reportPath), { recursive: true, mode: 0o700 });
      const tmpPath = `${reportPath}.${process.pid}.${Date.now()}.tmp`;
      writeFileSync(tmpPath, JSON.stringify(report, null, 2), { mode: 0o600 });
      renameSync(tmpPath, reportPath);
    }
    return report;
  } finally {
    await Promise.allSettled(closeClients.map((client) => client.close()));
    if (ownsSharedBridge) {
      sharedBridge?.dispose?.();
    }
  }
}
