import { parseList, parseTimeline, parseUserTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet, TwitterList, User } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface ListUpdateOptions {
  readonly name?: string;
  readonly description?: string;
  readonly isPrivate?: boolean;
}

export interface ListsNamespace {
  get(listId: string): Promise<TwitterList | null>;
  create(
    name: string,
    options?: { readonly description?: string; readonly isPrivate?: boolean },
  ): Promise<TwitterList | null>;
  update(listId: string, options: ListUpdateOptions): Promise<TwitterList | null>;
  delete(listId: string): Promise<unknown>;
  tweets(listId: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  members(listId: string, options?: PageOptions): Promise<TimelinePage<User>>;
  subscribers(listId: string, options?: PageOptions): Promise<TimelinePage<User>>;
  addMember(listId: string, userId: string): Promise<unknown>;
  removeMember(listId: string, userId: string): Promise<unknown>;
  owned(username?: string, options?: PageOptions): Promise<unknown>;
  memberships(username: string, options?: PageOptions): Promise<unknown>;
  discover(options?: PageOptions): Promise<unknown>;
  search(query: string): Promise<unknown>;
  pin(listId: string): Promise<unknown>;
  unpin(listId: string): Promise<unknown>;
  setBanner(listId: string, mediaId: string): Promise<unknown>;
  deleteBanner(listId: string): Promise<unknown>;
  subscribe(listId: string): Promise<unknown>;
  unsubscribe(listId: string): Promise<unknown>;
}

export function createListsNamespace(core: ClientCore): ListsNamespace {
  return {
    async get(listId) {
      const raw = await core.graphql(["ListByIdQuery", "ListByRestId"], {
        variables: { listId },
      });
      return parseList(raw);
    },

    async create(name, options = {}) {
      const raw = await core.graphql(["ListCreate", "CreateList"], {
        method: "POST",
        requireAuth: true,
        variables: {
          name,
          description: options.description ?? "",
          isPrivate: options.isPrivate ?? false,
        },
      });
      return parseList(raw);
    },

    async update(listId, options) {
      const raw = await core.graphql(["listEditSlotUpdateMutation", "UpdateList"], {
        method: "POST",
        requireAuth: true,
        variables: {
          listId,
          ...(options.name !== undefined ? { name: options.name } : {}),
          ...(options.description !== undefined ? { description: options.description } : {}),
          ...(options.isPrivate !== undefined ? { isPrivate: options.isPrivate } : {}),
        },
      });
      return parseList(raw);
    },

    delete(listId) {
      return core.graphql(["listEditSlotDeleteMutation", "DeleteList"], {
        method: "POST",
        requireAuth: true,
        variables: { listId },
      });
    },

    async tweets(listId, options = {}) {
      const raw = await core.graphql("ListTimeline", {
        variables: {
          listId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    async members(listId, options = {}) {
      const raw = await core.graphql(["listMembersQuery", "ListMembers"], {
        variables: {
          listId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseUserTimeline(raw);
    },

    async subscribers(listId, options = {}) {
      const raw = await core.graphql("listSubscribersQuery", {
        variables: {
          listId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseUserTimeline(raw);
    },

    addMember(listId, userId) {
      return core.graphql("ListMemberAdd", {
        method: "POST",
        requireAuth: true,
        variables: { listId, userId },
      });
    },

    removeMember(listId, userId) {
      return core.graphql(["setListMembershipRemoveMutation", "ListRemoveMember"], {
        method: "POST",
        requireAuth: true,
        variables: { listId, userId },
      });
    },

    owned(username, options = {}) {
      if (username) {
        return core.graphql("userListsQuery", {
          variables: {
            screenName: username.replace(/^@/, ""),
            count: options.count ?? 20,
            ...(options.cursor ? { cursor: options.cursor } : {}),
            ...options.variables,
          },
          providers: options.providers,
        });
      }
      return core.graphql("listsManagementQuery", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
    },

    memberships(username, options = {}) {
      return core.graphql("listsMembershipsQuery", {
        variables: {
          screenName: username.replace(/^@/, ""),
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
    },

    discover(options = {}) {
      return core.graphql("ListsDiscovery", {
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
    },

    search(query) {
      return core.graphql("listSearchBoxQuery", {
        variables: { query },
      });
    },

    pin(listId) {
      return core.graphql("pinListButtonPinMutation", {
        method: "POST",
        requireAuth: true,
        variables: { listId },
      });
    },

    unpin(listId) {
      return core.graphql("pinListButtonUnpinMutation", {
        method: "POST",
        requireAuth: true,
        variables: { listId },
      });
    },

    setBanner(listId, mediaId) {
      return core.graphql("listBannerFieldPutMutation", {
        method: "POST",
        requireAuth: true,
        variables: { listId, mediaId },
      });
    },

    deleteBanner(listId) {
      return core.graphql("listEditSlotDeleteBannerMutation", {
        method: "POST",
        requireAuth: true,
        variables: { listId },
      });
    },

    subscribe(listId) {
      return core.graphql(["followListButtonSubscribeMutation", "ListSubscribe"], {
        method: "POST",
        requireAuth: true,
        variables: { listId },
      });
    },

    unsubscribe(listId) {
      return core.graphql(["followListButtonUnsubscribeMutation", "ListUnsubscribe"], {
        method: "POST",
        requireAuth: true,
        variables: { listId },
      });
    },
  };
}
