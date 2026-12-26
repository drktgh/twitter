#!/usr/bin/env bun
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { CatalogIndex, discoverCatalog, loadCatalogFile } from "../discovery/catalog/index.ts";
import { loadFeatureFlagsFile } from "../discovery/feature-flags.ts";
import { loadLatestRuntimeDiscoveryCache } from "../runtime/adaptive/index.ts";

const DEFAULT_CACHE_DIR = ".cache";
const DEFAULT_TTL_HOURS = 24;

function getFlag(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx < 0) return undefined;
  const val = args[idx + 1];
  return val && !val.startsWith("--") ? val : undefined;
}

function hasFlag(args: readonly string[], flag: string): boolean {
  return args.includes(flag);
}

function getFirstPositional(args: readonly string[], valueFlags: ReadonlySet<string>): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg) continue;
    if (valueFlags.has(arg)) {
      i += 1;
      continue;
    }
    if (arg.startsWith("--")) continue;
    return arg;
  }
  return undefined;
}

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "unknown";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ${sec % 60}s`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr}h ${min % 60}m`;
  const days = Math.floor(hr / 24);
  return `${days}d ${hr % 24}h`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function printHelp(): void {
  process.stdout.write(`@drktgh/twitter CLI

Usage:
  bun run twitter <command> [options]

Commands:
  catalog status [--cache-dir <dir>] [--ttl-hours <h>] [--json]
      Inspect local catalog, feature flags, and runtime discovery cache (offline, instant).

  catalog refresh [--cache-dir <dir>] [--force] [--json]
      Refresh or warm the local API catalog from x.com bundles.

  catalog find <query> [--cache-dir <dir>] [--limit <n>] [--json]
      Search cached GraphQL operations and REST endpoints by substring.

  catalog show <opName> [--cache-dir <dir>] [--json]
      Show operation ID, HTTP method, URL, required arguments, and provider keys.

  check [--slots A,B,C,D] [--timing] [--env <path>] [--session] [--no-save]
      Run arena account health checks (sets DEBUG_TIMING=1 when --timing is passed).
`);
}

