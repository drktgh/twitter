import type { ClientCore } from "./index.ts";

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
}

export function createSpacesNamespace(core: ClientCore): SpacesNamespace {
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
        variables: { action, lifecycle_token: lifecycleToken },
      }),
  };
}
