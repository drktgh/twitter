import { TwitterError } from "../errors.ts";
import { noopLogger, type TwitterLogger } from "../logger.ts";
import type { TransportRequest, TwitterTransport } from "../types.ts";

/** Thrown when an Arena mutation attempts to target a user, tweet, list, or conversation outside the allowed group. */
export class ArenaSafetyError extends TwitterError {
  readonly targetKind: string;
  readonly targetValue: string;

  constructor(targetKind: string, targetValue: string, context?: string) {
    super(
      `Arena safety guard blocked ${targetKind} "${targetValue}"${context ? ` (${context})` : ""}`,
      "ARENA_SAFETY_ERROR",
    );
    this.name = "ArenaSafetyError";
    this.targetKind = targetKind;
    this.targetValue = targetValue;
  }
}

const ALLOWED_HOSTS = new Set<string>([
  "x.com",
  "www.x.com",
  "api.x.com",
  "upload.x.com",
  "jf.x.com",
  "caps.x.com",
  "chat.x.com",
  "call.x.com",
  "ton.x.com",
  "twitter.com",
  "api.twitter.com",
  "upload.twitter.com",
  "proxsee.pscp.tv",
  "guest.pscp.tv",
  "signer.pscp.tv",
]);

const MUTATION_EXEMPT_PATH_PATTERNS: readonly RegExp[] = [
  /^\/(?:i\/api\/)?1\.1\/account\/verify_password\.json$/i,
  /^\/(?:i\/api\/)?1\.1\/account\/settings\.json$/i,
  /^\/(?:i\/api\/)?1\.1\/account\/update_profile(?:_[a-z]+)?\.json$/i,
  /^\/(?:i\/api\/)?1\.1\/guest\/activate\.json$/i,
  /^\/(?:i\/api\/)?(?:1\.1\/|i\/)?media\/upload2?(?:\.json)?$/i,
  /^\/(?:i\/api\/1\.1\/)?onboarding\//i,
  /^\/(?:i\/api\/)?graphql\/[^/]+\/CreateWebSessionBind$/i,
  /^\/(?:i\/api\/)?graphql\/[^/]+\/GenerateXChatTokenMutation$/i,
  /^\/api\/v2\/(?:loginTwitterToken|turnServers|authorizeToken)$/i,
  /^\/(?:i\/api\/)?1\.1\/mutes\/keywords\/(?:create|update|destroy)\.json$/i,
];

const USER_ID_KEYS = new Set<string>([
  "user_id",
  "userId",
  "target_user_id",
  "targetUserId",
  "source_user_id",
  "sourceUserId",
  "dest_user_id",
  "destUserId",
  "blocked_user_id",
  "blockedUserId",
  "muted_user_id",
  "mutedUserId",
  "author_id",
  "authorId",
  "invitee_id",
  "inviteeId",
  "recipient_id",
  "recipientId",
  "member_user_id",
  "memberUserId",
  "receiver_twitter_user_id",
]);

const USER_LIST_KEYS = new Set<string>([
  "user_ids",
  "userIds",
  "participant_ids",
  "participantIds",
  "recipient_ids",
  "recipientIds",
  "member_ids",
  "memberIds",
]);
const HANDLE_KEYS = new Set<string>(["screen_name", "screenName", "handle"]);
const TWEET_ID_KEYS = new Set<string>([
  "tweet_id",
  "tweetId",
  "status_id",
  "statusId",
  "quoted_tweet_id",
  "quotedTweetId",
  "source_tweet_id",
  "sourceTweetId",
  "target_tweet_id",
  "targetTweetId",
  "focalTweetId",
  "repost_id",
  "in_reply_to_tweet_id",
  "in_reply_to_status_id",
  "previous_tweet_id",
]);
const LIST_ID_KEYS = new Set<string>(["list_id", "listId"]);
const FOLDER_ID_KEYS = new Set<string>([
  "folder_id",
  "folderId",
  "bookmark_collection_id",
  "bookmarkCollectionId",
]);
const CONVERSATION_ID_KEYS = new Set<string>([
  "conversation_id",
  "conversationId",
  "dm_conversation_id",
  "dmConversationId",
  "conv_id",
]);
const TEXT_MENTION_KEYS = new Set<string>(["tweet_text", "text", "status"]);
const MAX_INSPECT_DEPTH = 6;

/**
 * Tracks the exact allowed Arena member accounts and test artifacts created during a run.
 * Any mutation targeting a user, tweet, list, folder, or conversation not registered here
 * is rejected BEFORE it ever hits the network transport.
 */
export class ArenaGroupGuard {
  private readonly allowedHandles = new Set<string>();
  private readonly allowedUserIds = new Set<string>();
  private readonly ownedTweetIds = new Set<string>();
  private readonly ownedListIds = new Set<string>();
  private readonly ownedFolderIds = new Set<string>();
  private readonly ownedConversationIds = new Set<string>();

