import type { ClientCore } from "./index.ts";

export interface HandlesNamespace {
  drops(limit?: number): Promise<unknown>;
  get(handle: string): Promise<unknown>;
  viewer(): Promise<unknown>;
  requests(limit?: number): Promise<unknown>;
  watch(handle: string): Promise<unknown>;
  unwatch(watchlistId: string): Promise<unknown>;
  watchStatus(handle: string): Promise<unknown>;
  watchlist(limit?: number): Promise<unknown>;
}

export function createHandlesNamespace(core: ClientCore): HandlesNamespace {
  return {
    drops: (limit = 20) =>
      core.graphql("dropsListQuery", { requireAuth: true, variables: { limit } }),
    get: (handle) =>
      core.graphql("handlePageQuery", {
        requireAuth: true,
        variables: { handle: handle.replace(/^@/, "") },
      }),
    viewer: () => core.graphql("handlesViewerQuery", { requireAuth: true }),
    requests: (limit = 20) =>
      core.graphql("requestsListQuery", { requireAuth: true, variables: { limit } }),
    watch: (handle) =>
      core.graphql("watchButtonAddMutation", {
        method: "POST",
        requireAuth: true,
        variables: { handle: handle.replace(/^@/, "") },
      }),
    unwatch: (watchlistId) =>
      core.graphql("watchButtonRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { watchlistId },
      }),
    watchStatus: (handle) =>
      core.graphql("watchButtonRefetchQuery", {
        requireAuth: true,
        variables: { handle: handle.replace(/^@/, "") },
      }),
    watchlist: (limit = 50) =>
      core.graphql("watchlistListQuery", { requireAuth: true, variables: { limit } }),
  };
}
