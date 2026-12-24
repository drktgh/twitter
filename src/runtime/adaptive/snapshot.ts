import type { NetworkLogEntry, VirtualSession } from "@drktgh/virtual";

export interface SnapshotGrepHit {
  readonly url: string;
  readonly match: string;
  readonly captures: readonly string[];
  readonly entry: NetworkLogEntry;
}

/**
 * Single-fetch in-memory snapshot of `session.network.log()`.
 * Eliminates repeated multi-MB IPC log transfers across `tx-id`, `castle`, and `session` boot.
 */
export interface NetworkLogSnapshot {
  readonly entries: readonly NetworkLogEntry[];
  readonly byUrl: ReadonlyMap<string, string>;
  readonly maxSeq: number;
  grep(pattern: RegExp | string): Promise<readonly SnapshotGrepHit[]>;
  findScript(pattern: RegExp | string): Promise<NetworkLogEntry | null>;
}

function toRegExp(pattern: RegExp | string): RegExp {
  return typeof pattern === "string" ? new RegExp(pattern) : pattern;
}

function buildNetworkSnapshot(
  session: VirtualSession,
  entries: readonly NetworkLogEntry[],
): NetworkLogSnapshot {
  const byUrl = new Map<string, string>();
  let maxSeq = 0;
  for (const e of entries) {
    if (typeof e.seq === "number" && e.seq > maxSeq) {
      maxSeq = e.seq;
    }
    if (e.url && typeof e.responseBody === "string") {
      byUrl.set(e.url, e.responseBody);
    }
  }

  return {
    entries,
    byUrl,
    maxSeq,
    async grep(pattern: RegExp | string): Promise<readonly SnapshotGrepHit[]> {
      if (entries.length === 0 && typeof session.network?.grep === "function") {
        return session.network.grep(pattern);
      }
      const re = toRegExp(pattern);
      const hits: SnapshotGrepHit[] = [];
      for (const entry of entries) {
        const body = entry.responseBody;
        if (!body) continue;
        if (re.global) {
          re.lastIndex = 0;
          let m: RegExpExecArray | null;
          while ((m = re.exec(body)) !== null) {
            hits.push({
              url: entry.url,
              match: m[0] ?? "",
              captures: m.slice(1).map((c) => c ?? ""),
              entry,
            });
            if (m[0] === "") re.lastIndex += 1;
          }
        } else {
          const m = re.exec(body);
          if (m) {
            hits.push({
              url: entry.url,
              match: m[0] ?? "",
              captures: m.slice(1).map((c) => c ?? ""),
              entry,
            });
          }
        }
      }
      return hits;
    },
    async findScript(pattern: RegExp | string): Promise<NetworkLogEntry | null> {
      if (entries.length === 0 && typeof session.network?.findScript === "function") {
        return session.network.findScript(pattern);
      }
      const re = toRegExp(pattern);
      for (const entry of entries) {
        const body = entry.responseBody;
        if (!body) continue;
        if (re.global) re.lastIndex = 0;
        if (re.test(body)) return entry;
      }
      return null;
    },
  };
}

/**
 * Capture `session.network.log()` once into local memory so downstream discovery
 * strategies run zero extra bridge RPCs. Falls back to `session.network.grep/findScript`
 * only if `log()` is empty (preserving compatibility with minimal mock sessions).
 */
export async function captureNetworkSnapshot(session: VirtualSession): Promise<NetworkLogSnapshot> {
  const entries = await session.network.log().catch(() => [] as NetworkLogEntry[]);
  return buildNetworkSnapshot(session, entries);
}

/**
 * Incrementally refresh an existing {@link NetworkLogSnapshot} using `sinceSeq`
 * so multi-MB earlier response bodies are never re-serialized over stdio IPC.
 */
export async function refreshNetworkSnapshot(
  session: VirtualSession,
  previous: NetworkLogSnapshot | null | undefined,
): Promise<NetworkLogSnapshot> {
  if (!previous) {
    return captureNetworkSnapshot(session);
  }
  const filter = previous.maxSeq > 0 ? { sinceSeq: previous.maxSeq } : undefined;
  const logFn = session.network.log as (filter?: {
    readonly sinceSeq?: number;
    readonly urlPattern?: string;
    readonly includeBodies?: boolean;
    readonly limit?: number;
  }) => Promise<NetworkLogEntry[]>;
  const delta = await logFn.call(session.network, filter).catch(() => [] as NetworkLogEntry[]);
  if (delta.length === 0) {
    return previous;
  }
  if (previous.maxSeq > 0) {
    const fresh = delta.filter(
      (entry) => typeof entry.seq !== "number" || entry.seq > previous.maxSeq,
    );
    if (fresh.length === 0) {
      return previous;
    }
    return buildNetworkSnapshot(session, [...previous.entries, ...fresh]);
  }
  return buildNetworkSnapshot(session, delta);
}

export function detectEntryUrlFromSnapshot(snapshot: NetworkLogSnapshot): string | null {
  for (const entry of snapshot.entries) {
    if (/entry-client[^\s]*\.js(?:[?#]|$)/i.test(entry.url)) {
      return entry.url;
    }
  }
  return null;
}

/** Detect the live `entry-client*.js` URL via metadata-only `network.log({ includeBodies: false })`. */
export async function detectEntryUrlLightweight(session: VirtualSession): Promise<string | null> {
  const logFn = session.network.log as (filter?: {
    readonly includeBodies?: boolean;
  }) => Promise<NetworkLogEntry[]>;
  const entries = await logFn
    .call(session.network, { includeBodies: false })
    .catch(() => [] as NetworkLogEntry[]);
  for (const entry of entries) {
    if (/entry-client[^\s]*\.js(?:[?#]|$)/i.test(entry.url)) {
      return entry.url;
    }
  }
  return null;
}

/**
 * Load cached runtime discovery URLs for `entryUrl`.
 * Returns `null` automatically whenever X deploys a new `entry-client` hash.
 */