  registerMember(userId: string | null | undefined, handle: string | null | undefined): void {
    if (userId && userId.trim()) this.allowedUserIds.add(userId.trim());
    if (handle && handle.trim()) {
      this.allowedHandles.add(handle.trim().replace(/^@/, "").toLowerCase());
    }
  }

  registerOwnedTweet(tweetId: string): void {
    if (tweetId.trim()) this.ownedTweetIds.add(tweetId.trim());
  }

  registerOwnedList(listId: string): void {
    if (listId.trim()) this.ownedListIds.add(listId.trim());
  }

  registerOwnedFolder(folderId: string): void {
    if (folderId.trim()) this.ownedFolderIds.add(folderId.trim());
  }

  registerOwnedConversation(conversationId: string): void {
    if (conversationId.trim()) this.ownedConversationIds.add(conversationId.trim());
  }

  isAllowedUser(idOrHandle: string): boolean {
    const cleaned = idOrHandle.trim().replace(/^@/, "");
    if (!cleaned) return false;
    return this.allowedUserIds.has(cleaned) || this.allowedHandles.has(cleaned.toLowerCase());
  }

  isAllowedTweet(tweetId: string): boolean {
    return this.ownedTweetIds.has(tweetId.trim());
  }

  isAllowedList(listId: string): boolean {
    return this.ownedListIds.has(listId.trim());
  }

  isAllowedFolder(folderId: string): boolean {
    return this.ownedFolderIds.has(folderId.trim());
  }

  isAllowedConversation(conversationId: string): boolean {
    return this.ownedConversationIds.has(conversationId.trim());
  }

  assertAllowedUser(idOrHandle: string, context?: string): void {
    if (!this.isAllowedUser(idOrHandle)) {
      throw new ArenaSafetyError("user", idOrHandle, context);
    }
  }

  assertAllowedTweet(tweetId: string, context?: string): void {
    if (!this.isAllowedTweet(tweetId)) {
      throw new ArenaSafetyError("tweet", tweetId, context);
    }
  }

  assertAllowedList(listId: string, context?: string): void {
    if (!this.isAllowedList(listId)) {
      throw new ArenaSafetyError("list", listId, context);
    }
  }

  assertAllowedFolder(folderId: string, context?: string): void {
    if (!this.isAllowedFolder(folderId)) {
      throw new ArenaSafetyError("folder", folderId, context);
    }
  }

  assertAllowedConversation(conversationId: string, context?: string): void {
    if (!this.isAllowedConversation(conversationId)) {
      throw new ArenaSafetyError("conversation", conversationId, context);
    }
  }

  snapshot(): {
    readonly handles: readonly string[];
    readonly userIds: readonly string[];
    readonly ownedTweets: readonly string[];
    readonly ownedLists: readonly string[];
    readonly ownedFolders: readonly string[];
  } {
    return {
      handles: [...this.allowedHandles].sort(),
      userIds: [...this.allowedUserIds].sort(),
      ownedTweets: [...this.ownedTweetIds].sort(),
      ownedLists: [...this.ownedListIds].sort(),
      ownedFolders: [...this.ownedFolderIds].sort(),
    };
  }
}

function asRec(value: unknown): Readonly<Record<string, unknown>> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : null;
}

function inspectMentions(text: string, guard: ArenaGroupGuard, context: string): void {
  const re = /(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_]{1,15})\b/g;
  for (const m of text.matchAll(re)) {
    const handle = m[1];
    if (handle) guard.assertAllowedUser(handle, `${context}:mention`);
  }
}

function inspectObjectTargets(
  value: unknown,
  guard: ArenaGroupGuard,
  context: string,
  depth = 0,
): void {
  if (depth > MAX_INSPECT_DEPTH) {
    throw new ArenaSafetyError("payload", `depth>${MAX_INSPECT_DEPTH}`, context);
  }
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) inspectObjectTargets(item, guard, context, depth + 1);
    return;
  }

  const rec = asRec(value);
  if (!rec) return;

  for (const [key, val] of Object.entries(rec)) {
    if (typeof val === "string" || typeof val === "number") {
      const str = String(val).trim();
      if (!str) continue;
      if (USER_ID_KEYS.has(key) || HANDLE_KEYS.has(key)) {
        guard.assertAllowedUser(str, `${context}:${key}`);
      } else if (TWEET_ID_KEYS.has(key)) {
        guard.assertAllowedTweet(str, `${context}:${key}`);
      } else if (LIST_ID_KEYS.has(key)) {
        guard.assertAllowedList(str, `${context}:${key}`);
      } else if (FOLDER_ID_KEYS.has(key)) {
        guard.assertAllowedFolder(str, `${context}:${key}`);
      } else if (CONVERSATION_ID_KEYS.has(key)) {
        guard.assertAllowedConversation(str, `${context}:${key}`);
      } else if (
        key === "attachment_url" ||
        key === "card_uri" ||
        key === "quoted_tweet_permalink"
      ) {
        const match = /\/status\/(\d+)/.exec(str);
        if (match?.[1]) guard.assertAllowedTweet(match[1], `${context}:${key}`);
      } else if (TEXT_MENTION_KEYS.has(key) && typeof val === "string") {
        inspectMentions(val, guard, `${context}:${key}`);
      }
    } else if (Array.isArray(val) && USER_LIST_KEYS.has(key)) {
      for (const item of val) {
        if (typeof item === "string" || typeof item === "number") {
          guard.assertAllowedUser(String(item), `${context}:${key}`);
        }
      }
    } else if (val && typeof val === "object") {
      inspectObjectTargets(val, guard, context, depth + 1);
    }
  }
}

