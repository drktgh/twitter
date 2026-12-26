import type { LimitedActionType, Tweet } from "../models/types.ts";
import { getPath, type ClientCore } from "./index.ts";

/** Canonical 13 subscription buckets discovered from `x-web`'s `df` map (`startup-cf99aa928033f.js`). */
export type SubscriptionBucket =
  | "one_dollar"
  | "premium_basic"
  | "premium_standard"
  | "premium_plus"
  | "twitter_blue_legacy"
  | "verified_org_basic"
  | "verified_org_full_access"
  | "verified_org_free"
  | "verified_org_gov_paid"
  | "verified_org_gov_free"
  | "verified_org_legacy"
  | "verified_org_affiliate"
  | "verified_org_gov_affiliate";

/** Exact product / claim `rest_id` mappings from live `x-web` (`startup-cf99aa928033f.js`). */
export const SUBSCRIPTION_PRODUCT_IDS: Readonly<Record<SubscriptionBucket, readonly string[]>> = {
  one_dollar: ["one-dollar-1", "one-dollar-1-sandbox", "one-dollar-subscription"],
  premium_basic: [
    "premium-basic",
    "premium-basic-test",
    "premium-basic-sandbox",
    "premium-basic-gift-test",
  ],
  premium_standard: ["rogue-one-prod-2", "rogue-one-test-2-1", "rogue-one-sandbox-2"],
  premium_plus: ["premium-plus", "premium-plus-test", "premium-plus-sandbox", "rogue-one-beta-2"],
  twitter_blue_legacy: ["rogue-one-test-1", "rogue-one-prod-1"],
  verified_org_basic: ["verified-organizations-prod-1-3", "verified-organizations-test-1-3"],
  verified_org_full_access: [
    "verified-organizations-prod-1",
    "verified-organizations-test-1",
    "verified-organizations-beta-1",
  ],
  verified_org_free: ["verified-organizations-prod-1-2"],
  verified_org_gov_paid: ["verified-organizations-gov-prod-1", "verified-organizations-gov-test-1"],
  verified_org_gov_free: ["verified-organizations-gov-prod-1-2"],
  verified_org_legacy: ["verified-organizations-prod-1-1"],
  verified_org_affiliate: [
    "verified-organizations-affiliate-prod-1",
    "verified-organizations-affiliate-prod-1-1",
  ],
  verified_org_gov_affiliate: ["verified-organizations-gov-affiliate-prod-1"],
};

const PRODUCT_ID_TO_BUCKET = new Map<string, SubscriptionBucket>();
for (const [bucket, ids] of Object.entries(SUBSCRIPTION_PRODUCT_IDS) as readonly [
  SubscriptionBucket,
  readonly string[],
][]) {
  for (const id of ids) {
    PRODUCT_ID_TO_BUCKET.set(id, bucket);
  }
}

const PREMIUM_GROUP: readonly SubscriptionBucket[] = [
  "premium_basic",
  "premium_standard",
  "premium_plus",
];
const VERIFIED_ORG_GROUP: readonly SubscriptionBucket[] = [
  "verified_org_basic",
  "verified_org_full_access",
  "verified_org_free",
  "verified_org_gov_paid",
  "verified_org_gov_free",
  "verified_org_legacy",
];
const AFFILIATE_GROUP: readonly SubscriptionBucket[] = [
  "verified_org_affiliate",
  "verified_org_gov_affiliate",
];
const ANY_PREMIUM_GROUP: readonly SubscriptionBucket[] = [
  ...PREMIUM_GROUP,
  ...VERIFIED_ORG_GROUP,
  ...AFFILIATE_GROUP,
];

/** Delegate-allowed `/settings/*` routes (`wE` set in `x-web`). */
const DELEGATE_ALLOWED_SETTINGS = new Set<string>([
  "/settings/explore",
  "/settings/explore/location",
  "/settings/trends",
  "/settings/trends/location",
]);

