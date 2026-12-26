import { parseTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface BookmarksNamespace {
  list(options?: PageOptions): Promise<TimelinePage<Tweet>>;
  search(query: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  add(tweetId: string): Promise<unknown>;
  remove(tweetId: string): Promise<unknown>;
  folders(options?: { readonly cursor?: string }): Promise<unknown>;
  folderTweets(folderId: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  addToFolder(folderId: string, tweetId: string): Promise<unknown>;
  removeFromFolder(folderId: string, tweetId: string): Promise<unknown>;
  createFolder(name: string): Promise<unknown>;
  renameFolder(folderId: string, name: string): Promise<unknown>;
  deleteFolder(folderId: string): Promise<unknown>;
  clearAll(): Promise<unknown>;
}

export function createBookmarksNamespace(core: ClientCore): BookmarksNamespace {
  return {
    async list(options = {}) {
      const raw = await core.graphql(["BookmarkTimeline", "Bookmarks"], {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    async search(query, options = {}) {
      const raw = await core.graphql(["bookmarkSearchQuery", "BookmarkSearchTimeline"], {
        requireAuth: true,
        variables: {
          rawQuery: query,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    add(tweetId) {
      return core.graphql(["BookmarkAdd", "CreateBookmark"], {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    remove(tweetId) {
      return core.graphql(["BookmarkDelete", "DeleteBookmark"], {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      });
    },

    folders(options = {}) {
      return core.graphql(["bookmarkFolderPagesQuery", "bookmarksAddToFolderFoldersQuery"], {
        requireAuth: true,
        variables: options.cursor ? { cursor: options.cursor } : {},
      });
    },

    async folderTweets(folderId, options = {}) {
      const raw = await core.graphql("bookmarkCollectionQuery", {
        requireAuth: true,
        variables: {
          bookmarkCollectionId: folderId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    addToFolder(folderId, tweetId) {
      return core.graphql("bookmarksAddToFolderPutMutation", {
        method: "POST",
        requireAuth: true,
        variables: { folderId, tweetId },
      });
    },

    removeFromFolder(folderId, tweetId) {
      return core.graphql("bookmarksAddToFolderRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { folderId, tweetId },
      });
    },

    createFolder(name) {
      return core.graphql(["bookmarksCreateFolderModalMutation", "BookmarkFolderCreate"], {
        method: "POST",
        requireAuth: true,
        variables: { name },
      });
    },

    renameFolder(folderId, name) {
      return core.graphql("bookmarksFolderModalsEditMutation", {
        method: "POST",
        requireAuth: true,
        variables: { bookmarkCollectionId: folderId, name },
      });
    },

    deleteFolder(folderId) {
      return core.graphql(["bookmarksFolderModalsDeleteMutation", "BookmarkFolderDelete"], {
        method: "POST",
        requireAuth: true,
        variables: { bookmarkCollectionId: folderId, bookmark_collection_id: folderId, folderId },
      });
    },

    clearAll() {
      return core.graphql(["BookmarksAllDelete", "BookmarkAllDelete"], {
        method: "POST",
        requireAuth: true,
        variables: {},
      });
    },
  };
}