function inspectUrlTargets(parsed: URL, guard: ArenaGroupGuard, context: string): void {
  const queryObj: Record<string, string> = {};
  for (const [k, v] of parsed.searchParams.entries()) {
    queryObj[k] = v;
  }
  if (Object.keys(queryObj).length > 0) {
    inspectObjectTargets(queryObj, guard, `${context}:query`);
  }
  const statusMatch = /\/statuses\/(?:destroy|retweet|unretweet|show)\/(\d+)\.json$/i.exec(
    parsed.pathname,
  );
  if (statusMatch?.[1]) {
    guard.assertAllowedTweet(statusMatch[1], `${context}:path`);
  }
  const dmConvMatch = /\/dm\/conversation\/([A-Za-z0-9_-]+)\//i.exec(parsed.pathname);
  if (dmConvMatch?.[1]) {
    guard.assertAllowedConversation(dmConvMatch[1], `${context}:path`);
  }
}

function assertRequestSafe(
  req: Pick<TransportRequest, "method" | "url" | "formFields" | "body" | "headers">,
  guard: ArenaGroupGuard,
): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url);
  } catch {
    throw new ArenaSafetyError("url", req.url, "Invalid request URL");
  }
  const host = parsedUrl.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    throw new ArenaSafetyError("host", host, `${method} ${req.url}`);
  }
  if (MUTATION_EXEMPT_PATH_PATTERNS.some((re) => re.test(parsedUrl.pathname))) return;

  const context = `${method} ${parsedUrl.pathname}`;
  inspectUrlTargets(parsedUrl, guard, context);

  if (req.formFields) {
    inspectObjectTargets(req.formFields, guard, context);
  }

  if (typeof req.body === "string") {
    const trimmed = req.body.trim();
    if (trimmed.startsWith("{")) {
      let parsed: unknown = undefined;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        throw new ArenaSafetyError("payload", "invalid_json", context);
      }
      if (parsed !== undefined) {
        inspectObjectTargets(parsed, guard, context);
      }
    } else if (trimmed.includes("=")) {
      const formObj: Record<string, string> = {};
      for (const [k, v] of new URLSearchParams(trimmed).entries()) {
        formObj[k] = v;
      }
      if (Object.keys(formObj).length > 0) {
        inspectObjectTargets(formObj, guard, `${context}:form`);
      }
    }
  }
}

/**
 * Wrap any {@link TwitterTransport} so mutating requests targeting users, tweets, lists,
 * folders, or conversations outside the registered Arena group fail immediately with
 * {@link ArenaSafetyError}.
 */
export function wrapGuardedTransport(
  transport: TwitterTransport,
  guard: ArenaGroupGuard,
  logger: TwitterLogger = noopLogger,
): TwitterTransport {
  const check = (
    req: Pick<TransportRequest, "method" | "url" | "formFields" | "body" | "headers">,
  ): void => {
    try {
      assertRequestSafe(req, guard);
    } catch (err) {
      logger.warn(
        {
          method: req.method,
          url: req.url,
          reason: err instanceof Error ? err.message : String(err),
        },
        "arena guard blocked request",
      );
      throw err;
    }
  };
  return {
    get isAuthenticated(): boolean {
      return transport.isAuthenticated;
    },
    async request(req) {
      check(req);
      return transport.request(req);
    },
    ...(transport.signRequestHeaders
      ? {
          signRequestHeaders: async (req) => {
            check(req);
            return transport.signRequestHeaders?.(req) ?? {};
          },
        }
      : {}),
    ...(transport.stream
      ? {
          stream: (req) => {
            check(req);
            return transport.stream?.(req) as AsyncIterable<Uint8Array>;
          },
        }
      : {}),
    ...(transport.exportStorageState
      ? {
          exportStorageState: () =>
            transport.exportStorageState?.() as ReturnType<
              NonNullable<TwitterTransport["exportStorageState"]>
            >,
        }
      : {}),
    ...(transport.close ? { close: () => transport.close?.() ?? Promise.resolve() } : {}),
  };
}
