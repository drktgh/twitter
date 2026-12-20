/**
 * Dynamic resolver for Relay `providedVariables` (`__relay_internal__pv__*`).
 *
 * No static table of feature flags or provider IDs is hardcoded: keys are normalized
 * structurally and matched against live runtime/bundle feature switches.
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

export interface ResolveProvidersContext {
  readonly isLoggedIn: boolean;
  readonly flags: Readonly<Record<string, unknown>>;
  readonly overrides?: Readonly<Record<string, unknown>>;
}

/**
 * Resolve every `__relay_internal__pv__*` key required by a discovered Relay operation
 * using live authentication state, discovered feature flags, and caller overrides.
 */
export function resolveProvidedVariables(
  providerKeys: readonly string[],
  ctx: ResolveProvidersContext,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (providerKeys.length === 0 && !ctx.overrides) return result;

  const normalizedFlags = new Map<string, unknown>();
  const suffixEntries: Array<{ readonly key: string; readonly value: unknown }> = [];

  for (const [rawKey, rawVal] of Object.entries(ctx.flags)) {
    const val = unwrapFlagValue(rawVal);
    if (val === undefined || val === null) continue;
    const norm = normalizeFlagKey(rawKey);
    normalizedFlags.set(norm, val);
    suffixEntries.push({ key: norm, value: val });
  }

  for (const providerKey of providerKeys) {
    if (ctx.overrides && Object.prototype.hasOwnProperty.call(ctx.overrides, providerKey)) {
      result[providerKey] = ctx.overrides[providerKey];
      continue;
    }

    const stripped = stripProviderAffixes(normalizeFlagKey(providerKey));
    if (stripped.includes("viewerisloggedin")) {
      result[providerKey] = ctx.isLoggedIn;
      continue;
    }

    const exact = normalizedFlags.get(stripped);
    if (exact !== undefined) {
      result[providerKey] = exact;
      continue;
    }

    let matched: unknown = undefined;
    for (const prefix of FEATURE_PREFIXES) {
      if (stripped.startsWith(prefix)) {
        const tail = stripped.slice(prefix.length);
        const direct = normalizedFlags.get(tail);
        if (direct !== undefined) {
          matched = direct;
          break;
        }
      }
    }

    if (matched === undefined && stripped.length >= 12) {
      let bestLen = 0;
      for (const entry of suffixEntries) {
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

    // Default unresolved Relay feature-flag providers safely to `false`.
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
