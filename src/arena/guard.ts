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

const MUTATION_EXEMPT_PATTERNS: readonly RegExp[] = [
  /\/verify_password\.json/i,
  /\/account\/settings\.json/i,
  /\/account\/update_profile/i,
  /\/guest\/activate\.json/i,
  /\/media\/upload/i,
  /\/onboarding\//i,
  /\/CreateWebSessionBind\b/i,
  /\/GenerateXChatTokenMutation\b/i,
  /\/proxsee/i,
  /\/api\/v2\/loginTwitterToken/i,
  /\/api\/v2\/turnServers/i,
  /\/api\/v2\/authorizeToken/i,
  /\/mutes\/keywords\//i,
];

const USER_ID_KEYS = new Set<string>([
  "user_id",
  "userId",
  "target_user_id",
  "targetUserId",
  "recipient_id",
  "recipientId",
  "member_user_id",
  "memberUserId",
  "receiver_twitter_user_id",
]);

const USER_LIST_KEYS = new Set<string>(["user_ids", "userIds"]);
const HANDLE_KEYS = new Set<string>(["screen_name", "screenName", "handle"]);
const TWEET_ID_KEYS = new Set<string>([
  "tweet_id",
  "tweetId",
  "in_reply_to_tweet_id",
  "in_reply_to_status_id",
  "previous_tweet_id",
]);
const LIST_ID_KEYS = new Set<string>(["list_id", "listId"]);
const CONVERSATION_ID_KEYS = new Set<string>(["conversation_id", "conversationId"]);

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
  } {
    return {
      handles: [...this.allowedHandles].sort(),
      userIds: [...this.allowedUserIds].sort(),
      ownedTweets: [...this.ownedTweetIds].sort(),
      ownedLists: [...this.ownedListIds].sort(),
    };
  }
}

function asRec(value: unknown): Readonly<Record<string, unknown>> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : null;
}

function inspectObjectTargets(
  value: unknown,
  guard: ArenaGroupGuard,
  context: string,
  depth = 0,
): void {
  if (depth > 6 || !value || typeof value !== "object") return;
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
      } else if (CONVERSATION_ID_KEYS.has(key)) {
        guard.assertAllowedConversation(str, `${context}:${key}`);
      } else if (key === "attachment_url") {
        const match = /\/status\/(\d+)/.exec(str);
        if (match?.[1]) guard.assertAllowedTweet(match[1], `${context}:attachment_url`);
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

function assertRequestSafe(req: TransportRequest, guard: ArenaGroupGuard): void {
  const method = req.method.toUpperCase();
  if (method === "GET") return;
  if (MUTATION_EXEMPT_PATTERNS.some((re) => re.test(req.url))) return;

  const context = `${method} ${req.url}`;

  if (req.formFields) {
    inspectObjectTargets(req.formFields, guard, context);
  }

  if (typeof req.body === "string" && req.body.trim().startsWith("{")) {
    let parsed: unknown = undefined;
    try {
      parsed = JSON.parse(req.body);
    } catch {
      parsed = undefined;
    }
    if (parsed !== undefined) {
      const rec = asRec(parsed);
      inspectObjectTargets(rec?.variables ?? rec, guard, context);
    }
  }
}

/**
 * Wrap any {@link TwitterTransport} so mutating requests targeting users, tweets, lists,
 * or conversations outside the registered Arena group fail immediately with {@link ArenaSafetyError}.
 */
export function wrapGuardedTransport(
  transport: TwitterTransport,
  guard: ArenaGroupGuard,
  logger: TwitterLogger = noopLogger,
): TwitterTransport {
  return {
    get isAuthenticated(): boolean {
      return transport.isAuthenticated;
    },
    async request(req) {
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
      return transport.request(req);
    },
    ...(transport.signRequestHeaders
      ? { signRequestHeaders: (req) => transport.signRequestHeaders?.(req) ?? Promise.resolve({}) }
      : {}),
    ...(transport.stream
      ? { stream: (req) => transport.stream?.(req) as AsyncIterable<Uint8Array> }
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
