import type { AiDetectionSource } from "../types.ts";

export type Rec = Readonly<Record<string, unknown>>;

export const AI_DETECTION_SOURCES = new Set<AiDetectionSource>([
  "UserDeclared",
  "GrokSignature",
  "C2paClient",
  "AgentApplied",
]);

export function asRec(value: unknown): Rec | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : null;
}

export function asArr(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

export function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length > 0) {
    const parsed = Number(value.replace(/,/g, ""));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function bool(value: unknown): boolean {
  return value === true;
}

export function path(root: unknown, ...keys: readonly string[]): unknown {
  let cur: unknown = root;
  for (const key of keys) {
    const rec = asRec(cur);
    if (!rec) return undefined;
    cur = rec[key];
  }
  return cur;
}

export function toOriginalAvatarUrl(url: string | null): string | null {
  if (!url) return null;
  return url.replace(/_(normal|bigger|mini|reasonably_small)(\.[A-Za-z0-9]+)$/i, "$2");
}

export function unwrapResult(raw: unknown): Rec | null {
  let cur: Rec | null = asRec(raw);
  if (!cur) return null;
  for (let i = 0; i < 4; i += 1) {
    const next: Rec | null = asRec(cur.result) ?? asRec(cur.tweet) ?? asRec(cur.user);
    if (!next || next === cur) break;
    cur = next;
  }
  return cur;
}

/** Parse abbreviated trend/stat counts like `"12.5K posts"`, `"1.2M Tweets"`, or `"3,450"`. */
export function parseAbbreviatedCount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)\s*([KMB])?\b/i.exec(trimmed);
  if (!match?.[1]) return null;
  const base = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(base)) return null;
  const suffix = match[2]?.toUpperCase();
  const mult =
    suffix === "B" ? 1_000_000_000 : suffix === "M" ? 1_000_000 : suffix === "K" ? 1_000 : 1;
  return Math.round(base * mult);
}

/**
 * Parse a user object from modern x-web Relay (`core`, `avatar`, `relationship_counts`)
 * or legacy GraphQL / v1.1 shapes.
 */