/** Delegate Admin-only `/settings/*` routes (`TE` set in `x-web`). */
const DELEGATE_ADMIN_ONLY_ROUTES: readonly RegExp[] = [
  /^\/settings\/security_and_account_access\/?$/,
  /^\/settings\/delegate\/?$/,
  /^\/settings\/delegate\/members\/?$/,
  /^\/settings\/delegate\/groups\/?$/,
  /^\/settings\/delegate\/group\/[^/]+\/?$/,
];

const DELEGATE_BLOCKED_PREFIXES: readonly string[] = [
  "/i/chat",
  "/i/flow/",
  "/i/money",
  "/i/verified/settings",
  "/settings/device_follow",
  "/settings/notifications/advanced_filters",
  "/settings/notifications/filters",
  "/settings/push_notifications",
  "/settings/subscription",
];

/** Parsed viewer entitlements mirroring `x-web`'s `_f` claims helper. */
export interface ViewerEntitlements {
  readonly subscriptions: Readonly<Partial<Record<SubscriptionBucket, boolean>>>;
  readonly claimFeatures: Readonly<Record<string, string>>;
  readonly holdsUnifiedPlan: boolean;
  readonly isAnyPremiumSubscriber: boolean;
  readonly isPaidVerifiedOrg: boolean;
  readonly isFreeVerifiedOrg: boolean;
  readonly isVerifiedOrg: boolean;
  readonly isGovVerifiedOrg: boolean;
  readonly isNonGovPaidVerifiedOrg: boolean;
  readonly isLegacyVerifiedOrg: boolean;
  readonly isVerifiedOrgAffiliate: boolean;
  readonly isAnyVerifiedOrgOrAffiliate: boolean;
  hasSubscription(tier: SubscriptionBucket): boolean;
  hasFeature(key: string): boolean;
  readonly rawClaims: readonly unknown[];
}

/** Parsed viewer standing mirroring `x-web`'s `viewerQuery` (`ep(e, t)`). */
export interface ViewerStanding {
  readonly userId: string | null;
  readonly screenName: string | null;
  readonly isRestrictedSession: boolean;
  readonly isActiveCreator: boolean;
  readonly hasGraduatedAccess: boolean | null;
  readonly isSuspended: boolean;
  readonly isProtected: boolean;
  readonly isBlueVerified: boolean;
  readonly verifiedType: string | null;
  readonly canAccessPayments: boolean;
  readonly isDelegated: boolean;
  readonly pinnedTweetIds: readonly string[];
  readonly entitlements: ViewerEntitlements;
  readonly raw: unknown;
}

export interface AuthorityCheckResult {
  readonly allowed: boolean;
  readonly reasons: readonly string[];
  readonly prompt?: {
    readonly headline: string | null;
    readonly subtext: string | null;
    readonly ctaType: string | null;
  };
}

export interface EditEligibilityResult {
  readonly eligible: boolean;
  readonly reasons: readonly string[];
}

export interface AuthorityContext {
  readonly viewerId?: string | null;
  readonly pinnedTweetIds?: readonly string[];
  readonly claims?: ViewerEntitlements | null;
  readonly featureFlags?: Readonly<Record<string, unknown>>;
  readonly isDelegated?: boolean;
  readonly nowMs?: number;
}

export type CommunityViewerRole = "Admin" | "Moderator" | "Member" | "NonMember";

function isFlagTrue(flags: Readonly<Record<string, unknown>> | undefined, key: string): boolean {
  const val = flags?.[key];
  return val === true || val === "true";
}

function asRec(value: unknown): Readonly<Record<string, unknown>> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : null;
}

function extractClaimsArray(raw: unknown): readonly unknown[] {
  if (Array.isArray(raw)) return raw;
  const direct = getPath(raw, "claims");
  if (Array.isArray(direct)) return direct;
  const v2 = getPath(raw, "data", "viewer_v2", "claims");
  if (Array.isArray(v2)) return v2;
  const v1 = getPath(raw, "data", "viewer", "claims");
  if (Array.isArray(v1)) return v1;
  return [];
}

