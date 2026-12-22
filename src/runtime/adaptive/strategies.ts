import { TwitterError } from "../../errors.ts";

/** Named resolution strategy inside an adaptable capability chain. */
export interface CapabilityStrategy<T> {
  readonly name: string;
  tryResolve(): Promise<T | null | undefined>;
}

/** Structured diagnostic emitted when a fallback strategy saves a capability lookup. */
export interface AdaptiveDiagnostic {
  readonly capability: string;
  readonly succeededStrategy: string;
  readonly failedStrategies: readonly { readonly name: string; readonly reason: string }[];
}

export type AdaptiveDiagnosticHandler = (diagnostic: AdaptiveDiagnostic) => void;

/** Result of running a tiered capability resolver chain. */
export interface CapabilityResolution<T> {
  readonly value: T;
  readonly strategy: string;
  readonly failedStrategies: readonly { readonly name: string; readonly reason: string }[];
  readonly degraded: boolean;
}

/**
 * Execute ordered discovery strategies until one returns a non-nullish value.
 * Records per-strategy failures and invokes `onDiagnostic` whenever a non-primary
 * fallback had to rescue the lookup (surfacing frontend drift early).
 */
export async function resolveWithStrategies<T>(
  capability: string,
  strategies: readonly CapabilityStrategy<T>[],
  options?: {
    readonly errorCode?: string;
    readonly onDiagnostic?: AdaptiveDiagnosticHandler;
  },
): Promise<CapabilityResolution<T>> {
  const failedStrategies: { readonly name: string; readonly reason: string }[] = [];

  for (let i = 0; i < strategies.length; i += 1) {
    const strategy = strategies[i];
    if (!strategy) continue;
    try {
      const value = await strategy.tryResolve();
      if (value !== null && value !== undefined) {
        const degraded = i > 0;
        if (degraded && options?.onDiagnostic) {
          options.onDiagnostic({
            capability,
            succeededStrategy: strategy.name,
            failedStrategies,
          });
        }
        return {
          value,
          strategy: strategy.name,
          failedStrategies,
          degraded,
        };
      }
      failedStrategies.push({ name: strategy.name, reason: "returned null" });
    } catch (err) {
      failedStrategies.push({
        name: strategy.name,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const summary = failedStrategies.map((f) => `${f.name}: ${f.reason}`).join("; ");
  throw new TwitterError(
    `Adaptive resolution failed for ${capability} (${summary})`,
    options?.errorCode ?? "ADAPTIVE_RESOLUTION_FAILED",
  );
}

/** Runtime state captured in-realm by {@link ADAPTIVE_BOOT_INIT_SCRIPT}. */
