import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface SubscriptionsNamespace {
  paywall(restId: string): Promise<unknown>;
  loggedOut(restId: string): Promise<unknown>;
  subscribers(screenName: string, options?: PageOptions): Promise<unknown>;
  subscribe(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  manageSlot(screenName: string): Promise<unknown>;
  addBadge(userId: string): Promise<unknown>;
  removeBadge(userId: string): Promise<unknown>;
  cancel(originProduct: string, returnUrl: string): Promise<unknown>;
  emailConsent(creatorId: string, email: string, consented: boolean): Promise<unknown>;
}

export function createSubscriptionsNamespace(core: ClientCore): SubscriptionsNamespace {
  return {
    paywall: (restId) =>
      core.graphql("creatorSubscribePaywallQuery", { requireAuth: true, variables: { restId } }),
    loggedOut: (restId) =>
      core.graphql("creatorSubscribeLoggedOutQuery", { variables: { restId } }),
    subscribers: (screenName, options = {}) =>
      core.graphql("creatorSubscribersQuery", {
        requireAuth: true,
        variables: {
          screenName: screenName.replace(/^@/, ""),
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    subscribe: (params) =>
      core.graphql("creatorSubscribeButtonMutation", {
        method: "POST",
        requireAuth: true,
        variables: params,
      }),
    manageSlot: (screenName) =>
      core.graphql("creatorSubscriptionsManageSlotQuery", {
        requireAuth: true,
        variables: { screenName: screenName.replace(/^@/, "") },
      }),
    addBadge: (userId) =>
      core.graphql("creatorSubscriptionsManageBadgeAddMutation", {
        method: "POST",
        requireAuth: true,
        variables: { user_id: userId },
      }),
    removeBadge: (userId) =>
      core.graphql("creatorSubscriptionsManageBadgeRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { user_id: userId },
      }),
    cancel: (originProduct, returnUrl) =>
      core.graphql("creatorSubscriptionsManageCancelMutation", {
        method: "POST",
        requireAuth: true,
        variables: { origin_product: originProduct, return_url: returnUrl },
      }),
    emailConsent: (creatorId, email, consented) =>
      core.graphql("creatorSubscribeSuccessEmailConsentMutation", {
        method: "POST",
        requireAuth: true,
        variables: { creator_id: creatorId, email, consented },
      }),
  };
}

export interface PremiumNamespace {
  hub(): Promise<unknown>;
  welcome(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  affiliates(count?: number): Promise<unknown>;
  removeAffiliate(organizationId: string, affiliateId: string): Promise<unknown>;
  updateAffiliateType(
    organizationId: string,
    affiliateId: string,
    affiliateType: string,
  ): Promise<unknown>;
  resendAffiliateInvite(
    organizationId: string,
    inviteeId: string,
    invitationDetail: unknown,
  ): Promise<unknown>;
  deleteAffiliateInvite(organizationId: string, inviteeId: string): Promise<unknown>;
  orgCheckout(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  businessTierPlans(productSku: string): Promise<unknown>;
  initiateTierSwitch(targetPriceId: string): Promise<unknown>;
  commitTierSwitch(priceId: string, promotionProgramId?: string): Promise<unknown>;
  cancelSubscription(): Promise<unknown>;
  acceptCancelOffer(offerId: string): Promise<unknown>;
}

export function createPremiumNamespace(core: ClientCore): PremiumNamespace {
  return {
    hub: () => core.graphql("PremiumHubQuery", { requireAuth: true }),
    welcome: (params) =>
      core.graphql("verifiedWelcomeQuery", { requireAuth: true, variables: params }),
    affiliates: (count = 50) =>
      core.graphql("verifiedAffiliatesQuery", { requireAuth: true, variables: { count } }),
    removeAffiliate: (organizationId, affiliateId) =>
      core.graphql("verifiedAffiliatesAffiliateListRemoveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { organizationId, affiliateId },
      }),
    updateAffiliateType: (organizationId, affiliateId, affiliateType) =>
      core.graphql("verifiedAffiliatesAffiliateListUpdateTypeMutation", {
        method: "POST",
        requireAuth: true,
        variables: { organizationId, affiliateId, affiliateType },
      }),
    resendAffiliateInvite: (organizationId, inviteeId, invitationDetail) =>
      core.graphql("verifiedAffiliatesInvitationListResendMutation", {
        method: "POST",
        requireAuth: true,
        variables: { organizationId, inviteeId, invitationDetail },
      }),
    deleteAffiliateInvite: (organizationId, inviteeId) =>
      core.graphql("verifiedAffiliatesInvitationListDeleteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { organizationId, inviteeId },
      }),
    orgCheckout: (params) =>
      core.graphql("verifiedOrgCheckoutMutation", {
        method: "POST",
        requireAuth: true,
        variables: params,
      }),
    businessTierPlans: (productSku) =>
      core.graphql("premiumBusinessTierSwitchPlansQuery", {
        requireAuth: true,
        variables: { productSku },
      }),
    initiateTierSwitch: (targetPriceId) =>
      core.graphql("premiumBusinessTierSwitchInitiateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { targetPriceId },
      }),
    commitTierSwitch: (priceId, promotionProgramId) =>
      core.graphql("premiumBusinessTierSwitchCommitMutation", {
        method: "POST",
        requireAuth: true,
        variables: {
          priceId,
          ...(promotionProgramId ? { promotionProgramId } : {}),
        },
      }),
    cancelSubscription: () =>
      core.graphql("verifiedCancelSubscriptionMutation", {
        method: "POST",
        requireAuth: true,
        variables: {},
      }),
    acceptCancelOffer: (offerId) =>
      core.graphql("verifiedCancelAcceptOfferMutation", {
        method: "POST",
        requireAuth: true,
        variables: { offerId },
      }),
  };
}

export interface AdsNamespace {
  boostedPosts(userId: string, options?: PageOptions): Promise<unknown>;
  boostMyPosts(userId: string, options?: PageOptions): Promise<unknown>;
  preRollEligibility(): Promise<unknown>;
  quickPromoteFlow(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  quickPromoteBudgets(countryCode: string): Promise<unknown>;
  quickPromoteReach(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  quickPromoteContentCheck(tweetId: string): Promise<unknown>;
  createPromotion(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  confirmCard(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  deletePaymentMethod(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  logPromotedContent(params: Readonly<Record<string, string | number | boolean>>): Promise<unknown>;
  videoPrerolls(params: Readonly<Record<string, unknown>>): Promise<unknown>;
}

export function createAdsNamespace(core: ClientCore): AdsNamespace {
  return {
    boostedPosts: (userId, options = {}) =>
      core.graphql("boostedPostsQuery", {
        requireAuth: true,
        variables: {
          userId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    boostMyPosts: (userId, options = {}) =>
      core.graphql("boostMyPostsQuery", {
        requireAuth: true,
        variables: {
          userId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    preRollEligibility: () => core.graphql("preRollAdsEligibilityQuery", { requireAuth: true }),
    quickPromoteFlow: (params) =>
      core.graphql("quickPromoteFlowQuery", { requireAuth: true, variables: params }),
    quickPromoteBudgets: (countryCode) =>
      core.graphql("quickPromoteBudgetSelectBudgetsQuery", {
        requireAuth: true,
        variables: { countryCode },
      }),
    quickPromoteReach: (params) =>
      core.graphql("quickPromoteBudgetSelectReachQuery", { requireAuth: true, variables: params }),
    quickPromoteContentCheck: (tweetId) =>
      core.graphql("quickPromoteContentCheckQuery", { requireAuth: true, variables: { tweetId } }),
    createPromotion: (params) =>
      core.graphql("quickPromoteBudgetSelectCreatePromotionMutation", {
        method: "POST",
        requireAuth: true,
        variables: params,
      }),
    confirmCard: (params) =>
      core.graphql("quickPromotePaymentConfirmCardMutation", {
        method: "POST",
        requireAuth: true,
        variables: params,
      }),
    deletePaymentMethod: (params) =>
      core.graphql("quickPromotePaymentMethodsDeleteMutation", {
        method: "POST",
        requireAuth: true,
        variables: params,
      }),
    logPromotedContent: (params) =>
      core.rest("/1.1/promoted_content/log.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: params,
      }),
    videoPrerolls: (params) =>
      core.rest("/1.1/videoads/v2/prerolls.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: params,
      }),
  };
}

export interface DevicesNamespace {
  unregister(params: Readonly<Record<string, string | number | boolean>>): Promise<unknown>;
  deviceFollow(): Promise<unknown>;
  passkeys(): Promise<unknown>;
  loginVerification(): Promise<unknown>;
  twoFactorSettings(userId: string): Promise<unknown>;
}

export function createDevicesNamespace(core: ClientCore): DevicesNamespace {
  return {
    unregister: (params) =>
      core.rest("/1.1/device/unregister.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: params,
      }),
    deviceFollow: () =>
      core.rest("/2/notifications/device_follow.json", { method: "GET", requireAuth: true }),
    passkeys: () => core.graphql("passkeyQuery", { requireAuth: true }),
    loginVerification: () => core.graphql("login_verificationQuery", { requireAuth: true }),
    twoFactorSettings: (userId) =>
      core.rest(
        `/1.1/strato/column/User/${encodeURIComponent(userId)}/account-security/twoFactorAuthSettings2`,
        {
          method: "GET",
          requireAuth: true,
        },
      ),
  };
}

export interface WebPushNamespace {
  updatePermissionsState(
    appId: string,
    deviceId: string,
    permission: string,
    state: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
  deviceFollow(): Promise<unknown>;
  unregister(params: Readonly<Record<string, string | number | boolean>>): Promise<unknown>;
}

export function createWebPushNamespace(core: ClientCore): WebPushNamespace {
  return {
    updatePermissionsState: (appId, deviceId, permission, state) =>
      core.rest(
        `/1.1/strato/column/None/${appId},${encodeURIComponent(deviceId)},${permission}/clients/permissionsState`,
        {
          method: "PUT",
          contentType: "json",
          requireAuth: true,
          body: state,
        },
      ),
    deviceFollow: () =>
      core.rest("/2/notifications/device_follow.json", { method: "GET", requireAuth: true }),
    unregister: (params) =>
      core.rest("/1.1/device/unregister.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: params,
      }),
  };
}

export interface DelegatesNamespace {
  accounts(loggedInUserId: string, withLoggedInAccount?: boolean): Promise<unknown>;
  groups(): Promise<unknown>;
  groupDetail(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  members(params: Readonly<Record<string, unknown>>): Promise<unknown>;
}

export function createDelegatesNamespace(core: ClientCore): DelegatesNamespace {
  return {
    accounts: (loggedInUserId, withLoggedInAccount = true) =>
      core.graphql("delegateAccountsQuery", {
        requireAuth: true,
        variables: { loggedInUserId, withLoggedInAccount },
      }),
    groups: () => core.graphql("GroupsDelegateQuery", { requireAuth: true }),
    groupDetail: (params) =>
      core.graphql("GroupDetailDelegateQuery", { requireAuth: true, variables: params }),
    members: (params) =>
      core.graphql("MembersDelegateQuery", { requireAuth: true, variables: params }),
  };
}

export interface ProfessionalNamespace {
  home(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  promotions(userId: string, options?: PageOptions): Promise<unknown>;
  profileModal(): Promise<unknown>;
  setCategoryDisplay(userId: string, displayCategory: boolean): Promise<unknown>;
  setProfessionalType(userId: string, professionalType: string): Promise<unknown>;
  switchToPersonal(userId: string): Promise<unknown>;
}

export function createProfessionalNamespace(core: ClientCore): ProfessionalNamespace {
  return {
    home: (params) =>
      core.graphql("professionalHomeQuery", { requireAuth: true, variables: params }),
    promotions: (userId, options = {}) =>
      core.graphql("professionalHomePromotionsQuery", {
        requireAuth: true,
        variables: {
          userId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    profileModal: () => core.graphql("professionalProfileModalQuery", { requireAuth: true }),
    setCategoryDisplay: (userId, displayCategory) =>
      core.graphql("professionalProfileModalCategoryDisplayMutation", {
        method: "POST",
        requireAuth: true,
        variables: { userId, displayCategory },
      }),
    setProfessionalType: (userId, professionalType) =>
      core.graphql("professionalProfileModalProfessionalTypeMutation", {
        method: "POST",
        requireAuth: true,
        variables: { userId, professionalType },
      }),
    switchToPersonal: (userId) =>
      core.graphql("professionalProfileModalSwitchToPersonalMutation", {
        method: "POST",
        requireAuth: true,
        variables: { userId },
      }),
  };
}