/**
 * Parse `viewerQuery` / `ViewerClaimsQuery` claims into subscription buckets,
 * `holdsUnifiedPlan`, and `client_feature_switch/<flag>/<value>` overrides.
 */
export function parseViewerClaims(raw: unknown): ViewerEntitlements {
  const rawClaims = extractClaimsArray(raw);
  const subscriptions: Partial<Record<SubscriptionBucket, boolean>> = {};
  const claimFeatures: Record<string, string> = {};
  let holdsUnifiedPlan = false;

  for (const item of rawClaims) {
    const claim = asRec(item);
    if (!claim) continue;
    const rawId = typeof claim.rest_id === "string" ? claim.rest_id : "";
    const strippedId = rawId.includes(":") ? (rawId.split(":")[1] ?? rawId) : rawId;
    const bucket = PRODUCT_ID_TO_BUCKET.get(strippedId);
    if (bucket) {
      subscriptions[bucket] = true;
      if (claim.origin === "Commerce") {
        holdsUnifiedPlan = true;
      }
    }

    const resources = Array.isArray(claim.resources) ? claim.resources : [];
    for (const res of resources) {
      const resRec = asRec(res);
      const resId = typeof resRec?.rest_id === "string" ? resRec.rest_id : "";
      const parts = resId.split("/");
      if (parts[0] === "client_feature_switch" && parts[1] !== undefined) {
        claimFeatures[parts[1]] = parts[2] ?? "";
      }
    }
  }

  const hasSubscription = (tier: SubscriptionBucket): boolean => subscriptions[tier] === true;
  const hasFeature = (key: string): boolean => claimFeatures[key] === "true";

  const isPaidVerifiedOrg =
    hasSubscription("verified_org_full_access") ||
    hasSubscription("verified_org_basic") ||
    hasSubscription("verified_org_gov_paid");
  const isFreeVerifiedOrg =
    hasSubscription("verified_org_free") || hasSubscription("verified_org_gov_free");
  const isVerifiedOrg = VERIFIED_ORG_GROUP.some(hasSubscription);
  const isGovVerifiedOrg =
    hasSubscription("verified_org_gov_paid") ||
    hasSubscription("verified_org_gov_free") ||
    hasSubscription("verified_org_gov_affiliate");
  const isNonGovPaidVerifiedOrg =
    hasSubscription("verified_org_full_access") || hasSubscription("verified_org_basic");
  const isLegacyVerifiedOrg = hasSubscription("verified_org_legacy");
  const isVerifiedOrgAffiliate = AFFILIATE_GROUP.some(hasSubscription);
  const isAnyVerifiedOrgOrAffiliate = isVerifiedOrg || isVerifiedOrgAffiliate;
  const isAnyPremiumSubscriber = ANY_PREMIUM_GROUP.some(hasSubscription);

  return {
    subscriptions,
    claimFeatures,
    holdsUnifiedPlan,
    isAnyPremiumSubscriber,
    isPaidVerifiedOrg,
    isFreeVerifiedOrg,
    isVerifiedOrg,
    isGovVerifiedOrg,
    isNonGovPaidVerifiedOrg,
    isLegacyVerifiedOrg,
    isVerifiedOrgAffiliate,
    isAnyVerifiedOrgOrAffiliate,
    hasSubscription,
    hasFeature,
    rawClaims,
  };
}

