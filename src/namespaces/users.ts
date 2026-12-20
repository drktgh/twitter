import { parseTimeline, parseUser, parseUserTimeline } from "../models/parsers.ts";
import type { TimelinePage, Tweet, User } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import { getPath, type ClientCore } from "./index.ts";

export interface UsersNamespace {
  viewer(): Promise<User | null>;
  getByUsername(
    username: string,
    options?: { readonly withIdentity?: boolean; readonly providers?: Readonly<Record<string, unknown>> },
  ): Promise<User | null>;
  getById(
    userId: string,
    options?: { readonly providers?: Readonly<Record<string, unknown>> },
  ): Promise<User | null>;
  /** Resolve a `@username` or numeric user ID to a numeric user ID (cached bidirectionally). */
  resolveUserId(usernameOrId: string): Promise<string | null>;
  /** Resolve a numeric user ID or `@username` to a lowercase screen name (cached bidirectionally). */
  resolveUsername(userIdOrUsername: string): Promise<string | null>;
  tweets(
    username: string,
    options?: PageOptions & { readonly sortByMostLiked?: boolean },
  ): Promise<TimelinePage<Tweet>>;
  replies(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  highlights(
    username: string,
    options?: PageOptions & { readonly sortByMostLiked?: boolean },
  ): Promise<TimelinePage<Tweet>>;
  photos(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  videos(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  likes(userIdOrUsername: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  followers(username: string, options?: PageOptions): Promise<TimelinePage<User>>;
  following(username: string, options?: PageOptions): Promise<TimelinePage<User>>;
  follow(userId: string): Promise<User | null>;
  unfollow(userId: string): Promise<User | null>;
  block(userId: string): Promise<User | null>;
  unblock(userId: string): Promise<User | null>;
  mute(userId: string): Promise<User | null>;
  unmute(userId: string): Promise<User | null>;
}

function cleanHandle(username: string): string {
  return username.replace(/^@/, "");
}

function isNumericId(value: string): boolean {
  return /^\d+$/.test(value);
}

export function createUsersNamespace(core: ClientCore): UsersNamespace {
  const idToHandle = new Map<string, string>();
  const handleToId = new Map<string, string>();

  const cacheUser = (user: User | null): User | null => {
    if (user && user.id && user.username) {
      const lower = user.username.toLowerCase();
      idToHandle.set(user.id, lower);
      handleToId.set(lower, user.id);
    }
    return user;
  };

  const cacheUserPage = (page: TimelinePage<User>): TimelinePage<User> => {
    for (const user of page.items) cacheUser(user);
    return page;
  };

  const userTweets = async (
    op: string | readonly string[],
    username: string,
    options: PageOptions & { readonly sortByMostLiked?: boolean } = {},
  ): Promise<TimelinePage<Tweet>> => {
    const raw = await core.graphql(op, {
      variables: {
        screenName: cleanHandle(username),
        count: options.count ?? 20,
        ...(options.cursor ? { cursor: options.cursor } : {}),
        ...(options.sortByMostLiked !== undefined
          ? { sortByMostLiked: options.sortByMostLiked }
          : {}),
        ...options.variables,
      },
      providers: options.providers,
    });
    return parseTimeline(raw, { includeAds: options.includeAds });
  };

  const relationshipPost = async (path: string, userId: string): Promise<User | null> => {
    const raw = await core.rest(path, {
      method: "POST",
      contentType: "form",
      requireAuth: true,
      body: { user_id: userId },
    });
    return cacheUser(parseUser(raw));
  };

  const ns: UsersNamespace = {
    async viewer() {
      const raw = await core.graphql(["viewerQuery", "Viewer"], { requireAuth: true });
      const node =
        getPath(raw, "data", "viewer", "user_results", "result") ??
        getPath(raw, "data", "viewer_v2", "user_results", "result");
      return cacheUser(node ? parseUser(node) : null);
    },

    async getByUsername(username, options) {
      const raw = await core.graphql("UserByScreenName", {
        variables: {
          screenName: cleanHandle(username),
          withIdentity: options?.withIdentity ?? true,
        },
        providers: options?.providers,
      });
      const node =
        getPath(raw, "data", "user_result_by_screen_name", "result") ??
        getPath(raw, "data", "user", "result");
      return cacheUser(node ? parseUser(node) : null);
    },

    async getById(userId, options) {
      if (core.catalog.getOperation("setupProfileFlowSlotViewerProfileQuery")) {
        const raw = await core.graphql("setupProfileFlowSlotViewerProfileQuery", {
          variables: { restId: userId },
          providers: options?.providers,
        });
        const node =
          getPath(raw, "data", "user_result_by_rest_id", "result") ??
          getPath(raw, "data", "user", "result");
        return cacheUser(node ? parseUser(node) : null);
      }

      if (core.catalog.getOperation("UsersByRestIds")) {
        const raw = await core.graphql("UsersByRestIds", {
          variables: { userIds: [userId] },
          providers: options?.providers,
        });
        const usersList =
          getPath(raw, "data", "users") ?? getPath(raw, "data", "user_results_by_rest_ids");
        if (Array.isArray(usersList) && usersList.length > 0) {
          const first = usersList[0];
          const node = getPath(first, "result") ?? first;
          return cacheUser(node ? parseUser(node) : null);
        }
        return null;
      }

      const raw = await core.graphql(["UserByRestId", "intentFollowUserByRestIdQuery"], {
        variables: { userId, restId: userId },
        providers: options?.providers,
      });
      const node =
        getPath(raw, "data", "user_result_by_rest_id", "result") ??
        getPath(raw, "data", "user", "result");
      if (!node) return null;
      const parsed = parseUser(node);
      if (!parsed || !parsed.id || !parsed.name) {
        const rawScreenName =
          parsed?.username ||
          getPath(node, "core", "screen_name") ||
          getPath(node, "legacy", "screen_name");
        if (typeof rawScreenName === "string" && rawScreenName.length > 0) {
          const fullRaw = await core.graphql("UserByScreenName", {
            variables: { screenName: rawScreenName, withIdentity: true },
            providers: options?.providers,
          });
          const fullNode =
            getPath(fullRaw, "data", "user_result_by_screen_name", "result") ??
            getPath(fullRaw, "data", "user", "result");
          if (fullNode) return cacheUser(parseUser(fullNode));
        }
      }
      return cacheUser(parsed);
    },

    async resolveUserId(usernameOrId) {
      const cleaned = cleanHandle(usernameOrId.trim());
      if (!cleaned) return null;
      if (isNumericId(cleaned)) return cleaned;
      const cached = handleToId.get(cleaned.toLowerCase());
      if (cached) return cached;
      const user = await ns.getByUsername(cleaned);
      return user?.id ?? null;
    },

    async resolveUsername(userIdOrUsername) {
      const cleaned = cleanHandle(userIdOrUsername.trim());
      if (!cleaned) return null;
      if (!isNumericId(cleaned)) return cleaned.toLowerCase();
      const cached = idToHandle.get(cleaned);
      if (cached) return cached;
      const user = await ns.getById(cleaned);
      return user?.username.toLowerCase() ?? null;
    },

    tweets(username, options = {}) {
      return userTweets("UserTweets", username, {
        ...options,
        sortByMostLiked: options.sortByMostLiked ?? false,
      });
    },

    replies(username, options = {}) {
      return userTweets(["UserRepliesTimeline", "UserTweetsAndReplies"], username, options);
    },

    highlights(username, options = {}) {
      return userTweets("UserHighlightsTweets", username, {
        ...options,
        sortByMostLiked: options.sortByMostLiked ?? false,
      });
    },

    photos(username, options = {}) {
      return userTweets(["UserPhotoTimeline", "UserMedia"], username, options);
    },

    videos(username, options = {}) {
      return userTweets(["UserVideoTimeline", "UserMedia"], username, options);
    },

    async likes(userIdOrUsername, options = {}) {
      const resolvedId = await ns.resolveUserId(userIdOrUsername);
      const userId = resolvedId ?? cleanHandle(userIdOrUsername);
      const raw = await core.graphql(["likesQuery", "Likes"], {
        requireAuth: true,
        variables: {
          userId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },

    async followers(username, options = {}) {
      const raw = await core.graphql(["followersQuery", "Followers"], {
        requireAuth: true,
        variables: {
          screenName: cleanHandle(username),
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return cacheUserPage(parseUserTimeline(raw));
    },

    async following(username, options = {}) {
      const raw = await core.graphql(["followingQuery", "Following"], {
        requireAuth: true,
        variables: {
          screenName: cleanHandle(username),
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return cacheUserPage(parseUserTimeline(raw));
    },

    follow: (userId) => relationshipPost("/1.1/friendships/create.json", userId),
    unfollow: (userId) => relationshipPost("/1.1/friendships/destroy.json", userId),
    block: (userId) => relationshipPost("/1.1/blocks/create.json", userId),
    unblock: (userId) => relationshipPost("/1.1/blocks/destroy.json", userId),
    mute: (userId) => relationshipPost("/1.1/mutes/users/create.json", userId),
    unmute: (userId) => relationshipPost("/1.1/mutes/users/destroy.json", userId),
  };

  return ns;
}
