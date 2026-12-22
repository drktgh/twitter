export {
  CatalogIndex,
  deriveAssetBase,
  discoverCatalog,
  discoverEntryFromSession,
  discoverEntryUrl,
  isStartupBundleSource,
  extractCallSiteMetadata,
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
  type RequiredArgumentDef,
  type XApiCatalog,
} from "./catalog/index.ts";

export {
  DEFAULT_JUICEBOX_REALMS,
  DEFAULT_XCALLS_BATCH_URL,
  DEFAULT_XCALLS_MANIFEST_URL,
  DEFAULT_XCHAT_MANIFEST_URL,
  DEFAULT_XCHAT_MEDIA_BASE_URL,
  DEFAULT_XCHAT_MEDIA_UPLOAD_URL,
  DEFAULT_XCHAT_WS_URL,
  discoverFederatedRemote,
  loadFederatedCatalogFile,
  parseFederatedChunkSignals,
  parseFederatedManifest,
  parseKotlinApolloOperations,
  saveFederatedCatalogFile,
  type DiscoverFederatedOptions,
  type FederatedChunkSignals,
  type FederatedRemoteCatalog,
  type ParsedFederatedManifest,
} from "./federated.ts";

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

export {
  detectSchemaDrift,
  formatDriftReport,
  generateInferredTypes,
  generateInferredTypesToFile,
  inferCorpusFromCaptures,
  inferSchemaFromValue,
  mergeSchemas,
  renderInferredType,
  type DriftFinding,
  type InferredApiCorpus,
  type InferredEndpointEntry,
  type InferredSchema,
  type SchemaDriftReport,
} from "./schema-infer.ts";