/** Parse full viewer standing flags from a `viewerQuery` response. */
export function parseViewerStanding(
  raw: unknown,
  options?: { readonly isDelegated?: boolean; readonly canAccessPayments?: boolean },
): ViewerStanding {
  const viewerNode =
    asRec(getPath(raw, "data", "viewer_v2")) ?? asRec(getPath(raw, "data", "viewer")) ?? asRec(raw);
  const userNode =
    asRec(getPath(viewerNode, "user_results", "result")) ??
    asRec(getPath(raw, "data", "user", "result")) ??
    asRec(viewerNode?.user);

  const rawPinned = getPath(userNode, "pinned_items", "tweet_ids_str");
  const pinnedTweetIds = Array.isArray(rawPinned)
    ? rawPinned.filter((id): id is string => typeof id === "string")
    : [];

  const entitlements = parseViewerClaims(viewerNode ?? raw);
  const isDelegated = options?.isDelegated ?? false;
  const canAccessPayments = Boolean(options?.canAccessPayments) && !isDelegated;

  const userId =
    typeof userNode?.rest_id === "string"
      ? userNode.rest_id
      : typeof userNode?.id_str === "string"
        ? userNode.id_str
        : null;
  const screenName =
    typeof getPath(userNode, "core", "screen_name") === "string"
      ? (getPath(userNode, "core", "screen_name") as string)
      : typeof getPath(userNode, "legacy", "screen_name") === "string"
        ? (getPath(userNode, "legacy", "screen_name") as string)
        : null;

  return {
    userId,
    screenName,
    isRestrictedSession: viewerNode?.is_tfe_restricted_session === true,
    isActiveCreator: viewerNode?.is_active_creator === true,
    hasGraduatedAccess:
      typeof userNode?.has_graduated_access === "boolean" ? userNode.has_graduated_access : null,
    isSuspended:
      getPath(userNode, "privacy", "suspended") === true ||
      getPath(userNode, "legacy", "suspended") === true ||
      userNode?.suspended === true,
    isProtected:
      getPath(userNode, "privacy", "protected") === true ||
      getPath(userNode, "legacy", "protected") === true ||
      userNode?.protected === true,
    isBlueVerified:
      getPath(userNode, "verification", "is_blue_verified") === true ||
      userNode?.is_blue_verified === true,
    verifiedType:
      typeof getPath(userNode, "verification", "verified_type") === "string"
        ? (getPath(userNode, "verification", "verified_type") as string)
        : null,
    canAccessPayments,
    isDelegated,
    pinnedTweetIds,
    entitlements,
    raw,
  };
}

/**
 * Evaluate all **9 exact client-side Edit Tweet conditions** from `x-web`
 * (`df2d7bdf4-c21d54414f288.js`).
 */
export function evaluateEditTweetEligibility(
  tweet: Tweet,
  ctx: AuthorityContext,
): EditEligibilityResult {
  const reasons: string[] = [];
  const now = ctx.nowMs ?? Date.now();

  if (tweet.limitedActions?.some((a) => a.type === "EditTweet")) {
    reasons.push("action_limited_by_server");
  }

  const ec = tweet.editControl;
  if (!ec) {
    reasons.push("missing_edit_control");
  } else {
    if (!ec.isEditEligible) reasons.push("not_edit_eligible");
    if (ec.editsRemaining <= 0) reasons.push("no_edits_remaining");
    const untilMs = ec.editableUntilMsecs !== null ? Number(ec.editableUntilMsecs) : Number.NaN;
    if (!Number.isFinite(untilMs) || now > untilMs) reasons.push("edit_window_expired");
    const latestId = ec.editTweetIds[ec.editTweetIds.length - 1];
    if (latestId !== tweet.id) reasons.push("not_latest_edit_version");
  }

  if (!ctx.viewerId || tweet.author?.id !== ctx.viewerId) {
    reasons.push("not_tweet_author");
  }
  if (ctx.pinnedTweetIds?.includes(tweet.id)) {
    reasons.push("tweet_is_pinned");
  }
  if (tweet.article !== null) {
    reasons.push("article_tweets_not_editable");
  }

  const claimAllowed = ctx.claims?.hasFeature("subscriptions_feature_labs_1004") === true;
  const flagAllowed = isFlagTrue(ctx.featureFlags, "subscriptions_feature_labs_1004");
  if (!claimAllowed || !flagAllowed) {
    reasons.push("missing_edit_entitlement");
  }

  return { eligible: reasons.length === 0, reasons };
}

