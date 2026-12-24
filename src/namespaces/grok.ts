import { GRPC_WEB_SERVICES, type DecodedGrpcWebResponse } from "../runtime/grpc-web.ts";
import type { ClientCore } from "./index.ts";

export interface GrokWebSocketOptions {
  readonly url?: string;
  readonly authProtocol?: "xai-x-user" | "grok.bearer" | (string & {});
  readonly requestId?: string;
  readonly app?: string;
  readonly commerceSurface?: string;
  readonly commerceXUserId?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly protocols?: string | readonly string[];
}

export interface GrokSttOptions {
  readonly sampleRate?: number;
  readonly encoding?: string;
  readonly interimResults?: boolean;
  readonly model?: string;
  readonly vadThreshold?: number;
}

export interface GrokNamespace {
  chatStream(
    payload: Readonly<Record<string, unknown>>,
    options?: { readonly signal?: AbortSignal; readonly requestId?: string },
  ): AsyncGenerator<unknown, void, void>;
  connectWebSocket(options?: GrokWebSocketOptions): Promise<WebSocket>;
  connectBotStream(pathSuffix?: string, options?: GrokWebSocketOptions): Promise<WebSocket>;
  connectSttStream(options?: GrokSttOptions, wsOptions?: GrokWebSocketOptions): Promise<WebSocket>;
  connectAudioStream(options?: GrokWebSocketOptions): Promise<WebSocket>;
  grpcBilling(
    method: string,
    body: Uint8Array | Readonly<Record<string, unknown>>,
    options?: { readonly origin?: string; readonly timeoutMs?: number },
  ): Promise<DecodedGrpcWebResponse>;
  uploadAttachment(
    bytes: Uint8Array,
    mimeType: string,
    options?: { readonly filename?: string; readonly requestId?: string },
  ): Promise<unknown>;
  getAttachment(mediaId: string): Promise<unknown>;
  translate(payload: Readonly<Record<string, unknown>>): Promise<unknown>;
  accountJwt(): Promise<unknown>;
  linkAccount(params: {
    readonly authorizationCode?: string;
    readonly linkToken: string;
    readonly method?: string;
    readonly oauthToken: string;
  }): Promise<unknown>;
  share(grokShareId: string): Promise<unknown>;
  aiTrend(trendId: string): Promise<unknown>;
  aiTrendByRestId(id: string): Promise<unknown>;
  categoryTopics(language?: string): Promise<unknown>;
  tags(options?: {
    readonly language?: string;
    readonly placeId?: string;
    readonly topicId?: string;
  }): Promise<unknown>;
  suggestions(handle?: string): Promise<unknown>;
  settings(): Promise<unknown>;
  updatePreferences(prefs: {
    readonly allowGrokMemory?: boolean;
    readonly allowXaiDataSharing?: boolean;
    readonly allowXaiPersonalization?: boolean;
  }): Promise<unknown>;
  clearConversations(): Promise<unknown>;
}

