import {
  decodeProtoFields,
  decryptAesGcm,
  encodeProtoFields,
  encryptAesGcm,
  type ProtoFieldValue,
} from "../crypto/e2ee.ts";
import {
  DEFAULT_JUICEBOX_REALMS,
  DEFAULT_XCALLS_BATCH_URL,
  DEFAULT_XCALLS_MANIFEST_URL,
  DEFAULT_XCHAT_MANIFEST_URL,
  DEFAULT_XCHAT_WS_URL,
  discoverFederatedRemote,
  type FederatedRemoteCatalog,
} from "../discovery/federated.ts";
import { TwitterError } from "../errors.ts";
import { getPath, type ClientCore } from "./index.ts";

export interface XChatEnvelope {
  readonly plaintext: string;
  readonly senderId: string | null;
  readonly timestampMs: number | null;
}

export interface XChatJuiceboxConfig {
  readonly realms: readonly string[];
  readonly wasmUrl: string | null;
  readonly publicPath: string | null;
}

export interface XCallsMediaGrant {
  readonly gatewayUrl: string;
  readonly iceUrls: readonly string[];
  readonly iceUsername?: string;
  readonly iceCredential?: string;
  readonly roomId: string;
  readonly streamJwt: string;
  readonly streamName: string;
}

/** Normalize a media grant returned by XCalls `/xcalls/batch` or `xCallsJoinCall`. */
export function parseXCallsMediaGrant(
  raw: unknown,
  options?: { readonly p2p?: boolean },
): XCallsMediaGrant | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Readonly<Record<string, unknown>>;
  const iceUrls = Array.isArray(r.ice_urls)
    ? r.ice_urls.filter((u): u is string => typeof u === "string")
    : [];
  const streamJwt = typeof r.stream_jwt === "string" ? r.stream_jwt : "";
  const gwUrl = typeof r.gw_url === "string" ? r.gw_url : "";
  if (options?.p2p ? iceUrls.length === 0 : !streamJwt || !gwUrl) return null;
  return {
    gatewayUrl: gwUrl,
    iceUrls,
    ...(typeof r.ice_username === "string" ? { iceUsername: r.ice_username } : {}),
    ...(typeof r.ice_credential === "string" ? { iceCredential: r.ice_credential } : {}),
    roomId: typeof r.room_id === "string" ? r.room_id : "",
    streamJwt,
    streamName: typeof r.stream_name === "string" ? r.stream_name : "",
  };
}

