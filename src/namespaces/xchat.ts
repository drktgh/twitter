import {
  decodeProtoFields,
  decryptAesGcm,
  encodeProtoFields,
  encryptAesGcm,
  type ProtoFieldValue,
} from "../crypto/e2ee.ts";
import { TwitterError } from "../errors.ts";
import type { ClientCore } from "./index.ts";

export interface XChatEnvelope {
  readonly plaintext: string;
  readonly senderId: string | null;
  readonly timestampMs: number | null;
}

export interface XChatNamespace {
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
    wsUrl?: string,
    options?: {
      readonly headers?: Readonly<Record<string, string>>;
      readonly protocols?: string | readonly string[];
    },
  ): Promise<WebSocket>;
}

export function createXChatNamespace(core: ClientCore): XChatNamespace {
  return {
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
      core.graphql("chatInviteHandoffQuery", { requireAuth: true, variables: { inviteId } }),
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
    unreadGrokBots: () => core.graphql("xchatUnreadCountShowAllGrokBotsQuery", { requireAuth: true }),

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
        fields.push({ fieldNumber: 4, wireType: 0, value: BigInt(Math.trunc(metadata.timestampMs)) });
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
        throw new TwitterError("Invalid XChat envelope: missing IV or ciphertext", "XCHAT_ENVELOPE_ERROR");
      }
      const plaintextBytes = await decryptAesGcm(sharedKey, iv, ciphertext);
      return { plaintext: dec.decode(plaintextBytes), senderId, timestampMs };
    },

    connectEvents: (wsUrl = "wss://api.x.com/2/xchat/ws", options) =>
      core.openWebSocket(wsUrl, options),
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
    async connectSignaling(wsUrl = "wss://api.x.com/2/xcalls/signal", options) {
      const socket = await core.openWebSocket(wsUrl, options);
      const send = (payload: Readonly<Record<string, unknown>>): void => {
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
