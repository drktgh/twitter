/**
 * Dynamic resolver for Relay `providedVariables` (`__relay_internal__pv__*`).
 *
 * Uses AST-discovered {@link ProviderBinding} descriptors extracted from live `x-web`
 * bundles whenever available, falling back to structural key matching only when a
 * catalog lacks AST bindings (e.g. partial fixtures or unit tests).
 */

const PROVIDER_PREFIX = "__relay_internal__pv__";
const PROVIDER_SUFFIX = "relayprovider";
const FEATURE_PREFIXES = [
  "xclientsfeatures",
  "responsiveweb",
  "rweb",
  "c9s",
  "blue",
  "longform",
  "freedomofspeech",
  "creator",
  "articles",
  "subscriptions",
  "tweetwithvisibilityresults",
  "grok",
] as const;

/** AST-discovered binding describing how a Relay `providedVariable` is computed at runtime. */
export type ProviderBinding =
  | { readonly kind: "flag"; readonly flag: string; readonly defaultValue: unknown }
  | { readonly kind: "flag_any"; readonly flags: readonly string[]; readonly defaultValue: boolean }
  | {
      readonly kind: "flag_gt";
      readonly flag: string;
      readonly threshold: number;
      readonly defaultValue: boolean;
    }
  | {
      readonly kind: "flag_gte";
      readonly flag: string;
      readonly threshold: number;
      readonly defaultValue: boolean;
    }
  | {
      readonly kind: "flag_eq";
      readonly flag: string;
      readonly expected: string | number | boolean;
      readonly defaultValue: boolean;
    }
  | { readonly kind: "viewer_logged_in" }
  | { readonly kind: "viewer_can_send_money"; readonly defaultValue: boolean }
  | { readonly kind: "const"; readonly value: unknown };

/** Normalize a feature-flag or provider name for structural matching. */
export function normalizeFlagKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function stripProviderAffixes(normalized: string): string {
  let out = normalized;
  const prefix = normalizeFlagKey(PROVIDER_PREFIX);
  if (out.startsWith(prefix)) {
    out = out.slice(prefix.length);
  }
  if (out.endsWith(PROVIDER_SUFFIX)) {
    out = out.slice(0, -PROVIDER_SUFFIX.length);
  }
  return out;
}

function unwrapFlagValue(entry: unknown): unknown {
  if (entry && typeof entry === "object" && "value" in entry && "source" in entry) {
    return (entry as { readonly value: unknown }).value;
  }
  return entry;
}

function matchesDefaultType(candidate: unknown, defaultValue: unknown): boolean {
  if (Array.isArray(defaultValue)) return Array.isArray(candidate);
  return typeof candidate === typeof defaultValue;
}

function lookupRawFlag(flags: Readonly<Record<string, unknown>>, flagName: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(flags, flagName)) return undefined;
  return unwrapFlagValue(flags[flagName]);
}

function evaluateBinding(binding: ProviderBinding, ctx: ResolveProvidersContext): unknown {
  switch (binding.kind) {
    case "viewer_logged_in":
      return ctx.isLoggedIn;
    case "viewer_can_send_money":
      return ctx.canSendMoney ?? binding.defaultValue;
    case "const":
      return binding.value;
    case "flag": {
      const raw = lookupRawFlag(ctx.flags, binding.flag);
      if (raw !== undefined && matchesDefaultType(raw, binding.defaultValue)) {
        return raw;
      }
      return binding.defaultValue;
    }
    case "flag_any": {
      let anySeen = false;
      for (const flag of binding.flags) {
        const raw = lookupRawFlag(ctx.flags, flag);
        if (raw !== undefined) {
          anySeen = true;
          if (raw) return true;
        }
      }
      return anySeen ? false : binding.defaultValue;
    }
    case "flag_gt": {
      const raw = lookupRawFlag(ctx.flags, binding.flag);
      if (typeof raw === "number") return raw > binding.threshold;
      return binding.defaultValue;
    }
    case "flag_gte": {
      const raw = lookupRawFlag(ctx.flags, binding.flag);
      if (typeof raw === "number") return raw >= binding.threshold;
      return binding.defaultValue;
    }
    case "flag_eq": {
      const raw = lookupRawFlag(ctx.flags, binding.flag);
      if (raw !== undefined) return raw === binding.expected;
      return binding.defaultValue;
    }
  }
}