export function createGrokNamespace(core: ClientCore): GrokNamespace {
  return {
    chatStream(payload, options = {}) {
      const requestId = options.requestId ?? crypto.randomUUID();
      return core.streamNdjson<unknown>({
        method: "POST",
        url: "https://api.x.com/2/grok/add_response.json",
        requireAuth: true,
        signTransactionId: true,
        headers: {
          "content-type": "application/json",
          "x-xai-request-id": requestId,
        },
        body: JSON.stringify(payload),
        signal: options.signal,
      });
    },

    connectWebSocket(options = {}) {
      const requestId = options.requestId ?? crypto.randomUUID();
      const headers: Record<string, string> = {
        "x-xai-request-id": requestId,
        ...(options.app ? { "x-xai-app": options.app } : {}),
        ...(options.commerceSurface ? { "x-xai-commerce-surface": options.commerceSurface } : {}),
        ...(options.commerceXUserId ? { "x-xai-commerce-x-user-id": options.commerceXUserId } : {}),
        ...options.headers,
      };
      const protocols =
        options.protocols ?? (options.authProtocol ? [options.authProtocol] : ["xai-x-user"]);
      return core.openWebSocket(options.url ?? "wss://grok.com", { headers, protocols });
    },

    connectBotStream(pathSuffix = "", options = {}) {
      const suffix = pathSuffix.replace(/^\/+/, "");
      return this.connectWebSocket({
        ...options,
        url: options.url ?? `wss://grok.com/ws/bot/${suffix}`,
      });
    },

    connectSttStream(stt = {}, wsOptions = {}) {
      const params = new URLSearchParams({
        sample_rate: String(stt.sampleRate ?? 16000),
        encoding: stt.encoding ?? "pcm",
        interim_results: String(stt.interimResults ?? true),
        model: stt.model ?? "grok-stt-2-fast",
        vad_threshold: String(stt.vadThreshold ?? 0.4),
      });
      return this.connectWebSocket({
        ...wsOptions,
        url: wsOptions.url ?? `wss://grok.com/ws/v1/stt?${params.toString()}`,
      });
    },

    connectAudioStream(options = {}) {
      return this.connectWebSocket({
        ...options,
        url: options.url ?? "wss://grok.com/ws/app_chat/stream_audio",
      });
    },

    grpcBilling(method, body, options = {}) {
      return core.grpcWeb({
        service: GRPC_WEB_SERVICES.GROK_BUILD_BILLING,
        method,
        body,
        origin: options.origin ?? "https://x.com",
        timeoutMs: options.timeoutMs,
      });
    },

    uploadAttachment(bytes, mimeType, options = {}) {
      const requestId = options.requestId ?? crypto.randomUUID();
      return core.rest("/2/grok/attachment.json", {
        method: "POST",
        contentType: "multipart",
        requireAuth: true,
        headers: { "x-xai-request-id": requestId },
        multipart: [
          {
            name: "file",
            value: bytes,
            filename: options.filename ?? "attachment",
            contentType: mimeType,
          },
        ],
      });
    },

    getAttachment(mediaId) {
      return core.rest("/2/grok/attachment.json", {
        method: "GET",
        requireAuth: true,
        query: { mediaId },
      });
    },

    translate(payload) {
      return core.rest("/2/grok/translation.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: payload,
      });
    },

    accountJwt() {
      return core.graphql("grokAccountJwtQuery", { requireAuth: true });
    },

    linkAccount(params) {
      return core.graphql(["LinkGrokAccount", "linkGrokAccountMutation"], {
        method: "POST",
        requireAuth: true,
        variables: {
          linkToken: params.linkToken,
          oauthToken: params.oauthToken,
          ...(params.authorizationCode ? { authorizationCode: params.authorizationCode } : {}),
          ...(params.method ? { method: params.method } : {}),
        },
      });
    },

    share(grokShareId) {
      return core.graphql("GrokShare", {
        variables: { grokShareId },
      });
    },

    aiTrend(trendId) {
      return core.graphql("AiTrendById", {
        variables: { trendId },
      });
    },

    aiTrendByRestId(id) {
      return core.graphql("AiTrendByRestId", {
        variables: { id },
      });
    },

    categoryTopics(language = "en") {
      return core.graphql("GrokCategoryTopics", {
        variables: { language },
      });
    },

    tags(options = {}) {
      return core.graphql("GrokTags", {
        variables: {
          language: options.language ?? "en",
          ...(options.placeId ? { placeId: options.placeId } : {}),
          ...(options.topicId ? { topicId: options.topicId } : {}),
        },
      });
    },

    suggestions(handle) {
      return core.graphql("grokSuggestionsQuery", {
        requireAuth: true,
        variables: handle ? { handle: handle.replace(/^@/, "") } : {},
      });
    },

    settings() {
      return core.graphql("grokSettingsQuery", { requireAuth: true });
    },

    updatePreferences(prefs) {
      return core.graphql("grokSettingsPreferencesMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          ...(prefs.allowGrokMemory !== undefined
            ? { allowGrokMemory: prefs.allowGrokMemory }
            : {}),
          ...(prefs.allowXaiDataSharing !== undefined
            ? { allowXaiDataSharing: prefs.allowXaiDataSharing }
            : {}),
          ...(prefs.allowXaiPersonalization !== undefined
            ? { allowXaiPersonalization: prefs.allowXaiPersonalization }
            : {}),
        },
      });
    },

    clearConversations() {
      return core.graphql("grokSettingsClearConversationsMutation", {
        method: "POST",
        requireAuth: true,
        variables: {},
      });
    },
  };
}
