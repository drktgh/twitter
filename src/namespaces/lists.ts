import { parseList, parseUserTimeline } from "../models/parsers.ts";
import type { TimelinePage, TwitterList, User } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface ListUpdateOptions {
  readonly name?: string;
  readonly description?: string;
  readonly isPrivate?: boolean;
}

export interface ListsNamespace {
  get(listId: string): Promise<TwitterList | null>;
  create(name: string, options?: { readonly description?: string; readonly isPrivate?: boolean }): Promise<TwitterList | null>;
  update(listId: string, options: ListUpdateOptions): Promise<TwitterList | null>;
  delete(listId: string): Promise<unknown>;
  members(listId: string, options?: PageOptions): Promise<TimelinePage<User>>;
  removeMember(listId: string, userId: string): Promise<unknown>;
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

    removeMember(listId, userId) {
      return core.graphql(["setListMembershipRemoveMutation", "ListRemoveMember"], {
        method: "POST",
        requireAuth: true,
        variables: { listId, userId },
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