export interface ResolveProvidersContext {
  readonly isLoggedIn: boolean;
  readonly flags: Readonly<Record<string, unknown>>;
  readonly bindings?: Readonly<Record<string, ProviderBinding>>;
  readonly canSendMoney?: boolean;
  readonly overrides?: Readonly<Record<string, unknown>>;
}

/**
 * Resolve every `__relay_internal__pv__*` key required by a discovered Relay operation
 * using caller overrides, AST-discovered provider bindings, live feature flags, and
 * structural fallback matching.
 */
export function resolveProvidedVariables(
  providerKeys: readonly string[],
  ctx: ResolveProvidersContext,
): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  if (providerKeys.length === 0 && !ctx.overrides) return result;

  let normalizedFlags: Map<string, unknown> | null = null;
  let suffixEntries: Array<{ readonly key: string; readonly value: unknown }> | null = null;

  const ensureNormalizedFlags = (): {
    readonly map: Map<string, unknown>;
    readonly suffixes: Array<{ readonly key: string; readonly value: unknown }>;
  } => {
    if (normalizedFlags && suffixEntries) {
      return { map: normalizedFlags, suffixes: suffixEntries };
    }
    normalizedFlags = new Map<string, unknown>();
    suffixEntries = [];
    for (const [rawKey, rawVal] of Object.entries(ctx.flags)) {
      const val = unwrapFlagValue(rawVal);
      if (val === undefined || val === null) continue;
      const norm = normalizeFlagKey(rawKey);
      normalizedFlags.set(norm, val);
      suffixEntries.push({ key: norm, value: val });
    }
    return { map: normalizedFlags, suffixes: suffixEntries };
  };

  for (const providerKey of providerKeys) {
    if (ctx.overrides && Object.prototype.hasOwnProperty.call(ctx.overrides, providerKey)) {
      result[providerKey] = ctx.overrides[providerKey];
      continue;
    }

    const binding =
      ctx.bindings && Object.hasOwn(ctx.bindings, providerKey)
        ? ctx.bindings[providerKey]
        : undefined;
    if (binding) {
      result[providerKey] = evaluateBinding(binding, ctx);
      continue;
    }

    const stripped = stripProviderAffixes(normalizeFlagKey(providerKey));
    if (stripped.includes("viewerisloggedin")) {
      result[providerKey] = ctx.isLoggedIn;
      continue;
    }

    const { map, suffixes } = ensureNormalizedFlags();
    const exact = map.get(stripped);
    if (exact !== undefined) {
      result[providerKey] = exact;
      continue;
    }

    let matched: unknown = undefined;
    for (const prefix of FEATURE_PREFIXES) {
      if (stripped.startsWith(prefix)) {
        const tail = stripped.slice(prefix.length);
        const direct = map.get(tail);
        if (direct !== undefined) {
          matched = direct;
          break;
        }
      }
    }

    if (matched === undefined && stripped.length >= 12) {
      let bestLen = 0;
      for (const entry of suffixes) {
        if (
          entry.key.length >= 10 &&
          (stripped.endsWith(entry.key) || entry.key.endsWith(stripped)) &&
          entry.key.length > bestLen
        ) {
          bestLen = entry.key.length;
          matched = entry.value;
        }
      }
    }

    result[providerKey] = matched !== undefined ? matched : false;
  }

  if (ctx.overrides) {
    for (const [key, val] of Object.entries(ctx.overrides)) {
      if (val !== undefined) {
        result[key] = val;
      }
    }
  }

  return result;
}
