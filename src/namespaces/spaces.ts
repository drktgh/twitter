import { getPath, type ClientCore } from "./index.ts";

export const PROXSEE_HOST = "https://proxsee.pscp.tv";
export const GUEST_PSCP_HOST = "https://guest.pscp.tv";
export const PROXSEE_VENDOR_ID = "m5-proxsee-login-a2011357b73e";

function proxseeHeaders(): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-attempt": "1",
    "x-idempotence": String(Date.now()),
    "x-periscope-user-agent": "Twitter/m5",
  };
}

export interface JanusVideoRoomClient {
  createSession(): Promise<unknown>;
  attach(sessionId: string | number, plugin?: string): Promise<unknown>;
  pollEvents(
    sessionId: string | number,
    options?: { readonly maxev?: number; readonly timeoutMs?: number },
  ): Promise<unknown>;
  createRoom(
    sessionId: string | number,
    handleId: string | number,
    body?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  join(
    sessionId: string | number,
    handleId: string | number,
    ptype: "publisher" | "subscriber",
    body?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  configure(
    sessionId: string | number,
    handleId: string | number,
    body: Readonly<Record<string, unknown>>,
    jsep?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  subscribe(
    sessionId: string | number,
    handleId: string | number,
    streams: readonly unknown[],
  ): Promise<unknown>;
  start(
    sessionId: string | number,
    handleId: string | number,
    jsep: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  trickle(
    sessionId: string | number,
    handleId: string | number,
    candidate: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  leave(sessionId: string | number, handleId: string | number): Promise<unknown>;
  detach(sessionId: string | number, handleId: string | number): Promise<unknown>;
  destroy(sessionId: string | number): Promise<unknown>;
}

export interface SpacesNamespace {
  get(spaceId: string, options?: { readonly includePeek?: boolean }): Promise<unknown>;
  subscribe(audioSpaceId: string): Promise<unknown>;
  broadcast(
    broadcastId: string,
    options?: {
      readonly withCard?: boolean;
      readonly withCardDetails?: boolean;
      readonly withChatPanel?: boolean;
      readonly withDock?: boolean;
      readonly withPage?: boolean;
    },
  ): Promise<unknown>;
  latestBroadcast(screenName: string): Promise<unknown>;
  exploreLive(): Promise<unknown>;
  sendChat(input: Readonly<Record<string, unknown>>): Promise<unknown>;
  muteChatUser(input: Readonly<Record<string, unknown>>): Promise<unknown>;
  unmuteChatUser(input: Readonly<Record<string, unknown>>): Promise<unknown>;
  removeChatMessage(input: Readonly<Record<string, unknown>>): Promise<unknown>;
  reactToMessage(input: Readonly<Record<string, unknown>>): Promise<unknown>;
  clipComposer(broadcastId: string): Promise<unknown>;
  clipEditor(broadcastId: string): Promise<unknown>;
  updateTitle(broadcastId: string, title: string): Promise<unknown>;
  viewerSession(action: string, lifecycleToken: string): Promise<unknown>;
  /** Authenticate with Proxsee via `proxseeSpacesLoginQuery` -> `POST /api/v2/loginTwitterToken`. */
  proxseeLogin(options?: { readonly host?: string; readonly vendorId?: string }): Promise<{
    readonly cookie: string | null;
    readonly loginResponse: unknown;
  }>;
  /** Fetch WebRTC ICE/TURN servers from Proxsee (`turnServers` or limited `twitter/turnServers`). */
  turnServers(
    cookie: string,
    options?: { readonly limited?: boolean; readonly host?: string },
  ): Promise<unknown>;
  /** Mint a GuestService authorization token from Proxsee (`authorizeToken`). */
  authorizeGuestToken(cookie: string, options?: { readonly host?: string }): Promise<unknown>;
  /** Call any `https://guest.pscp.tv/api/v1/<path>` endpoint with the guest token. */
  guestApi(
    path: string,
    guestToken: string,
    body?: Readonly<Record<string, unknown>>,
    options?: { readonly host?: string; readonly keepalive?: boolean },
  ): Promise<unknown>;
  joinAudioSpace(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  negotiateStream(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  publishStream(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  endStream(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  audioSpaceStatus(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  p2pCreate(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  p2pJoin(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  p2pPublish(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  p2pLeave(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  p2pStatus(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  sendSignaling(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  receiveSignaling(guestToken: string, body: Readonly<Record<string, unknown>>): Promise<unknown>;
  /** Create a Janus VideoRoom HTTP + long-poll signaling client bound to `webrtc_gw_url`. */
  createJanusClient(gatewayUrl: string, janusJwt: string): JanusVideoRoomClient;
}

export function createSpacesNamespace(core: ClientCore): SpacesNamespace {
  const tx = (): string => crypto.randomUUID().slice(0, 12);

  return {
    get: (spaceId, options = {}) =>
      core.graphql("AudioSpaceById", {
        variables: { spaceId, includePeek: options.includePeek ?? false },
      }),
    subscribe: (audioSpaceId) =>
      core.graphql("spaceCardSubscribeMutation", {
        method: "POST",
        requireAuth: true,
        variables: { audioSpaceId },
      }),
    broadcast: (broadcastId, options = {}) =>
      core.graphql("BroadcastQuery", {
        variables: {
          broadcastId,
          withCard: options.withCard ?? true,
          withCardDetails: options.withCardDetails ?? true,
          withChatPanel: options.withChatPanel ?? true,
          withDock: options.withDock ?? false,
          withPage: options.withPage ?? true,
        },
      }),
    latestBroadcast: (screenName) =>
      core.graphql("LatestBroadcastQuery", {
        variables: { screenName: screenName.replace(/^@/, "") },
      }),
    exploreLive: () => core.graphql("exploreLiveQuery"),
    sendChat: (input) =>
      core.graphql("broadcastChatSessionSendMutation", {
        method: "POST",
        requireAuth: true,
        variables: { input },
      }),
    muteChatUser: (input) =>
      core.graphql("broadcastChatModerationMuteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { input },
      }),
    unmuteChatUser: (input) =>
      core.graphql("broadcastChatModerationUnmuteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { input },
      }),
    removeChatMessage: (input) =>
      core.graphql("broadcastChatModerationRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { input },
      }),
    reactToMessage: (input) =>
      core.graphql("reactToMessageMutation", {
        method: "POST",
        requireAuth: true,
        variables: { input },
      }),
    clipComposer: (broadcastId) =>
      core.graphql("broadcastClipComposerQuery", {
        requireAuth: true,
        variables: { broadcast_id: broadcastId },
      }),
    clipEditor: (broadcastId) =>
      core.graphql("broadcastClipEditorQuery", {
        requireAuth: true,
        variables: { broadcastId },
      }),
    updateTitle: (broadcastId, title) =>
      core.graphql("broadcastPageTitleFormMutation", {
        method: "POST",
        requireAuth: true,
        variables: { broadcastId, title },
      }),
    viewerSession: (action, lifecycleToken) =>
      core.graphql("broadcastViewerSessionMutation", {
        method: "POST",
        requireAuth: true,
        keepalive: action === "Stop",
        variables: { action, lifecycle_token: lifecycleToken },
      }),

    async proxseeLogin(options = {}) {
      const gql = await core.graphql(["proxseeSpacesLoginQuery", "proxseeLoginQuery"], {
        requireAuth: true,
      });
      const jwt =
        getPath(gql, "data", "authenticate_periscope") ?? getPath(gql, "authenticate_periscope");
      const loginResponse = await core.rest("/api/v2/loginTwitterToken", {
        host: options.host ?? PROXSEE_HOST,
        method: "POST",
        contentType: "json",
        signTransactionId: false,
        requireAuth: false,
        headers: proxseeHeaders(),
        body: {
          jwt: typeof jwt === "string" ? jwt : "",
          vendor_id: options.vendorId ?? PROXSEE_VENDOR_ID,
          create_user: true,
        },
      });
      const cookie = getPath(loginResponse, "cookie");
      return {
        cookie: typeof cookie === "string" ? cookie : null,
        loginResponse,
      };
    },

    turnServers: (cookie, options = {}) =>
      core.rest(options.limited ? "/api/v2/twitter/turnServers" : "/api/v2/turnServers", {
        host: options.host ?? PROXSEE_HOST,
        method: "POST",
        contentType: "json",
        signTransactionId: false,
        requireAuth: false,
        headers: proxseeHeaders(),
        body: { cookie },
      }),

    authorizeGuestToken: (cookie, options = {}) =>
      core.rest("/api/v2/authorizeToken", {
        host: options.host ?? PROXSEE_HOST,
        method: "POST",
        contentType: "json",
        signTransactionId: false,
        requireAuth: false,
        headers: proxseeHeaders(),
        body: { cookie, service: "guest" },
      }),

    guestApi: (path, guestToken, body = {}, options = {}) =>
      core.rest(`/api/v1/${path.replace(/^\/+/, "")}`, {
        host: options.host ?? GUEST_PSCP_HOST,
        method: "POST",
        contentType: "json",
        signTransactionId: false,
        requireAuth: false,
        keepalive: options.keepalive,
        headers: {
          "content-type": "application/json",
          authorization: guestToken,
        },
        body,
      }),

    joinAudioSpace(guestToken, body) {
      return this.guestApi("audiospace/join", guestToken, body);
    },
    negotiateStream(guestToken, body) {
      return this.guestApi("audiospace/stream/negotiate", guestToken, body);
    },
    publishStream(guestToken, body) {
      return this.guestApi("audiospace/stream/publish", guestToken, body);
    },
    endStream(guestToken, body) {
      return this.guestApi("audiospace/stream/end", guestToken, body);
    },
    audioSpaceStatus(guestToken, body) {
      return this.guestApi("audiospace/call/status", guestToken, body);
    },
    p2pCreate(guestToken, body) {
      return this.guestApi("p2p/broadcast/create", guestToken, body);
    },
    p2pJoin(guestToken, body) {
      return this.guestApi("p2p/broadcast/join", guestToken, body);
    },
    p2pPublish(guestToken, body) {
      return this.guestApi("p2p/broadcast/publish", guestToken, body);
    },
    p2pLeave(guestToken, body) {
      return this.guestApi("p2p/broadcast/leave", guestToken, body, { keepalive: true });
    },
    p2pStatus(guestToken, body) {
      return this.guestApi("p2p/broadcast/status", guestToken, body);
    },
    sendSignaling(guestToken, body) {
      return this.guestApi("signaling/send", guestToken, body);
    },
    receiveSignaling(guestToken, body) {
      return this.guestApi("signaling/receive", guestToken, body);
    },

    createJanusClient(gatewayUrl, janusJwt) {
      const host = gatewayUrl.replace(/\/+$/, "");
      const headers = {
        "content-type": "application/json",
        authorization: janusJwt,
      };
      const post = (path: string, body: Readonly<Record<string, unknown>>): Promise<unknown> =>
        core.rest(path ? `${host}${path}` : host, {
          method: "POST",
          contentType: "json",
          signTransactionId: false,
          requireAuth: false,
          headers,
          body,
        });

      return {
        createSession: () => post("", { janus: "create", transaction: tx() }),
        attach: (sessionId, plugin = "janus.plugin.videoroom") =>
          post(`/${sessionId}`, { janus: "attach", plugin, transaction: tx() }),
        pollEvents: (sessionId, options = {}) =>
          core.rest(`/${sessionId}`, {
            host,
            method: "GET",
            query: { maxev: options.maxev ?? 1 },
            timeoutMs: options.timeoutMs ?? 32_000,
            signTransactionId: false,
            requireAuth: false,
            headers: { authorization: janusJwt },
          }),
        createRoom: (sessionId, handleId, body = {}) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "message",
            transaction: tx(),
            body: {
              request: "create",
              audiocodec: "opus",
              videocodec: "h264",
              h264_profile: "42e01f",
              transport_wide_cc_ext: true,
              app_component: "audio-room",
              ...body,
            },
          }),
        join: (sessionId, handleId, ptype, body = {}) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "message",
            transaction: tx(),
            body: { request: "join", ptype, ...body },
          }),
        configure: (sessionId, handleId, body, jsep) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "message",
            transaction: tx(),
            body: { request: "configure", ...body },
            ...(jsep ? { jsep } : {}),
          }),
        subscribe: (sessionId, handleId, streams) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "message",
            transaction: tx(),
            body: { request: "subscribe", streams },
          }),
        start: (sessionId, handleId, jsep) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "message",
            transaction: tx(),
            body: { request: "start" },
            jsep,
          }),
        trickle: (sessionId, handleId, candidate) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "trickle",
            transaction: tx(),
            candidate,
          }),
        leave: (sessionId, handleId) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "message",
            transaction: tx(),
            body: { request: "leave" },
          }),
        detach: (sessionId, handleId) =>
          post(`/${sessionId}/${handleId}`, {
            janus: "detach",
            transaction: tx(),
          }),
        destroy: (sessionId) =>
          post(`/${sessionId}`, {
            janus: "destroy",
            transaction: tx(),
          }),
      };
    },
  };
}
