import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface RuntimeDiscoveryCacheEntry {
  readonly entryUrl: string;
  readonly txModuleUrl?: string;
  readonly bearerToken?: string;
  readonly guestActivatePath?: string;
  readonly castleSdkUrl?: string;
  readonly castlePublicKey?: string;
  readonly jfVersion?: string;
  readonly updatedAt: string;
}

function parseRuntimeDiscoveryCache(cacheDir: string): RuntimeDiscoveryCacheEntry | null {
  const filePath = join(resolve(cacheDir), "runtime-discovery.json");
  if (!existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(
      readFileSync(filePath, "utf8"),
    ) as Partial<RuntimeDiscoveryCacheEntry>;
    if (!parsed || typeof parsed.entryUrl !== "string" || parsed.entryUrl.length === 0) {
      return null;
    }
    return {
      entryUrl: parsed.entryUrl,
      ...(typeof parsed.txModuleUrl === "string" ? { txModuleUrl: parsed.txModuleUrl } : {}),
      ...(typeof parsed.bearerToken === "string" ? { bearerToken: parsed.bearerToken } : {}),
      ...(typeof parsed.guestActivatePath === "string"
        ? { guestActivatePath: parsed.guestActivatePath }
        : {}),
      ...(typeof parsed.castleSdkUrl === "string" ? { castleSdkUrl: parsed.castleSdkUrl } : {}),
      ...(typeof parsed.castlePublicKey === "string"
        ? { castlePublicKey: parsed.castlePublicKey }
        : {}),
      ...(typeof parsed.jfVersion === "string" ? { jfVersion: parsed.jfVersion } : {}),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Load the latest cached runtime discovery entry regardless of `entryUrl`. */
export function loadLatestRuntimeDiscoveryCache(
  cacheDir: string,
): RuntimeDiscoveryCacheEntry | null {
  return parseRuntimeDiscoveryCache(cacheDir);
}

/** Load cached runtime discovery URLs only when `entryUrl` matches the live build hash. */
export function loadRuntimeDiscoveryCache(
  cacheDir: string,
  entryUrl: string,
): RuntimeDiscoveryCacheEntry | null {
  const parsed = parseRuntimeDiscoveryCache(cacheDir);
  if (!parsed || parsed.entryUrl !== entryUrl) return null;
  return parsed;
}

/** Persist or merge discovered runtime URLs keyed by the current `entryUrl` build hash. */
export function saveRuntimeDiscoveryCache(
  cacheDir: string,
  patch: Omit<RuntimeDiscoveryCacheEntry, "updatedAt">,
): void {
  const filePath = join(resolve(cacheDir), "runtime-discovery.json");
  const prev = loadRuntimeDiscoveryCache(cacheDir, patch.entryUrl);
  const next: RuntimeDiscoveryCacheEntry = {
    ...prev,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(next, null, 2));
  } catch {
    // Non-fatal cache write failure
  }
}
