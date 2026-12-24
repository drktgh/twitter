import type { ClientCore } from "./index.ts";

export interface ArticlesNamespace {
  getByEntityId(articleEntityId: string): Promise<unknown>;
  getByTweetId(restId: string): Promise<unknown>;
  readerMode(restId: string): Promise<unknown>;
  list(
    userId: string,
    options?: { readonly count?: number; readonly lifecycle?: string },
  ): Promise<unknown>;
  createDraft(title: string, contentState: unknown): Promise<unknown>;
  updateTitle(articleEntityId: string, title: string): Promise<unknown>;
  updateContent(articleEntity: string, contentState: unknown): Promise<unknown>;
  updateCover(articleEntityId: string, coverMedia: unknown): Promise<unknown>;
  publish(
    articleEntityId: string,
    options?: {
      readonly conversationControl?: string;
      readonly tweetText?: string;
      readonly visibilitySetting?: string;
    },
  ): Promise<unknown>;
  unpublish(articleEntityId: string): Promise<unknown>;
  delete(articleEntityId: string): Promise<unknown>;
}

export function createArticlesNamespace(core: ClientCore): ArticlesNamespace {
  return {
    getByEntityId: (articleEntityId) =>
      core.graphql("ArticleByEntityIdQuery", { variables: { articleEntityId } }),
    getByTweetId: (restId) => core.graphql("ArticleByTweetId", { variables: { restId } }),
    readerMode: (restId) =>
      core.graphql("articleReaderModeByTweetIdQuery", { variables: { restId } }),
    list: (userId, options = {}) =>
      core.graphql("articleComposerListQuery", {
        requireAuth: true,
        variables: {
          userId,
          count: options.count ?? 20,
          lifecycle: options.lifecycle ?? "Draft",
        },
      }),
    createDraft: (title, contentState) =>
      core.graphql("articleComposerCreateDraftMutation", {
        method: "POST",
        requireAuth: true,
        variables: { title, content_state: contentState },
      }),
    updateTitle: (articleEntityId, title) =>
      core.graphql("articleComposerUpdateTitleMutation", {
        method: "POST",
        requireAuth: true,
        variables: { articleEntityId, title },
      }),
    updateContent: (articleEntity, contentState) =>
      core.graphql("articleComposerUpdateContentMutation", {
        method: "POST",
        requireAuth: true,
        variables: { article_entity: articleEntity, content_state: contentState },
      }),
    updateCover: (articleEntityId, coverMedia) =>
      core.graphql("articleComposerUpdateCoverMutation", {
        method: "POST",
        requireAuth: true,
        variables: { articleEntityId, coverMedia },
      }),
    publish: (articleEntityId, options = {}) =>
      core.graphql("articleComposerPublishMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          articleEntityId,
          ...(options.conversationControl
            ? { conversationControl: options.conversationControl }
            : {}),
          ...(options.tweetText ? { tweetText: options.tweetText } : {}),
          ...(options.visibilitySetting ? { visibilitySetting: options.visibilitySetting } : {}),
        },
      }),
    unpublish: (articleEntityId) =>
      core.graphql("articleComposerUnpublishMutation", {
        method: "POST",
        requireAuth: true,
        variables: { articleEntityId },
      }),
    delete: (articleEntityId) =>
      core.graphql("articleComposerDeleteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { articleEntityId },
      }),
  };
}