/** Evaluate whether the acting viewer can perform a tweet action against `limited_actions` & entitlements. */
export function evaluateTweetAction(
  tweet: Tweet,
  action: LimitedActionType,
  ctx: AuthorityContext = {},
): AuthorityCheckResult {
  const limited = tweet.limitedActions?.find((a) => a.type === action);
  if (limited) {
    return {
      allowed: false,
      reasons: [`limited_action:${action}`],
      prompt: {
        headline: limited.headline,
        subtext: limited.subtext,
        ctaType: limited.ctaType,
      },
    };
  }

  const reasons: string[] = [];
  if (action === "EditTweet") {
    const edit = evaluateEditTweetEligibility(tweet, ctx);
    return { allowed: edit.eligible, reasons: edit.reasons };
  }
  if (action === "QuoteTweet" && tweet.author?.protected) {
    reasons.push("author_is_protected");
  }
  if (action === "Highlight") {
    if (ctx.viewerId && tweet.author?.id !== ctx.viewerId) {
      reasons.push("not_tweet_author");
    }
    if (ctx.claims && !ctx.claims.hasFeature("subscriptions_feature_highlights")) {
      reasons.push("missing_highlights_entitlement");
    }
  }
  if (action === "PinToProfile" || action === "Delete") {
    if (ctx.viewerId && tweet.author?.id !== ctx.viewerId) {
      reasons.push("not_tweet_author");
    }
  }
  if (action === "ConversationControls") {
    if (ctx.viewerId && tweet.author?.id !== ctx.viewerId) {
      reasons.push("not_tweet_author");
    }
    if (tweet.inReplyToTweetId) {
      reasons.push("reply_tweets_cannot_change_conversation_control");
    }
  }
  if (action === "SendViaDm" && ctx.isDelegated) {
    reasons.push("delegate_blocked");
  }

  return { allowed: reasons.length === 0, reasons };
}

/** Extract the viewer's role on a Community payload and whether moderation actions are allowed. */
export function getCommunityRole(communityRaw: unknown): {
  readonly role: CommunityViewerRole;
  readonly canModerate: boolean;
} {
  const unwrapped =
    getPath(communityRaw, "data", "communityResults", "result") ??
    getPath(communityRaw, "community_results", "result") ??
    communityRaw;
  const rawRole = getPath(unwrapped, "viewer_relationship", "role");
  const role: CommunityViewerRole =
    rawRole === "Admin" || rawRole === "Moderator" || rawRole === "Member" ? rawRole : "NonMember";
  return { role, canModerate: role === "Admin" || role === "Moderator" };
}

/** Check whether `viewerId` owns (and may edit) a List payload. */
export function canEditList(listRaw: unknown, viewerId: string | null): boolean {
  if (!viewerId) return false;
  const unwrapped =
    getPath(listRaw, "data", "list_by_rest_id_v2") ?? getPath(listRaw, "data", "list") ?? listRaw;
  const ownerId =
    getPath(unwrapped, "owner_results", "result", "rest_id") ??
    getPath(unwrapped, "user_results", "result", "rest_id");
  return typeof ownerId === "string" && ownerId === viewerId;
}

/** True when a route is restricted to Admin delegates (`ActAsAdminGate` in `x-web`). */
export function isDelegateAdminOnlyRoute(path: string): boolean {
  const clean = path.split("?")[0] ?? path;
  return DELEGATE_ADMIN_ONLY_ROUTES.some((re) => re.test(clean));
}

/** True when a route is blocked for all delegate accounts in `x-web`. */
export function isRouteBlockedForDelegate(path: string): boolean {
  const clean = path.split("?")[0] ?? path;
  if (DELEGATE_ALLOWED_SETTINGS.has(clean)) return false;
  if (DELEGATE_BLOCKED_PREFIXES.some((prefix) => clean.startsWith(prefix))) return true;
  if (clean.startsWith("/settings/") && !isDelegateAdminOnlyRoute(clean)) return true;
  return false;
}

export interface AuthorityHooks {
  readonly getActAsUserId: () => string | null;
  readonly hydrateClaimFeatures: (features: Readonly<Record<string, string>>) => void;
}

