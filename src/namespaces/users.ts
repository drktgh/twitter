import { parseTimeline, parseUser, parseUserTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet, User } from "../models/types.ts";
import { bytesToBase64 } from "../runtime/transport.ts";
import type { PageOptions } from "../types.ts";
import { getPath, type ClientCore } from "./index.ts";

export interface UsersNamespace {
  viewer(): Promise<User | null>;
  getByUsername(
    username: string,
    options?: {
      readonly withIdentity?: boolean;
      readonly providers?: Readonly<Record<string, unknown>>;
    },
  ): Promise<User | null>;
  getById(
    userId: string,
    options?: { readonly providers?: Readonly<Record<string, unknown>> },
  ): Promise<User | null>;
  getByIds(
    userIds: readonly string[],
    options?: { readonly providers?: Readonly<Record<string, unknown>> },
  ): Promise<readonly User[]>;
  about(username: string): Promise<unknown>;
  extendedProfile(): Promise<unknown>;
  parodyLabel(): Promise<unknown>;
  setParodyLabel(label: string): Promise<unknown>;
  /** Resolve a `@username` or numeric user ID to a numeric user ID (cached bidirectionally). */
  resolveUserId(usernameOrId: string): Promise<string | null>;
  /** Resolve a numeric user ID or `@username` to a lowercase screen name (cached bidirectionally). */
  resolveUsername(userIdOrUsername: string): Promise<string | null>;
  tweets(
    username: string,
    options?: PageOptions & { readonly sortByMostLiked?: boolean },
  ): Promise<TimelinePage<Tweet>>;
  articles(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  originals(
    username: string,
    options?: PageOptions & { readonly sortByMostLiked?: boolean },
  ): Promise<TimelinePage<Tweet>>;
  reposts(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  live(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  superFollowTweets(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  replies(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  highlights(
    username: string,
    options?: PageOptions & { readonly sortByMostLiked?: boolean },
  ): Promise<TimelinePage<Tweet>>;
  photos(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  videos(username: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  likes(userIdOrUsername: string, options?: PageOptions): Promise<TimelinePage<Tweet>>;
  followers(username: string, options?: PageOptions): Promise<TimelinePage<User>>;
  verifiedFollowers(username: string, options?: PageOptions): Promise<TimelinePage<User>>;
  followersYouFollow(username: string, options?: PageOptions): Promise<TimelinePage<User>>;
  following(username: string, options?: PageOptions): Promise<TimelinePage<User>>;
  acceptFollowRequest(userId: string): Promise<unknown>;
  denyFollowRequest(userId: string): Promise<unknown>;
  cancelFollowRequest(userId: string): Promise<unknown>;
  removeFollower(targetUserId: string): Promise<unknown>;
  follow(userId: string): Promise<User | null>;
  unfollow(userId: string): Promise<User | null>;
  block(userId: string): Promise<User | null>;
  unblock(userId: string): Promise<User | null>;
  mute(userId: string): Promise<User | null>;
  unmute(userId: string): Promise<User | null>;
  updateAvatar(mediaOrBase64: Uint8Array | string): Promise<User | null>;
  updateBanner(mediaOrBase64: Uint8Array | string): Promise<unknown>;
  mutedKeywords(): Promise<unknown>;
  createMutedKeyword(
    keyword: string,
    options?: {
      readonly muteSurfaces?: string;
      readonly muteOptions?: string;
      readonly durationMs?: number;
    },
  ): Promise<unknown>;
  updateMutedKeyword(
    id: string,
    options: Readonly<Record<string, string | number | boolean>>,
  ): Promise<unknown>;
  deleteMutedKeyword(ids: string | readonly string[]): Promise<unknown>;
  advancedMuteFilters(): Promise<unknown>;
  updateAdvancedMuteFilters(
    params: Readonly<Record<string, string | number | boolean>>,
  ): Promise<unknown>;
}

function cleanHandle(username: string): string {
  return username.replace(/^@/, "");
}

function isNumericId(value: string): boolean {
  return /^\d+$/.test(value);
}

const MAX_USER_CACHE_ENTRIES = 2_000;

export function createUsersNamespace(core: ClientCore): UsersNamespace {
  const idToHandle = new Map<string, string>();
  const handleToId = new Map<string, string>();

  const cacheUser = (user: User | null): User | null => {
    if (user && user.id && user.username) {
      const lower = user.username.toLowerCase();
      if (idToHandle.size >= MAX_USER_CACHE_ENTRIES && !idToHandle.has(user.id)) {
        const oldestId = idToHandle.keys().next().value;
        if (oldestId !== undefined) {
          const oldHandle = idToHandle.get(oldestId);
          idToHandle.delete(oldestId);
          if (oldHandle) handleToId.delete(oldHandle);
        }
      }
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
      const hasCatalogOp = (name: string): boolean => {
        try {
          return Boolean(core.catalog.getOperation(name));
        } catch {
          return false;
        }
      };

      if (hasCatalogOp("setupProfileFlowSlotViewerProfileQuery")) {
        const raw = await core.graphql("setupProfileFlowSlotViewerProfileQuery", {
          variables: { restId: userId },
          providers: options?.providers,
        });
        const node =
          getPath(raw, "data", "user_result_by_rest_id", "result") ??
          getPath(raw, "data", "user", "result");
        return cacheUser(node ? parseUser(node) : null);
      }

      if (hasCatalogOp("UsersByRestIds")) {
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

    async getByIds(userIds, options) {
      if (userIds.length === 0) return [];
      const raw = await core.graphql("UsersByRestIds", {
        variables: { userIds: [...userIds] },
        providers: options?.providers,
      });
      const list =
        getPath(raw, "data", "users") ?? getPath(raw, "data", "user_results_by_rest_ids");
      if (!Array.isArray(list)) return [];
      const out: User[] = [];
      for (const entry of list) {
        const node = getPath(entry, "result") ?? entry;
        const user = cacheUser(parseUser(node));
        if (user) out.push(user);
      }
      return out;
    },

    about(username) {
      return core.graphql("AboutAccountQuery", {
        variables: { screenName: cleanHandle(username) },
      });
    },

    extendedProfile() {
      return core.graphql("userExtendedProfileQuery", { requireAuth: true });
    },

    parodyLabel() {
      return core.graphql("AccountParodyRadioQuery", { requireAuth: true });
    },

    setParodyLabel(label) {
      return core.graphql("AccountParodyUpdateLabelMutation", {
        method: "POST",
        requireAuth: true,
        variables: { parodyProfileLabel: label },
      });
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

    articles(username, options = {}) {
      return userTweets("UserArticlesTweets", username, options);
    },

    originals(username, options = {}) {
      return userTweets("UserOriginalsTimeline", username, {
        ...options,
        sortByMostLiked: options.sortByMostLiked ?? false,
      });
    },

    reposts(username, options = {}) {
      return userTweets("UserRepostsTimeline", username, options);
    },

    live(username, options = {}) {
      return userTweets("UserLiveTimeline", username, options);
    },

    superFollowTweets(username, options = {}) {
      return userTweets("UserSuperFollowTweets", username, options);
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

    async verifiedFollowers(username, options = {}) {
      const raw = await core.graphql("verifiedFollowersQuery", {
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

    async followersYouFollow(username, options = {}) {
      const raw = await core.graphql("followersYouFollowQuery", {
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

    acceptFollowRequest(userId) {
      return core.graphql("acceptFollowRequestMutation", {
        method: "POST",
        requireAuth: true,
        variables: { userId },
      });
    },

    denyFollowRequest(userId) {
      return core.graphql("denyFollowRequestMutation", {
        method: "POST",
        requireAuth: true,
        variables: { userId },
      });
    },

    cancelFollowRequest(userId) {
      return core.graphql("cancelFollowRequestMutation", {
        method: "POST",
        requireAuth: true,
        variables: { userId },
      });
    },

    removeFollower(targetUserId) {
      return core.graphql("removeFollowerMutation", {
        method: "POST",
        requireAuth: true,
        variables: { targetUserId },
      });
    },

    follow: (userId) => relationshipPost("/1.1/friendships/create.json", userId),
    unfollow: (userId) => relationshipPost("/1.1/friendships/destroy.json", userId),
    block: (userId) => relationshipPost("/1.1/blocks/create.json", userId),
    unblock: (userId) => relationshipPost("/1.1/blocks/destroy.json", userId),
    mute: (userId) => relationshipPost("/1.1/mutes/users/create.json", userId),
    unmute: (userId) => relationshipPost("/1.1/mutes/users/destroy.json", userId),

    async updateAvatar(mediaOrBase64) {
      const image =
        typeof mediaOrBase64 === "string" ? mediaOrBase64 : bytesToBase64(mediaOrBase64);
      const raw = await core.rest("/1.1/account/update_profile_image.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { image },
      });
      return cacheUser(parseUser(raw));
    },

    updateBanner(mediaOrBase64) {
      const banner =
        typeof mediaOrBase64 === "string" ? mediaOrBase64 : bytesToBase64(mediaOrBase64);
      return core.rest("/1.1/account/update_profile_banner.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { banner },
      });
    },

    mutedKeywords() {
      return core.rest("/1.1/mutes/keywords/list.json", {
        method: "GET",
        requireAuth: true,
      });
    },

    createMutedKeyword(keyword, options = {}) {
      return core.rest("/1.1/mutes/keywords/create.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: {
          keyword,
          mute_surfaces: options.muteSurfaces ?? "notifications,home_timeline,tweet_replies",
          ...(options.muteOptions ? { mute_options: options.muteOptions } : {}),
          ...(options.durationMs !== undefined ? { duration: String(options.durationMs) } : {}),
        },
      });
    },

    updateMutedKeyword(id, options) {
      return core.rest("/1.1/mutes/keywords/update.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { id, ...options },
      });
    },

    deleteMutedKeyword(ids) {
      return core.rest("/1.1/mutes/keywords/destroy.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { ids: Array.isArray(ids) ? ids.join(",") : ids },
      });
    },

    advancedMuteFilters() {
      return core.rest("/1.1/mutes/advanced_filters.json", {
        method: "GET",
        requireAuth: true,
      });
    },

    updateAdvancedMuteFilters(params) {
      return core.rest("/1.1/mutes/advanced_filters.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: params,
      });
    },
  };

  return ns;
}