function runCatalogStatus(args: readonly string[]): number {
  const cacheDir = resolve(getFlag(args, "--cache-dir") ?? DEFAULT_CACHE_DIR);
  const ttlHours = Number(getFlag(args, "--ttl-hours") ?? DEFAULT_TTL_HOURS);
  const ttlMs = (Number.isFinite(ttlHours) && ttlHours > 0 ? ttlHours : DEFAULT_TTL_HOURS) * 3_600_000;
  const asJson = hasFlag(args, "--json");

  const catalogPath = join(cacheDir, "x-apis.json");
  const flagsPath = join(cacheDir, "x-feature-flags.json");
  const runtimePath = join(cacheDir, "runtime-discovery.json");

  const catalog = loadCatalogFile(catalogPath);
  const flags = loadFeatureFlagsFile(flagsPath);
  const runtime = loadLatestRuntimeDiscoveryCache(cacheDir);

  const now = Date.now();
  const catalogAgeMs = catalog ? now - Date.parse(catalog.generatedAt) : null;
  const catalogFresh =
    catalogAgeMs !== null && Number.isFinite(catalogAgeMs) && catalogAgeMs <= ttlMs;
  const catalogBytes = existsSync(catalogPath) ? statSync(catalogPath).size : 0;

  const runtimeAgeMs = runtime ? now - Date.parse(runtime.updatedAt) : null;
  const runtimeWarm = Boolean(
    runtime?.entryUrl && runtime?.txModuleUrl && runtime?.bearerToken && runtime?.guestActivatePath,
  );

  const summary = {
    cacheDir,
    ttlHours: ttlMs / 3_600_000,
    catalog: catalog
      ? {
          present: true,
          path: catalogPath,
          sizeBytes: catalogBytes,
          generatedAt: catalog.generatedAt,
          ageMs: catalogAgeMs,
          fresh: catalogFresh,
          build: catalog.build,
          entry: catalog.entry,
          graphqlCount: catalog.graphql.operations.length,
          restCount: catalog.rest.length,
        }
      : { present: false, path: catalogPath, fresh: false },
    featureFlags: flags
      ? {
          present: true,
          path: flagsPath,
          total: flags.summary.total,
          defaultCount: flags.summary.default,
          remoteCount: flags.summary.remote,
          bundleUrl: flags.bundleUrl,
        }
      : { present: false, path: flagsPath },
    runtimeDiscovery: runtime
      ? {
          present: true,
          path: runtimePath,
          warm: runtimeWarm,
          updatedAt: runtime.updatedAt,
          ageMs: runtimeAgeMs,
          entryUrl: runtime.entryUrl,
          hasTxModuleUrl: Boolean(runtime.txModuleUrl),
          hasBearerToken: Boolean(runtime.bearerToken),
          hasGuestActivatePath: Boolean(runtime.guestActivatePath),
          hasCastleSdk: Boolean(runtime.castleSdkUrl && runtime.castlePublicKey),
        }
      : { present: false, path: runtimePath, warm: false },
  };

  if (asJson) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    return catalogFresh ? 0 : 1;
  }

  process.stdout.write(`Cache dir: ${cacheDir}\n`);
  if (catalog) {
    const state = catalogFresh ? "FRESH" : "STALE";
    const remaining =
      catalogAgeMs !== null && Number.isFinite(catalogAgeMs)
        ? catalogFresh
          ? `${formatDurationMs(ttlMs - catalogAgeMs)} remaining`
          : `expired by ${formatDurationMs(catalogAgeMs - ttlMs)}`
        : "unknown TTL";
    process.stdout.write(
      `Catalog (x-apis.json):       ${state} | ${catalog.graphql.operations.length} GraphQL, ${catalog.rest.length} REST | ${formatBytes(catalogBytes)} | age ${formatDurationMs(catalogAgeMs ?? -1)} (${remaining})\n`,
    );
    if (catalog.entry) {
      process.stdout.write(`  entry: ${catalog.entry}\n`);
    }
  } else {
    process.stdout.write(`Catalog (x-apis.json):       MISSING (run: bun run twitter catalog refresh)\n`);
  }

  if (flags) {
    process.stdout.write(
      `Feature flags:               OK | total=${flags.summary.total} default=${flags.summary.default} remote=${flags.summary.remote}\n`,
    );
  } else {
    process.stdout.write(`Feature flags:               MISSING\n`);
  }

  if (runtime) {
    process.stdout.write(
      `Runtime discovery:           ${runtimeWarm ? "WARM (lightweight boot ready)" : "PARTIAL"} | age ${formatDurationMs(runtimeAgeMs ?? -1)} | tx=${Boolean(runtime.txModuleUrl)} bearer=${Boolean(runtime.bearerToken)} castle=${Boolean(runtime.castleSdkUrl)}\n`,
    );
    process.stdout.write(`  entry: ${runtime.entryUrl}\n`);
  } else {
    process.stdout.write(`Runtime discovery:           MISSING\n`);
  }

  return catalogFresh ? 0 : 1;
}