export interface XChatNamespace {
  discoverRemote(manifestUrl?: string): Promise<FederatedRemoteCatalog | null>;
  juiceboxConfig(): XChatJuiceboxConfig;
  fetchJuiceboxWasm(wasmUrl?: string): Promise<Uint8Array>;
  generateWsToken(): Promise<unknown>;
  initialPage(variables?: Readonly<Record<string, unknown>>): Promise<unknown>;
  inbox(variables?: Readonly<Record<string, unknown>>): Promise<unknown>;
  conversation(
    conversationId: string,
    variables?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  messageEvents(
    conversationId: string,
    variables?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  messageEventsBySequence(
    conversationId: string,
    variables?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  messageRequests(variables?: Readonly<Record<string, unknown>>): Promise<unknown>;
  pinnedMessages(
    conversationId: string,
    variables?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  sendMessage(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  sendMessageEvent(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  deleteMessage(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  getPublicKeys(userIds: readonly string[]): Promise<unknown>;
  addPublicKey(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  deletePublicKey(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  addEncryptedConversationKeys(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  conversationRecoveryData(conversationId: string): Promise<unknown>;
  updateUserRealmState(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  initiatePasscodeRetrieval(variables?: Readonly<Record<string, unknown>>): Promise<unknown>;
  resetPasscode(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  createGroup(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  addGroupMembers(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  removeFromGroup(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  initializeMediaUpload(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  finalizeMediaUpload(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  dmSettings(): Promise<unknown>;
  updateDmSettings(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  inviteUser(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  redeemInviteLink(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  extractPublicKeys(userId: string): Promise<unknown>;
  deleteKeyRegistry(registrationId: string): Promise<unknown>;
  inviteHandoff(inviteId: string): Promise<unknown>;
  reportMessageList(conversationId: string): Promise<unknown>;
  createFromScreenName(screenName: string): Promise<unknown>;
  unreadGrokBots(): Promise<unknown>;
  encryptEnvelope(
    sharedKey: CryptoKey,
    plaintext: string,
    metadata?: { readonly senderId?: string; readonly timestampMs?: number },
  ): Promise<Uint8Array>;
  decryptEnvelope(sharedKey: CryptoKey, envelope: Uint8Array): Promise<XChatEnvelope>;
  connectEvents(
    wsUrlOrToken?: string,
    options?: {
      readonly headers?: Readonly<Record<string, string>>;
      readonly protocols?: string | readonly string[];
    },
  ): Promise<WebSocket>;
}

export function createXChatNamespace(core: ClientCore): XChatNamespace {
  let remoteCatalog: FederatedRemoteCatalog | null = null;

  return {
    async discoverRemote(manifestUrl = DEFAULT_XCHAT_MANIFEST_URL) {
      const discovered = await discoverFederatedRemote(manifestUrl);
      if (discovered) {
        remoteCatalog = discovered;
        try {
          core.catalog.mergeOperations(discovered.operations);
        } catch {
          // Catalog may not be loaded yet; remoteCatalog is still retained locally.
        }
      }
      return discovered;
    },

    juiceboxConfig(): XChatJuiceboxConfig {
      const realms =
        remoteCatalog && remoteCatalog.juiceboxRealms.length > 0
          ? remoteCatalog.juiceboxRealms
          : DEFAULT_JUICEBOX_REALMS;
      const wasmAsset = remoteCatalog?.wasmAssets[0] ?? null;
      const wasmUrl =
        wasmAsset && remoteCatalog
          ? wasmAsset.startsWith("http")
            ? wasmAsset
            : (() => {
                const cleaned = wasmAsset.replace(/^\/+/, "");
                const base = cleaned.startsWith("assets/")
                  ? remoteCatalog.publicPath
                  : `${remoteCatalog.publicPath}assets/`;
                return new URL(cleaned, base).href;
              })()
          : null;
      return {
        realms,
        wasmUrl,
        publicPath: remoteCatalog?.publicPath ?? null,
      };
    },

    async fetchJuiceboxWasm(wasmUrl) {
      const target = wasmUrl ?? this.juiceboxConfig().wasmUrl;
      if (!target) {
        throw new TwitterError(
          "Juicebox WASM asset URL not discovered yet; call xchat.discoverRemote() or pass wasmUrl.",
          "XCHAT_WASM_NOT_FOUND",
        );
      }
      const resp = await fetch(target);
      if (!resp.ok) {
        throw new TwitterError(
          `Failed to fetch Juicebox WASM: HTTP ${resp.status}`,
          "XCHAT_WASM_FETCH_ERROR",
        );
      }
      return new Uint8Array(await resp.arrayBuffer());
    },

    generateWsToken: () =>
      core.graphql("GenerateXChatTokenMutation", {
        method: "POST",
        requireAuth: true,
        variables: {},
      }),

    initialPage: (variables = {}) =>
      core.graphql("GetInitialXChatPageQuery", { requireAuth: true, variables }),
    inbox: (variables = {}) =>
      core.graphql("GetInboxPageRequestQuery", { requireAuth: true, variables }),
    conversation: (conversationId, variables = {}) =>
      core.graphql("GetConversationPageQuery", {
        requireAuth: true,
        variables: { conversation_id: conversationId, ...variables },
      }),
    messageEvents: (conversationId, variables = {}) =>
      core.graphql("GetMessageEventsPageQuery", {
        requireAuth: true,
        variables: { conversation_id: conversationId, ...variables },
      }),
    messageEventsBySequence: (conversationId, variables = {}) =>
      core.graphql("GetMessageEventsBySequenceIdQuery", {
        requireAuth: true,
        variables: { conversation_id: conversationId, ...variables },
      }),
    messageRequests: (variables = {}) =>
      core.graphql("GetMessageRequestsPageQuery", { requireAuth: true, variables }),
    pinnedMessages: (conversationId, variables = {}) =>
      core.graphql("GetPinnedMessagesPageQuery", {
        requireAuth: true,
        variables: { conversation_id: conversationId, ...variables },
      }),
    sendMessage: (variables) =>
      core.graphql("SendMessageCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    sendMessageEvent: (variables) =>
      core.graphql("SendMessageEventMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    deleteMessage: (variables) =>
      core.graphql("DeleteMessageMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    getPublicKeys: (userIds) =>
      core.graphql("GetPublicKeysQuery", {
        requireAuth: true,
        variables: { user_ids: userIds },
      }),
    addPublicKey: (variables) =>
      core.graphql("AddXChatPublicKeyMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    deletePublicKey: (variables) =>
      core.graphql("DeleteXChatPublicKeyMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    addEncryptedConversationKeys: (variables) =>
      core.graphql("AddEncryptedConversationKeysMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    conversationRecoveryData: (conversationId) =>
      core.graphql("GetConversationRecoveryDataQuery", {
        requireAuth: true,
        variables: { conversation_id: conversationId },
      }),
    updateUserRealmState: (variables) =>
      core.graphql("UpdateXChatUserRealmStateMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    initiatePasscodeRetrieval: (variables = {}) =>
      core.graphql("XChatInitiatePasscodeRetrievalMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    resetPasscode: (variables) =>
      core.graphql("ResetPasscodeMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    createGroup: (variables) =>
      core.graphql("CreateGroupConversationMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    addGroupMembers: (variables) =>
      core.graphql("AddGroupMembersMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    removeFromGroup: (variables) =>
      core.graphql("RemoveFromGroupMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    initializeMediaUpload: (variables) =>
      core.graphql("InitializeXChatMediaUploadMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    finalizeMediaUpload: (variables) =>
      core.graphql("FinalizeXChatMediaUploadMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    dmSettings: () =>
      core.graphql(["xChatDmSettingsQuery", "DmSettingsQuery"], { requireAuth: true }),
    updateDmSettings: (variables) =>
      core.graphql(["xChatUpdateDmSettingsMutation", "UpdateDmSettingsMutation"], {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    inviteUser: (variables) =>
      core.graphql(["xChatInviteUserMutation", "XChatInviteUserMutation"], {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    redeemInviteLink: (variables) =>
      core.graphql(["xChatRedeemInviteLinkMutation", "RedeemXChatInviteLinkMutation"], {
        method: "POST",
        requireAuth: true,
        variables,
      }),

    extractPublicKeys: (userId) =>
      core.rest(`/1.1/keyregistry/extract_public_keys/${encodeURIComponent(userId)}`, {
        method: "GET",
        requireAuth: true,
      }),
    deleteKeyRegistry: (registrationId) =>
      core.rest(`/1.1/keyregistry/delete/${encodeURIComponent(registrationId)}`, {
        method: "DELETE",
        requireAuth: true,
      }),
    inviteHandoff: (inviteId) =>
      core.graphql(
        ["xChatInvitePreviewQuery", "chatInviteHandoffQuery", "GetXChatInvitePreviewQuery"],
        {
          requireAuth: true,
          variables: { inviteId },
        },
      ),
    reportMessageList: (conversationId) =>
      core.graphql("dmReportMessageListSlotQuery", {
        requireAuth: true,
        variables: { conversationId },
      }),
    createFromScreenName: (screenName) =>
      core.graphql("screenNameMessagesCreateQuery", {
        requireAuth: true,
        variables: { screenName: screenName.replace(/^@/, "") },
      }),
    unreadGrokBots: () =>
      core.graphql("xchatUnreadCountShowAllGrokBotsQuery", { requireAuth: true }),

    async encryptEnvelope(sharedKey, plaintext, metadata = {}) {
      const enc = new TextEncoder();
      const { iv, ciphertext } = await encryptAesGcm(sharedKey, enc.encode(plaintext));
      const fields: ProtoFieldValue[] = [
        { fieldNumber: 1, wireType: 2, value: iv },
        { fieldNumber: 2, wireType: 2, value: ciphertext },
      ];
      if (metadata.senderId) {
        fields.push({ fieldNumber: 3, wireType: 2, value: enc.encode(metadata.senderId) });
      }
      if (metadata.timestampMs !== undefined) {
        fields.push({
          fieldNumber: 4,
          wireType: 0,
          value: BigInt(Math.trunc(metadata.timestampMs)),
        });
      }
      return encodeProtoFields(fields);
    },

    async decryptEnvelope(sharedKey, envelope) {
      const fields = decodeProtoFields(envelope);
      const dec = new TextDecoder("utf-8");
      let iv: Uint8Array | null = null;
      let ciphertext: Uint8Array | null = null;
      let senderId: string | null = null;
      let timestampMs: number | null = null;

      for (const f of fields) {
        if (f.fieldNumber === 1 && f.wireType === 2) iv = f.value;
        else if (f.fieldNumber === 2 && f.wireType === 2) ciphertext = f.value;
        else if (f.fieldNumber === 3 && f.wireType === 2) senderId = dec.decode(f.value);
        else if (f.fieldNumber === 4 && f.wireType === 0) timestampMs = Number(f.value);
      }

      if (!iv || !ciphertext) {
        throw new TwitterError(
          "Invalid XChat envelope: missing IV or ciphertext",
          "XCHAT_ENVELOPE_ERROR",
        );
      }
      const plaintextBytes = await decryptAesGcm(sharedKey, iv, ciphertext);
      return { plaintext: dec.decode(plaintextBytes), senderId, timestampMs };
    },

    async connectEvents(wsUrlOrToken, options) {
      if (wsUrlOrToken && /^wss?:\/\//i.test(wsUrlOrToken)) {
        return core.openWebSocket(wsUrlOrToken, options);
      }
      let token = wsUrlOrToken;
      if (!token) {
        const res = await this.generateWsToken();
        const extracted =
          getPath(res, "data", "generate_x_chat_token", "token") ??
          getPath(res, "data", "token") ??
          getPath(res, "token");
        token = typeof extracted === "string" ? extracted : undefined;
      }
      const url = token
        ? `${DEFAULT_XCHAT_WS_URL}?token=${encodeURIComponent(token)}`
        : DEFAULT_XCHAT_WS_URL;
      return core.openWebSocket(url, options);
    },
  };
}

export interface XCallSignalSession {
  readonly socket: WebSocket;
  sendOffer(callId: string, sdp: string): void;
  sendAnswer(callId: string, sdp: string): void;
  sendIceCandidate(callId: string, candidate: Readonly<Record<string, unknown>>): void;
  hangup(callId: string, reason?: string): void;
  close(): void;
}

export interface XCallsNamespace {
  discoverRemote(manifestUrl?: string): Promise<readonly (FederatedRemoteCatalog | null)[]>;
  startCall(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  joinCall(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  leaveCall(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  getPreJoinData(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  generateAuthToken(variables?: Readonly<Record<string, unknown>>): Promise<unknown>;
  requestToken(variables?: Readonly<Record<string, unknown>>): Promise<unknown>;
  inviteToCall(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  moderateCall(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  sendCallEvent(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  recoverMedia(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  requestJoinCall(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  startTranscript(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  stopTranscript(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  getTranscribing(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  getGuestJoinBlocked(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  unlockXNumber(variables: Readonly<Record<string, unknown>>): Promise<unknown>;
  batchJoin(
    payload: Readonly<Record<string, unknown>>,
    options?: { readonly url?: string; readonly signal?: AbortSignal },
  ): AsyncGenerator<unknown, void, void>;
  connectSignaling(
    wsUrl?: string,
    options?: {
      readonly headers?: Readonly<Record<string, string>>;
      readonly protocols?: string | readonly string[];
    },
  ): Promise<XCallSignalSession>;
}

export function createXCallsNamespace(core: ClientCore): XCallsNamespace {
  return {
    async discoverRemote(manifestUrl = DEFAULT_XCALLS_MANIFEST_URL) {
      const [calls, chat] = await Promise.all([
        discoverFederatedRemote(manifestUrl),
        discoverFederatedRemote(DEFAULT_XCHAT_MANIFEST_URL),
      ]);
      try {
        if (calls) core.catalog.mergeOperations(calls.operations);
        if (chat) core.catalog.mergeOperations(chat.operations);
      } catch {
        // Main catalog may not be loaded yet.
      }
      return [calls, chat];
    },

    startCall: (variables) =>
      core.graphql("xCallsStartCall", { method: "POST", requireAuth: true, variables }),
    joinCall: (variables) =>
      core.graphql("xCallsJoinCall", { method: "POST", requireAuth: true, variables }),
    leaveCall: (variables) =>
      core.graphql("xCallsLeaveCall", { method: "POST", requireAuth: true, variables }),
    getPreJoinData: (variables) =>
      core.graphql("xCallsGetCallPreJoinData", { requireAuth: true, variables }),
    generateAuthToken: (variables = {}) =>
      core.graphql("xCallsGenerateAuthToken", { method: "POST", requireAuth: true, variables }),
    requestToken: (variables = {}) =>
      core.graphql("xCallsRequestToken", { method: "POST", requireAuth: true, variables }),
    inviteToCall: (variables) =>
      core.graphql("xCallsInviteToCall", { method: "POST", requireAuth: true, variables }),
    moderateCall: (variables) =>
      core.graphql("xCallsModerateCall", { method: "POST", requireAuth: true, variables }),
    sendCallEvent: (variables) =>
      core.graphql("xCallsSendCallEvent", { method: "POST", requireAuth: true, variables }),
    recoverMedia: (variables) =>
      core.graphql("xCallsRecoverMedia", { method: "POST", requireAuth: true, variables }),
    requestJoinCall: (variables) =>
      core.graphql("xCallsRequestJoinCall", { method: "POST", requireAuth: true, variables }),
    startTranscript: (variables) =>
      core.graphql("xCallsStartTranscript", { method: "POST", requireAuth: true, variables }),
    stopTranscript: (variables) =>
      core.graphql("xCallsStopTranscript", { method: "POST", requireAuth: true, variables }),
    getTranscribing: (variables) =>
      core.graphql("xCallsGetCallTranscribing", { requireAuth: true, variables }),
    getGuestJoinBlocked: (variables) =>
      core.graphql("xCallsGetGuestJoinBlocked", { requireAuth: true, variables }),
    unlockXNumber: (variables) =>
      core.graphql("xCallsUnlockXNumber", { method: "POST", requireAuth: true, variables }),

    batchJoin(payload, options = {}) {
      const body = {
        batch_id: `b_join_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`,
        ...payload,
      };
      return core.streamNdjson<unknown>({
        method: "POST",
        url: options.url ?? DEFAULT_XCALLS_BATCH_URL,
        requireAuth: true,
        signTransactionId: true,
        headers: {
          accept: "application/x-ndjson, application/json",
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: options.signal,
      });
    },

    async connectSignaling(wsUrl = DEFAULT_XCHAT_WS_URL, options) {
      const socket = await core.openWebSocket(wsUrl, options);
      const send = (payload: Record<string, unknown>): void => {
        socket.send(JSON.stringify(payload));
      };
      return {
        socket,
        sendOffer: (callId, sdp) => send({ type: "offer", call_id: callId, sdp }),
        sendAnswer: (callId, sdp) => send({ type: "answer", call_id: callId, sdp }),
        sendIceCandidate: (callId, candidate) =>
          send({ type: "ice_candidate", call_id: callId, candidate }),
        hangup: (callId, reason) =>
          send({ type: "hangup", call_id: callId, ...(reason ? { reason } : {}) }),
        close: () => socket.close(),
      };
    },
  };
}
