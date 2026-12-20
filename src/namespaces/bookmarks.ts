import { parseTimeline } from "../models/parsers.ts";
import type { TimelinePage, Tweet } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface BookmarksNamespace {
  list(options?: PageOptions): Promise<TimelinePage<Tweet>>;
  search(query: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  add(tweetId: string): Promise<unknown>;
  remove(tweetId: string): Promise<unknown>;
  createFolder(name: string): Promise<unknown>;
  deleteFolder(folderId: string): Promise<unknown>;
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

    createFolder(name) {
      return core.graphql(["bookmarksCreateFolderModalMutation", "BookmarkFolderCreate"], {
        method: "POST",
        requireAuth: true,
        variables: { name },
      });
    },

    deleteFolder(folderId) {
      return core.graphql(["bookmarksFolderModalsDeleteMutation", "BookmarkFolderDelete"], {
        method: "POST",
        requireAuth: true,
        variables: { bookmark_collection_id: folderId, folderId },
      });
    },
  };
}
