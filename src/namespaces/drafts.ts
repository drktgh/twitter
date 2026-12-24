import type { ClientCore } from "./index.ts";

export interface DraftsNamespace {
  list(): Promise<unknown>;
  save(postTweetRequest: Readonly<Record<string, unknown>>): Promise<unknown>;
  delete(draftTweetIds: readonly string[]): Promise<unknown>;
  scheduled(): Promise<unknown>;
  schedule(
    executeAt: number,
    postTweetRequest: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  deleteScheduled(scheduledTweetId: string): Promise<unknown>;
}

export function createDraftsNamespace(core: ClientCore): DraftsNamespace {
  return {
    list: () => core.graphql("draftPostsQuery", { requireAuth: true }),
    save: (postTweetRequest) =>
      core.graphql("saveDraftTweetCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { post_tweet_request: postTweetRequest },
      }),
    delete: (draftTweetIds) =>
      core.graphql("deleteDraftTweetsMutation", {
        method: "POST",
        requireAuth: true,
        variables: { draft_tweet_ids: [...draftTweetIds] },
      }),
    scheduled: () => core.graphql("scheduledPostsQuery", { requireAuth: true }),
    schedule: (executeAt, postTweetRequest) =>
      core.graphql("scheduleTweetCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { execute_at: executeAt, post_tweet_request: postTweetRequest },
      }),
    deleteScheduled: (scheduledTweetId) =>
      core.graphql("deleteScheduledTweetMutation", {
        method: "POST",
        requireAuth: true,
        variables: { scheduled_tweet_id: scheduledTweetId },
      }),
  };
}
