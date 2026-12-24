export {
  resolveWithStrategies,
  type AdaptiveDiagnostic,
  type AdaptiveDiagnosticHandler,
  type CapabilityResolution,
  type CapabilityStrategy,
} from "./strategies.ts";
export {
  ADAPTIVE_BOOT_INIT_SCRIPT,
  installAdaptiveBootHooks,
  readAdaptiveBootState,
  type AdaptiveBootState,
} from "./boot-hooks.ts";
export {
  captureNetworkSnapshot,
  detectEntryUrlFromSnapshot,
  detectEntryUrlLightweight,
  refreshNetworkSnapshot,
  type NetworkLogSnapshot,
  type SnapshotGrepHit,
} from "./snapshot.ts";
export { extractModuleSpecifiersFromAst, rewriteDefaultExportToGlobal } from "./ast.ts";
export {
  loadLatestRuntimeDiscoveryCache,
  loadRuntimeDiscoveryCache,
  saveRuntimeDiscoveryCache,
  type RuntimeDiscoveryCacheEntry,
} from "./cache.ts";
