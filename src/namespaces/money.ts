import type { ClientCore } from "./index.ts";

export const X_MONEY_HOST = "https://money.x.com";
export const X_PAYMENTS_HOST = "https://payments-prod.x.com";

export interface MoneyAuthHeaders {
  readonly forwardedWith?: string;
  readonly authToken?: string;
}

function moneyHeaders(auth?: MoneyAuthHeaders): Record<string, string> {
  return {
    ...(auth?.forwardedWith ? { "x-xp-forwarded-with": auth.forwardedWith } : {}),
    ...(auth?.authToken ? { "x-xp-auth-token": auth.authToken } : {}),
  };
}

export interface MoneyNamespace {
  accessGate(): Promise<unknown>;
  createSessionAuthToken(providerTokens: unknown, auth?: MoneyAuthHeaders): Promise<unknown>;
  refreshSessionAuthToken(providerTokens: unknown, auth?: MoneyAuthHeaders): Promise<unknown>;
  sessionConfig(): Promise<unknown>;
  sessionCreate(variables?: Readonly<Record<string, unknown>>): Promise<unknown>;
  paymentsRest(
    path: string,
    options?: {
      readonly method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
      readonly host?: string;
      readonly body?: unknown;
      readonly auth?: MoneyAuthHeaders;
    },
  ): Promise<unknown>;
  likeTransferViewer(): Promise<unknown>;
  likeTransferRecipient(userId: string): Promise<unknown>;
  createLikeTransfer(
    params: {
      readonly amountLocalMicro: number;
      readonly idempotencyKey?: string;
      readonly postId: string;
      readonly receiverTwitterUserId: string;
    },
    auth?: MoneyAuthHeaders,
  ): Promise<unknown>;
  claimMetadata(linkId: string): Promise<unknown>;
  accountInvitationMetadata(invitationId: string): Promise<unknown>;
  authorizeConfig(): Promise<unknown>;
  creatorHandoff(): Promise<unknown>;
  linkCreatorPayout(auth?: MoneyAuthHeaders): Promise<unknown>;
  updateCreatorEntity(entityType: string, auth?: MoneyAuthHeaders): Promise<unknown>;
  checkoutSessionPreview(token: string): Promise<unknown>;
}

export function createMoneyNamespace(core: ClientCore): MoneyNamespace {
  return {
    accessGate: () => core.graphql("moneyAccessGateQuery", { requireAuth: true }),
    createSessionAuthToken: (providerTokens, auth) =>
      core.graphql("paymentsSessionCreateAuthTokenMutation", {
        method: "POST",
        requireAuth: true,
        headers: moneyHeaders(auth),
        variables: { provider_tokens: providerTokens },
      }),
    refreshSessionAuthToken: (providerTokens, auth) =>
      core.graphql("paymentsSessionRefreshAuthTokenMutation", {
        method: "POST",
        requireAuth: true,
        headers: moneyHeaders(auth),
        variables: { provider_tokens: providerTokens },
      }),
    sessionConfig: () => core.graphql("xMoneySessionConfigQuery", { requireAuth: true }),
    sessionCreate: (variables = {}) =>
      core.graphql("xMoneySessionCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables,
      }),
    paymentsRest: (path, options = {}) =>
      core.rest(path, {
        host: options.host ?? X_PAYMENTS_HOST,
        method: options.method ?? "GET",
        requireAuth: true,
        headers: moneyHeaders(options.auth),
        ...(options.body !== undefined ? { body: options.body, contentType: "json" } : {}),
      }),
    likeTransferViewer: () => core.graphql("likeTransferViewerQuery", { requireAuth: true }),
    likeTransferRecipient: (userId) =>
      core.graphql("likeTransferRecipientQuery", { requireAuth: true, variables: { userId } }),
    createLikeTransfer: (params, auth) =>
      core.graphql("likeTransferCreateTransferMutation", {
        method: "POST",
        requireAuth: true,
        headers: moneyHeaders(auth),
        variables: {
          amount_local_micro: params.amountLocalMicro,
          idempotency_key: params.idempotencyKey ?? crypto.randomUUID(),
          post_id: params.postId,
          receiver_twitter_user_id: params.receiverTwitterUserId,
        },
      }),
    claimMetadata: (linkId) =>
      core.graphql("MoneyClaimMetadataQuery", { requireAuth: true, variables: { linkId } }),
    accountInvitationMetadata: (invitationId) =>
      core.graphql("MoneyAccountInvitationMetadataQuery", {
        requireAuth: true,
        variables: { invitationId },
      }),
    authorizeConfig: () => core.graphql("moneyAuthorizeConfigQuery", { requireAuth: true }),
    creatorHandoff: () => core.graphql("moneyCreatorHandoffQuery", { requireAuth: true }),
    linkCreatorPayout: (auth) =>
      core.graphql("moneyCreatorHandoffLinkPayoutMutation", {
        method: "POST",
        requireAuth: true,
        headers: moneyHeaders(auth),
        variables: {},
      }),
    updateCreatorEntity: (entityType, auth) =>
      core.graphql("moneyCreatorHandoffUpdateEntityMutation", {
        method: "POST",
        requireAuth: true,
        headers: moneyHeaders(auth),
        variables: { entity_type: entityType },
      }),
    checkoutSessionPreview: (token) =>
      core.graphql("xmoneyApiLinkCheckoutSessionPreviewQuery", {
        requireAuth: true,
        variables: { token },
      }),
  };
}