async function runCatalogRefresh(args: readonly string[]): Promise<number> {
  const cacheDir = resolve(getFlag(args, "--cache-dir") ?? DEFAULT_CACHE_DIR);
  const force = hasFlag(args, "--force");
  const asJson = hasFlag(args, "--json");
  const catalogPath = join(cacheDir, "x-apis.json");

  const started = performance.now();
  const discovered = await discoverCatalog({
    cacheDir,
    catalogPath,
    refresh: force,
  });
  const elapsedMs = Math.round(performance.now() - started);

  if (asJson) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok: true,
          elapsedMs,
          path: catalogPath,
          generatedAt: discovered.generatedAt,
          entry: discovered.entry,
          graphqlCount: discovered.graphql.operations.length,
          restCount: discovered.rest.length,
        },
        null,
        2,
      )}\n`,
    );
    return 0;
  }

  process.stdout.write(
    `Catalog ready in ${elapsedMs}ms: ${discovered.graphql.operations.length} GraphQL ops, ${discovered.rest.length} REST endpoints (${catalogPath})\n`,
  );
  return 0;
}

function runCatalogFind(args: readonly string[]): number {
  const cacheDir = resolve(getFlag(args, "--cache-dir") ?? DEFAULT_CACHE_DIR);
  const asJson = hasFlag(args, "--json");
  const limitRaw = Number(getFlag(args, "--limit") ?? 25);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.floor(limitRaw) : 25;
  const query = getFirstPositional(args, new Set(["--cache-dir", "--limit"]));

  if (!query) {
    process.stderr.write("Usage: twitter catalog find <query> [--limit <n>] [--json]\n");
    return 2;
  }

  const catalogPath = join(cacheDir, "x-apis.json");
  const catalog = loadCatalogFile(catalogPath);
  if (!catalog) {
    process.stderr.write(`Catalog not found at ${catalogPath}. Run: bun run twitter catalog refresh\n`);
    return 1;
  }

  const needle = query.toLowerCase();
  const gqlMatches = catalog.graphql.operations
    .filter((op) => op.name.toLowerCase().includes(needle) || (op.id ?? "").toLowerCase().includes(needle))
    .slice(0, limit);
  const restMatches = catalog.rest
    .filter((ep) => ep.path.toLowerCase().includes(needle))
    .slice(0, Math.max(0, limit - gqlMatches.length));

  if (asJson) {
    process.stdout.write(
      `${JSON.stringify({ query, graphql: gqlMatches, rest: restMatches }, null, 2)}\n`,
    );
    return 0;
  }

  if (gqlMatches.length === 0 && restMatches.length === 0) {
    process.stdout.write(`No operations matching "${query}".\n`);
    return 1;
  }

  for (const op of gqlMatches) {
    process.stdout.write(
      `[GQL]  ${(op.request.method ?? "GET").padEnd(4)} ${op.name} (id=${op.id ?? "inline"}, kind=${op.kind})\n`,
    );
  }
  for (const ep of restMatches) {
    process.stdout.write(`[REST] ${(ep.request.method ?? "GET").padEnd(4)} ${ep.path}\n`);
  }
  return 0;
}

function runCatalogShow(args: readonly string[]): number {
  const cacheDir = resolve(getFlag(args, "--cache-dir") ?? DEFAULT_CACHE_DIR);
  const asJson = hasFlag(args, "--json");
  const opName = getFirstPositional(args, new Set(["--cache-dir"]));

  if (!opName) {
    process.stderr.write("Usage: twitter catalog show <opName> [--json]\n");
    return 2;
  }

  const catalogPath = join(cacheDir, "x-apis.json");
  const catalog = loadCatalogFile(catalogPath);
  if (!catalog) {
    process.stderr.write(`Catalog not found at ${catalogPath}. Run: bun run twitter catalog refresh\n`);
    return 1;
  }

  const index = new CatalogIndex(catalog, { cacheDir });
  const op = index.getOperation(opName);
  if (!op) {
    process.stderr.write(`GraphQL operation "${opName}" not found in catalog.\n`);
    return 1;
  }

  if (asJson) {
    process.stdout.write(`${JSON.stringify(op, null, 2)}\n`);
    return 0;
  }

  process.stdout.write(`Operation: ${op.name}\n`);
  process.stdout.write(`  id:       ${op.id ?? "(non-persisted)"}\n`);
  process.stdout.write(`  kind:     ${op.kind}\n`);
  process.stdout.write(`  method:   ${op.request.method ?? "GET"}\n`);
  if (op.url) process.stdout.write(`  url:      ${op.url}\n`);
  if (op.requiredArguments && op.requiredArguments.length > 0) {
    process.stdout.write(
      `  args:     ${op.requiredArguments.map((a) => `${a.name}${a.isConditionBoolean ? " (cond)" : ""}`).join(", ")}\n`,
    );
  }
  if (op.providedVariables && op.providedVariables.length > 0) {
    process.stdout.write(`  providers (${op.providedVariables.length}): ${op.providedVariables.slice(0, 8).join(", ")}${op.providedVariables.length > 8 ? ", ..." : ""}\n`);
  }
  return 0;
}

function runCheck(args: readonly string[]): number {
  const timing = hasFlag(args, "--timing");
  const forwarded = args.filter((a) => a !== "--timing");
  const scriptPath = resolve(import.meta.dir, "../../scripts/check-accounts.ts");
  const proc = spawnSync(process.execPath, ["run", scriptPath, ...forwarded], {
    stdio: "inherit",
    env: {
      ...process.env,
      ...(timing ? { DEBUG_TIMING: "1" } : {}),
    },
  });
  return proc.status ?? 1;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const [cmd, sub, ...rest] = argv;

  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
    printHelp();
    return;
  }

  if (cmd === "catalog") {
    if (!sub || sub === "status") {
      process.exitCode = runCatalogStatus(sub ? rest : []);
      return;
    }
    if (sub === "refresh") {
      process.exitCode = await runCatalogRefresh(rest);
      return;
    }
    if (sub === "find" || sub === "search") {
      process.exitCode = runCatalogFind(rest);
      return;
    }
    if (sub === "show" || sub === "inspect") {
      process.exitCode = runCatalogShow(rest);
      return;
    }
    process.stderr.write(`Unknown catalog subcommand: ${sub}\n`);
    printHelp();
    process.exitCode = 2;
    return;
  }

  if (cmd === "check") {
    process.exitCode = runCheck(argv.slice(1));
    return;
  }

  process.stderr.write(`Unknown command: ${cmd}\n`);
  printHelp();
  process.exitCode = 2;
}

await main();
