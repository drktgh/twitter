import type { SseEvent } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface DmsNamespace {
  inbox(options?: {
    readonly cursor?: string;
    readonly includeQuality?: boolean;
  }): Promise<unknown>;
  conversation(conversationId: string, options?: { readonly maxId?: string }): Promise<unknown>;
  send(
    conversationId: string,
    text: string,
    options?: { readonly mediaId?: string; readonly replyToMessageId?: string },
  ): Promise<unknown>;
  deleteMessage(messageId: string): Promise<unknown>;
  markRead(conversationId: string, lastReadEventId: string): Promise<unknown>;
  addReaction(conversationId: string, dmId: string, reactionKey: string): Promise<unknown>;
  removeReaction(conversationId: string, dmId: string, reactionKey: string): Promise<unknown>;
  updateRelationshipState(
    params: Readonly<Record<string, string | number | boolean>>,
  ): Promise<unknown>;
  updateLivePipelineSubscriptions(
    sessionId: string,
    options: {
      readonly subTopics?: readonly string[];
      readonly unsubTopics?: readonly string[];
    },
  ): Promise<unknown>;
  streamEvents(
    topics: readonly string[],
    options?: { readonly signal?: AbortSignal },
  ): AsyncGenerator<SseEvent, void, void>;
}

export function createDmsNamespace(core: ClientCore): DmsNamespace {
  return {
    inbox(options = {}) {
      return core.rest("/1.1/dm/inbox_initial_state.json", {
        method: "GET",
        requireAuth: true,
        query: {
          include_cards: 1,
          nsfw_filtering_enabled: false,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.includeQuality !== undefined
            ? { include_quality: options.includeQuality ? "all" : "low" }
            : {}),
        },
      });
    },

    conversation(conversationId, options = {}) {
      return core.rest(`/1.1/dm/conversation/${encodeURIComponent(conversationId)}.json`, {
        method: "GET",
        requireAuth: true,
        query: options.maxId ? { max_id: options.maxId } : {},
      });
    },

    send(conversationId, text, options = {}) {
      return core.rest("/1.1/dm/new2.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: {
          conversation_id: conversationId,
          text,
          request_id: crypto.randomUUID(),
          cards_platform: "Web-12",
          include_cards: 1,
          ...(options.mediaId ? { media_id: options.mediaId } : {}),
          ...(options.replyToMessageId ? { reply_to_dm_id: options.replyToMessageId } : {}),
        },
      });
    },

    deleteMessage(messageId) {
      return core.rest("/1.1/dm/conversation/delete.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { message_id: messageId },
      });
    },

    markRead(conversationId, lastReadEventId) {
      return core.rest(
        `/1.1/dm/conversation/${encodeURIComponent(conversationId)}/mark_read.json`,
        {
          method: "POST",
          contentType: "form",
          requireAuth: true,
          body: { last_read_event_id: lastReadEventId },
        },
      );
    },

    addReaction(conversationId, dmId, reactionKey) {
      return core.rest("/1.1/dm/reaction/new.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: {
          conversation_id: conversationId,
          dm_id: dmId,
          reaction_key: reactionKey,
        },
      });
    },

    removeReaction(conversationId, dmId, reactionKey) {
      return core.rest("/1.1/dm/reaction/delete.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: {
          conversation_id: conversationId,
          dm_id: dmId,
          reaction_key: reactionKey,
        },
      });
    },

    updateRelationshipState(params) {
      return core.rest("/1.1/dm/user/update_relationship_state.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: params,
      });
    },

    updateLivePipelineSubscriptions(sessionId, options) {
      return core.rest("/1.1/live_pipeline/update_subscriptions", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        headers: { "LivePipeline-Session": sessionId },
        body: {
          ...(options.subTopics ? { sub_topics: options.subTopics.join(",") } : {}),
          ...(options.unsubTopics ? { unsub_topics: options.unsubTopics.join(",") } : {}),
        },
      });
    },

    streamEvents(topics, options = {}) {
      const url = new URL("https://api.x.com/1.1/live_pipeline/events");
      for (const topic of topics) {
        url.searchParams.append("topic", topic);
      }
      return core.streamSse({
        method: "GET",
        url: url.toString(),
        requireAuth: true,
        signTransactionId: true,
        headers: { accept: "text/event-stream" },
        signal: options.signal,
      });
    },
  };
}
