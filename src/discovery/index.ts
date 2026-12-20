export {
  CatalogIndex,
  discoverCatalog,
  discoverEntryUrl,
  extractChunkRefs,
  extractOperationArgsFromSource,
  extractProviderBindings,
  loadCatalogFile,
  parseRelayOperations,
  parseRestEndpoints,
  saveCatalogFile,
  type DiscoverCatalogOptions,
  type DiscoveredGraphQLOperation,
  type DiscoveredRestEndpoint,
  type OperationMetadata,
  type RequestHeaderTemplate,
  type RequestTemplate,
  type XApiCatalog,
} from "./catalog.ts";

export {
  generateCatalogTypes,
  generateCatalogTypesToFile,
  type CatalogCodegenOptions,
} from "./codegen.ts";

export {
  extractFeatureSwitchDefaults,
  flattenFeatureFlags,
  loadFeatureFlagsFile,
  mergeFeatureFlags,
  saveFeatureFlagsFile,
  type FeatureFlagEntry,
  type FeatureFlagSource,
  type FeatureFlagsSnapshot,
  type FeatureSwitchDefaults,
  type FeatureValue,
} from "./feature-flags.ts";

export {
  normalizeFlagKey,
  resolveProvidedVariables,
  type ProviderBinding,
  type ResolveProvidersContext,
} from "./providers.ts";
