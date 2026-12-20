export {
  decodeJetfuelResponse,
  discoverCastleAndAuth,
  loginWithCastleJetfuel,
  type CastleDiscovery,
  type CastleLoginResult,
  type JetfuelDecodedStep,
} from "./castle.ts";
export {
  GRPC_WEB_DATA_FRAME,
  GRPC_WEB_SERVICES,
  GRPC_WEB_TRAILER_FRAME,
  callGrpcWeb,
  decodeGrpcWebFrames,
  encodeGrpcWebFrame,
  extractEmbeddedProtoDescriptors,
  type DecodedGrpcWebResponse,
  type GrpcWebCallOptions,
  type GrpcWebRestCaller,
} from "./grpc-web.ts";
export {
  detectBridgeCapabilities,
  resolveClientIdentity,
  type ClientIdentityPreset,
  type ResolvedClientIdentity,
  type TlsTransportPreference,
  type TransportCapabilities,
} from "./identities.ts";
export {
  VirtualRuntime,
  normalizeClientLanguage,
  resolveDefaultBridgeBinary,
  type VirtualRuntimeOptions,
} from "./session.ts";
export {
  openSignedStream,
  openSignedWebSocket,
  parseNdjsonStream,
  parseSseStream,
} from "./streaming.ts";
export {
  VirtualTwitterTransport,
  bytesToBase64,
  mergeHeaders,
} from "./transport.ts";
export { createTxIdGenerator, discoverTxIdModuleUrl, type TxIdGenerator } from "./tx-id.ts";