export interface AuthorityNamespace {
  viewer(): Promise<ViewerStanding>;
  claims(): Promise<ViewerEntitlements>;
  standing(options?: { readonly forceRefresh?: boolean }): Promise<ViewerStanding>;
  isDelegateAdmin(delegatedAccountId?: string): Promise<boolean>;
  canEditTweet(tweet: Tweet, options?: AuthorityContext): Promise<EditEligibilityResult>;
  canPerform(
    tweet: Tweet,
    action: LimitedActionType,
    options?: AuthorityContext,
  ): Promise<AuthorityCheckResult>;
  canModerateCommunity(communityRaw: unknown): {
    readonly role: CommunityViewerRole;
    readonly canModerate: boolean;
  };
  canEditList(listRaw: unknown, viewerId?: string | null): boolean;
  isDelegateAdminOnlyRoute(path: string): boolean;
  isRouteBlockedForDelegate(path: string): boolean;
}

export function createAuthorityNamespace(
  core: ClientCore,
  hooks: AuthorityHooks,
): AuthorityNamespace {
  let cachedStanding: ViewerStanding | null = null;

  const fetchViewerStanding = async (): Promise<ViewerStanding> => {
    const raw = await core.graphql("viewerQuery", { requireAuth: true });
    const standing = parseViewerStanding(raw, {
      isDelegated: hooks.getActAsUserId() !== null,
    });
    if (Object.keys(standing.entitlements.claimFeatures).length > 0) {
      hooks.hydrateClaimFeatures(standing.entitlements.claimFeatures);
    }
    cachedStanding = standing;
    return standing;
  };

  return {
    viewer: fetchViewerStanding,

    async claims() {
      const raw = await core.graphql("ViewerClaimsQuery", { requireAuth: true });
      const entitlements = parseViewerClaims(raw);
      if (Object.keys(entitlements.claimFeatures).length > 0) {
        hooks.hydrateClaimFeatures(entitlements.claimFeatures);
      }
      return entitlements;
    },

    async standing(options = {}) {
      if (!options.forceRefresh && cachedStanding) return cachedStanding;
      return fetchViewerStanding();
    },

    async isDelegateAdmin(delegatedAccountId) {
      const targetId = delegatedAccountId ?? hooks.getActAsUserId();
      if (!targetId) return false;
      const raw = await core.graphql("actAsAdminGateQuery", {
        requireAuth: true,
        headers: {},
      });
      const groups = getPath(raw, "data", "viewer_v2", "list_delegation_groups");
      if (!Array.isArray(groups)) return false;
      return groups.some((group) => {
        const result = getPath(group, "handle_results", "result");
        return getPath(result, "__typename") === "User" && getPath(result, "rest_id") === targetId;
      });
    },

    async canEditTweet(tweet, options = {}) {
      const s = cachedStanding ?? (await fetchViewerStanding());
      return evaluateEditTweetEligibility(tweet, {
        viewerId: options.viewerId ?? s.userId,
        pinnedTweetIds: options.pinnedTweetIds ?? s.pinnedTweetIds,
        claims: options.claims ?? s.entitlements,
        featureFlags: options.featureFlags ?? core.featureFlags,
        isDelegated: options.isDelegated ?? s.isDelegated,
        nowMs: options.nowMs,
      });
    },

    async canPerform(tweet, action, options = {}) {
      const s = cachedStanding ?? (await fetchViewerStanding());
      return evaluateTweetAction(tweet, action, {
        viewerId: options.viewerId ?? s.userId,
        pinnedTweetIds: options.pinnedTweetIds ?? s.pinnedTweetIds,
        claims: options.claims ?? s.entitlements,
        featureFlags: options.featureFlags ?? core.featureFlags,
        isDelegated: options.isDelegated ?? s.isDelegated,
        nowMs: options.nowMs,
      });
    },

    canModerateCommunity: getCommunityRole,

    canEditList: (listRaw, viewerId) =>
      canEditList(listRaw, viewerId ?? cachedStanding?.userId ?? null),

    isDelegateAdminOnlyRoute,
    isRouteBlockedForDelegate,
  };
}
