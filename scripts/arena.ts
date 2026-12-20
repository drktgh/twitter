import { ARENA_SCENARIOS, loadArenaEnvConfig, runArena } from "../src/arena/index.ts";

function getFlag(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  const val = idx >= 0 ? process.argv[idx + 1] : undefined;
  return val && !val.startsWith("--") ? val : undefined;
}

const hasFlag = (flag: string): boolean => process.argv.includes(flag);

const envPath = getFlag("--env") ?? ".env";
const suiteArg = getFlag("--suite");
const readOnly = hasFlag("--read-only");
const dryRun = hasFlag("--dry-run");

const cfg = loadArenaEnvConfig(envPath);
if (cfg.accounts.length === 0) {
  process.stderr.write(
    "No Arena accounts configured. Copy .env.example to .env and fill in ARENA_A..D credentials.\n",
  );
  process.exit(1);
}

const report = await runArena({
  accounts: cfg.accounts,
  scenarios: ARENA_SCENARIOS,
  ...(suiteArg ? { suiteFilter: suiteArg.split(",").map((s) => s.trim()).filter(Boolean) } : {}),
  arenaDir: cfg.arenaDir,
  pacingMs: cfg.pacingMs,
  freeAccountsOnly: cfg.freeAccountsOnly,
  readOnly,
  dryRun,
});

process.stdout.write(
  `Arena complete: ${report.summary.passed} passed, ${report.summary.failed} failed, ${report.summary.skipped} skipped (${report.totalExchanges} exchanges captured)\n`,
);
for (const scenario of report.scenarios) {
  for (const step of scenario.steps) {
    if (step.status === "failed") {
      process.stdout.write(
        `  [FAIL] ${scenario.id}/${step.step}: ${step.error ?? "unknown error"}\n`,
      );
    }
  }
  for (const err of scenario.cleanupErrors) {
    process.stdout.write(`  [CLEANUP_ERR] ${scenario.id}: ${err}\n`);
  }
}

if (report.summary.failed > 0) {
  process.exitCode = 1;
}
