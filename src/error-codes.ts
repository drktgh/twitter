import { parseSync } from "oxc-parser";

/**
 * Canonical numeric X API error codes discovered from live `x-web` startup bundles
 * (`startup-cf99aa928033f.js`, 498 entries).
 *
 * `x-web` routes auth, bouncer, password-reverify, rate-limit, and permission logic
 * strictly by numeric code (`err.code ?? err.extensions?.code ?? httpStatusFallback`).
 */
export const XErrorCode = {
  ABLiveSyncIsDisabled: 380,
  AccessDeniedByBouncer: 326,
  AccountHasTooManyContributees: 318,
  AccountHasTooManyContributors: 317,
  AccountLocked: 27,
  AccountUpdateFailure: 120,
  AddBlockedUserError: 106,
  AddressBookLookupNotFound: 17,
  AddressBookNotUploadedError: 484,
  AddressBookPermissionsError: 16,
  AlreadyActivated: 207,
  AlreadyRetweeted: 327,
  AmbiguousCredentials: 229,
  AnimatedGifMultipleImages: 323,
  AppInReadOnlyMode: 261,
  AppleAttestationInvalidAppId: 492,
  ApplicationDomainNotRevoked: 74,
  ApplicationImageNotProcessed: 76,
  ApplicationKeysNotReset: 75,
  ApplicationNoAdminRight: 78,
  ApplicationNoManageRight: 77,
  ApplicationNotDeleted: 73,
  ApplicationNotFound: 72,
  AppsCreateRejectedForAbuse: 260,
  AppsCreateRequiresConfirmedEmail: 258,
  AppsCreateRequiresVerifiedPhone: 259,
  AppsUpdateSettingsRequiresVerifiedPhone: 270,
  ArchiveDeprecated: 127,
  ArgumentTooLarge: 118,
  AttachmentTypesLimitInTweetExceeded: 386,
  AttestationFailed: 497,
  AttestationKeyNotFound: 489,
  AttestationRestricted: 500,
  AttributeAccessDenied: 43,
  AttributeUpdateError: 124,
  AuthenticityTokenError: 99,
  AutocompleteMustBeTrueOrFalse: 26,
  BackendServiceUnavailable: 67,
  BadAuthenticationData: 215,
  BadDeviceToken: 257,
  BadGuestToken: 239,
  BadOauthToken: 89,
  BasicAuthDisabled: 53,
  BirthdateRequired: 409,
  BlockedUserError: 136,
  BlockedUserQuoteTweetNotAllowed: 496,
  BlockUserFailed: 396,
  BulkDeleteDirectMessageError: 483,
  BulkLookupDarkmoded: 23,
  CallbackUrlLocked: 415,
  CannotChangePassword: 319,
  CannotContributeToYourself: 316,
  CannotEnableLoginVerificationAlreadyEnabled: 233,
  CannotEnableLoginVerificationPhone: 232,
  CannotEnableLoginVerificationPush: 247,
  CannotEnableLoginVerificationUnconfirmedEmail: 234,
  CannotEnrollLoginVerificationNotYetEnabled: 402,
  CannotFollowFromCountry: 256,
  CannotIdentifyByEmail: 305,
  CannotReuseCurrentPassword: 288,
  CantReportYourselfAsSpam: 36,
  CashtagLimitInTweetExceeded: 383,
  CassowaryError: 54,
  CastleVerifyError: 498,
  CategoryNotFound: 197,
  ClientApplicationNotPermitted: 348,
  ClientCaptchaRequired: 315,
  ClientNotPermitted: 61,
  ClientNotPrivileged: 87,
  CloudIpRestricted: 249,
  CollabTweetInvalidParams: 458,
  CommunityInvalidParams: 443,
  CommunityNotFound: 441,
  CommunityProtectedUserCannotTweet: 450,
  CommunityReplyTweetNotAllowed: 444,
  CommunityRetweetNotAllowed: 442,
  CommunityUserNotAuthorized: 440,
  ConfirmEmailAlreadyConfirmed: 176,
  ConfirmEmailExpiredCode: 173,
  ConfirmEmailInvalidCode: 174,
  ConfirmEmailInvalidStateChange: 175,
  ConfirmEmailSuccessChanged: 177,
  ConfirmEmailSuccessNew: 178,
  ContactLoadError: 198,
  ContributionNotPermitted: 90,
  ContributorsAccessLevelInsufficient: 320,
  ContributorsAccessLevelNotValid: 81,
  ContributorsGenericUserCouldNotBeAdded: 330,
  ContributorsNotEnabled: 21,
  ContributorsTargetUserNotSpecified: 82,
  ContributorsTargetUserNotValid: 83,
  ConversationControlInvalid: 430,
  ConversationControlInvalidParameter: 435,
  ConversationControlNotAuthorized: 432,
  ConversationControlNotSupported: 431,
  ConversationControlReplyRestricted: 433,
  ConversationHasBeenUpgradedToXchat: 485,
  ConversationKeysNotProvidedForNewSecretConversation: 471,
  ConversationKeysProvidedForExistingSecretConvo: 472,
  CookiesRequired: 404,
  CurationDarkmoded: 80,
  CurrentUserNeedsPhoneVerification: 262,
  CurrentUserSuspended: 64,
  CursorInvalid: 221,
  CustomSaveErrors: 62,
  DailyPostLimitExceeded: 501,
  DarkmodedFeature: 102,
  DataminrUserNotLinked: 379,
  DeactivatedUser: 242,
  DefaultApiError: 0,
  DeniedByApiCsrfProtection: 353,
  DestinationError: 204,
  DeviceAlreadyRegistered: 285,
  DeviceError: 203,
  DeviceNotVerified: 309,
  DeviceOperatorUnsupported: 286,
  DevicePinInvalid: 289,
  DevicePinRequired: 290,
  DeviceRegistrationGeneralError: 284,
  DeviceRegistrationInvalidInput: 300,
  DeviceRegistrationOperationFailed: 302,
  DeviceRegistrationPending: 301,
  DeviceRegistrationPhoneCountryDetectionFailed: 304,
  DeviceRegistrationPhoneNormalizationFailed: 303,
  DeviceRegistrationRateExceeded: 299,
  DigitsCannotReuseCurrentEmail: 370,
  DirectMessageCannotAvCallOtherUser: 482,
  DirectMessageCannotDmOtherUser: 349,
  DirectMessageCannotHaveBothTweetAndMedia: 297,
  DirectMessageConversationMetadataNotFound: 475,
  DirectMessageConversationNameTooLong: 321,
  DirectMessageConversationNotFound: 279,
  DirectMessageDailyLimitUpsell: 502,
  DirectMessageDeleteError: 153,
  DirectMessageDestroyPermissionsError: 152,
  DirectMessageDuplicate: 311,
  DirectMessageGenericUserCouldNotBeAdded: 322,
  DirectMessageInactiveDevice: 407,
  DirectMessageMustFollowFirst: 209,
  DirectMessageNotFound: 154,
  DirectMessageOtherUserNotFollowing: 150,
  DirectMessageRecipientBlocksSender: 282,
  DirectMessageRecipientDeviceIsNotActiveForSecretDms: 414,
  DirectMessageRecipientDoesNotFollowSenderWithUnverifiedPhoneNumber: 277,
  DirectMessageRecipientInSecretDmsDisabledCountry: 412,
  DirectMessageRecipientIsNotBlueVerifiedForSecretDms: 470,
  DirectMessageRecipientIsNotRegisteredForSecretDms: 419,
  DirectMessageReplyNotInConversation: 474,
  DirectMessagesAvCallSettingSenderIsNotFollowed: 491,
  DirectMessagesAvCallSettingSenderIsNotVerified: 490,
  DirectMessageSenderDeviceIsNotActiveForSecretDms: 413,
  DirectMessageSenderInSecretDmsDisabledCountry: 411,
  DirectMessageSenderIsNotBlueVerifiedForSecretDms: 469,
  DirectMessageSenderIsNotRegisteredForSecretDms: 418,
  DirectMessageSenderIsNotSubscribedToRecipientForMessageRequests: 478,
  DirectMessageSenderIsNotVerifiedForMessageRequests: 476,
  DirectMessageSenderIsNotVerifiedRateLimited: 477,
  DirectMessagesRecipientDeviceOrAppDoesNotSupportAvCalls: 488,
  DirectMessagesRecipientDisabledAvCalls: 487,
  DirectMessagesRecipientDoesNotTrustSender: 486,
  DirectMessagesSenderBlocksRecipient: 389,
  DirectMessagesSenderIsNotVerifiedForAvCallsUpsell: 481,
  DirectMessageTooFewParticipants: 281,
  DirectMessageTooLongError: 354,
  DirectMessageTooManyParticipants: 280,
  DirectMessageTweetNotFound: 298,
  DirectMessageUnregisteredDevice: 468,
  DirectMessageUserNotInConversation: 278,
  DmAccessRequired: 93,
  DmSpamTimeout: 252,
  DowntimeAlert: 156,
  DtabOverrideDarkmoded: 296,
  DuplicateBookmark: 405,
  DuplicateFavorite: 139,
  DuplicateFollowRequest: 160,
  DuplicateStatusError: 187,
  EmailDeliveryError: 71,
  EmailRateLimitExceeded: 129,
  EmailTweetSendingError: 223,
  EncryptedDmsMaximumDeviceLimited: 479,
  EndpointDeprecated: 68,
  EndpointFeatureDeprecated: 97,
  EndpointRetired: 251,
  EULANotAccepted: 313,
  ExclusiveTweetEngagementNotAllowed: 451,
  ExpiredLoginVerificationRequest: 235,
  ExpiredPin: 310,
  ExpiredQrCode: 374,
  FailureSendingLoginVerificationRequest: 266,
  FavoriteRateLimitExceeded: 143,
  FeatureAccessLimited: 388,
  FieldEditNotAllowed: 464,
  FlagPossiblySensitiveScribeError: 98,
  FollowBlockedUserError: 162,
  FollowError: 167,
  FollowingInformationUnavailable: 138,
  FollowingStatusUnauthorized: 140,
  FollowRateLimitExceeded: 161,
  FollowRequestGuardianApprovalRequired: 506,
  ForbiddenMissingParameter: 170,
  ForcePasswordReset: 244,
  FormatNotSupported: 208,
  GenericAccessDenied: 37,
  GenericBadRequest: 214,
  GenericConflict: 355,
  GenericDarkmode: 28,
  GenericEndpointOffline: 180,
  GenericForbidden: 200,
  GenericNotFound: 34,
  GenericSuspended: 159,
  GenericThriftException: 100,
  GenericUserNotFound: 50,
  GenericValidationFailure: 356,
  GeolocationError: 125,
  GetRequired: 201,
  HashtagLengthLimitInTweetExceeded: 384,
  HashtagLimitInTweetExceeded: 373,
  IdsOfContactsError: 199,
  ImageUpdateError: 123,
  InactiveUser: 141,
  IncorrectChallengeResponse: 236,
  IndeterminateSource: 163,
  IneligibleFor2faAfterModification: 403,
  InReplyToTweetNotFound: 385,
  InsufficientListParameters: 112,
  InsufficientTargetUserParameters: 113,
  InternalApplicationAuthenticationDenied: 202,
  InternalError: 131,
  InvalidAccuracy: 5,
  InvalidAttribute: 42,
  InvalidBrandBanner: 211,
  InvalidConversationKeysProvidedForNewSecretConvo: 473,
  InvalidCoordinates: 3,
  InvalidCountryCodes: 363,
  InvalidCreationToken: 39,
  InvalidCredentials: 32,
  InvalidCredentialsOneFactorEligible: 267,
  InvalidCurrentPassword: 114,
  InvalidDesktopCallback: 417,
  InvalidDeviceRelationship: 206,
  InvalidEmailAddress: 56,
  InvalidEnabledFor: 149,
  InvalidGranularity: 4,
  InvalidHeaders: 423,
  InvalidHexColor: 121,
  InvalidId: 8,
  InvalidIds: 96,
  InvalidIp: 11,
  InvalidJsonSyntax: 369,
  InvalidLanguage: 95,
  InvalidMaxResults: 9,
  InvalidMediaId: 324,
  InvalidMetricsJson: 397,
  InvalidOrSuspendedApp: 416,
  InvalidParameter: 44,
  InvalidPlaceJson: 46,
  InvalidPromotedContentLogEvent: 70,
  InvalidQrCode: 375,
  InvalidRequestIpv6Token: 426,
  InvalidRequestToken: 347,
  InvalidRequestUrl: 47,
  InvalidRequestUrlForbidden: 195,
  InvalidRetweetForStatus: 328,
  InvalidReverseAuthCredentials: 101,
  InvalidTimeGranularity: 364,
  InvalidTimescale: 31,
  InvalidTrimPlace: 79,
  InvalidUrl: 408,
  InvalidUtf8: 91,
  InvalidUUID: 365,
  InvalidValues: 366,
  IpResolverNotAvailable: 427,
  JsonProcessingError: 358,
  ListAdminRightsError: 104,
  ListNotAMemberError: 110,
  ListUnauthorizedSubscriptionError: 115,
  LocationNameMustBeSpecified: 312,
  LocationUpdateFailure: 128,
  LoggedOut: 126,
  LoginVerificationAlreadyEnabled: 248,
  MaximumMembersExceeded: 105,
  MaximumSearchRecordingsExceeded: 391,
  MediaNotFound: 325,
  MediaTooLarge: 193,
  MentionLimitInTweetExceeded: 371,
  MessageSendError: 151,
  MessageSendUnknownError: 155,
  MissingCredentials: 376,
  MissingEmailAddress: 224,
  MissingLoginVerificationRequest: 237,
  MissingOneFactorLoginVerificationParams: 268,
  MissingParameter: 38,
  MissingQuery: 25,
  MobileSettingsCouldNotUpdateSleep: 351,
  MobileSettingsEnabledForMissing: 338,
  MobileSettingsFileNotFound: 333,
  MobileSettingsIncorrectApplicationId: 342,
  MobileSettingsInvalidValueFound: 336,
  MobileSettingsNoDevicesFound: 339,
  MobileSettingsNoIncomingPushSettings: 340,
  MobileSettingsNoIncomingSettings: 343,
  MobileSettingsNoIncomingSmsSettings: 341,
  MobileSettingsSettingNotFound: 335,
  MobileSettingsSettingObjectNotFound: 337,
  MobileSettingsTemplateNotFound: 332,
  MobileSettingsUnsupportedTransport: 334,
  MobileSettingsUserNotFound: 331,
  MomentCapsuleAccessError: 401,
  MomentUnavailableForNewsCamera: 424,
  MultipleMissingParameters: 165,
  MultipleUserNotFound: 166,
  MustProvideCoordinatesIpQueryOrAttributes: 12,
  NarrowcastNotSupported: 119,
  NewPasswordLong: 438,
  NewPasswordShort: 437,
  NewPasswordWeak: 238,
  NoDataForPoint: 6,
  NoDataForPointRadius: 7,
  NoFollowRequest: 49,
  NoLocationForIp: 13,
  NonsupportingClientRequiresLoginVerification: 329,
  NoScreenNameProvided: 20,
  NoSelectedBackgroundError: 133,
  NoSmsVerifyExists: 308,
  NoTargetUser: 107,
  NotAuthorizedToViewUser: 22,
  NotEligibleForEdit: 466,
  NotEnoughFollowers: 387,
  NotMutingTargetList: 434,
  NotMutingTargetUser: 272,
  NoTwoFactorAuthMethodFound: 400,
  NotYetApprovedLoginVerification: 253,
  NudgeReceived: 439,
  OauthException: 350,
  OauthTimestampException: 135,
  OfflineCodeSync: 254,
  OnboardingFlowFailure: 398,
  OnboardingFlowRetriableFailure: 399,
  OneFactorMethodIsNotSupported: 345,
  OtherUserNotBlocked: 146,
  OtherUserSuspended: 63,
  OverCapacity: 130,
  OverLimit: 33,
  OverlimitAddressBookApi: 14,
  OverLimitLogin: 243,
  OverLimitLoginVerificationAttempt: 246,
  OverLimitLoginVerificationStart: 245,
  OverMediaEntitiesPerUpdateLimit: 192,
  OverPhotoLimit: 191,
  OverStatusUpdateLimit: 185,
  PageIsForbidden: 94,
  ParameterDeprecated: 182,
  ParameterLimitExceeded: 352,
  PasswordChangeDeniedByScarecrow: 480,
  PasswordRequiredForEmailUpdate: 436,
  PasswordResetExpiredToken: 58,
  PasswordResetInvalidHash: 59,
  PasswordResetMismatchedEntries: 60,
  PasswordResetPermissionsError: 57,
  PasswordSmsResetOptOut: 117,
  PasswordSmsResetPwSeedNotExist: 116,
  PasswordVerificationRequired: 410,
  PhoneRemovalRequiresEmail: 503,
  PremiumContentCreateNotAuthorized: 494,
  PremiumContentEngagementNotAllowed: 495,
  PremiumContentInvalidParams: 493,
  ProcessingInProgress: 213,
  ProfileBannerUploadsDisabled: 212,
  PromotedContentOfflineError: 51,
  PromotedSearchNoQuery: 52,
  ProtectedStatusFavoriteError: 142,
  ProtectedStatusShareViaEmailError: 217,
  ProtectedTweetBookmarkError: 406,
  PushForbidden: 137,
  RateLimitExceeded: 88,
  ReadOnlyTokenAuthenticationNotAllowed: 445,
  RecordInvalid: 145,
  RejectedLoginVerificationRequest: 241,
  RequireActivityMustBeTrueOrFalse: 66,
  RequiredFieldMissing: 357,
  RequiresLoginVerification: 231,
  RequiresTemporaryPassword: 255,
  ResourceNotFound: 55,
  RestrictedAccessShareViaEmailError: 218,
  RestrictedAuthToken: 220,
  RetweetDarkmoded: 19,
  RetweetIdBookmarkError: 463,
  RockdoveError: 10,
  RockdoveInvalidArgumentError: 41,
  RootAuthorBlockedUserReplyNotAllowed: 499,
  ScheduledInPast: 273,
  ScheduledTooFarInFuture: 274,
  ScheduleInvalid: 276,
  SearchCreationError: 172,
  SearchDeletionError: 171,
  SearchRecordingNotFound: 390,
  SelfBlockError: 147,
  SelfFollowError: 158,
  SelfMuteError: 271,
  SessionModificationFailed: 394,
  SessionModificationNotAuthorized: 393,
  SessionNotFound: 392,
  ShareViaEmailIpRateLimitExceeded: 219,
  ShareViaEmailRateLimitExceeded: 216,
  SizeOutOfRange: 367,
  SmsVerifyGeneralError: 293,
  SmsVerifyInvalidPin: 294,
  SmsVerifyRateLimitExceeded: 295,
  SoftUserActionSpamDenied: 382,
  SoftUserCreationSpamDenied: 381,
  SpamRateLimitExceeded: 205,
  SslRequired: 92,
  StaleTweetEngagementNotAllowed: 461,
  StaleTweetQuoteTweetNotAllowed: 462,
  StaleTweetRetweetNotAllowed: 465,
  StatusActionPermissionError: 183,
  StatusCreationError: 189,
  StatusMalwareError: 188,
  StatusNotFound: 144,
  StatusNotFoundForbidden: 168,
  StatusTooLongError: 186,
  StatusUpdateError: 184,
  StatusUpdateForbidden: 194,
  StatusViewForbidden: 179,
  SteamCreationException: 452,
  SteamGetException: 454,
  StrictMustBeTrueOrFalse: 65,
  SuperFollowsCreateNotAuthorized: 447,
  SuperFollowsInvalidParams: 448,
  TalonUrlMalware: 69,
  TalonUrlUnrenderable: 84,
  TargetUserNotFavoriteFollowing: 265,
  TargetUserNotFollowing: 264,
  TargetUserNotFound: 108,
  TargetUserNotRelatedToList: 109,
  TargetUserNotSpecified: 164,
  TargetUserSuspended: 111,
  TieredActionAccessTokenGrantSpam: 306,
  TieredActionAccessTokenRevokeSpam: 307,
  TieredActionChallengeCaptcha: 263,
  TieredActionConversationSpammer: 292,
  TieredActionFavoriteSpammer: 283,
  TieredActionFollowCreeper: 227,
  TieredActionFollowSpammer: 225,
  TieredActionSignupSpammer: 222,
  TieredActionSignupSpammerPhoneVerify: 240,
  TieredActionTweetCreeper: 228,
  TieredActionTweetSpammer: 226,
  TieredActionTweetUrlSpam: 429,
  TimelineAuthorizationRequired: 196,
  TimeNotFuture: 362,
  TimeNotPast: 368,
  TimeOut: 29,
  TimeoutRequestRainbird: 48,
  TimeParameterOrderError: 181,
  TokenLimitExceeded: 210,
  TokenMissing: 378,
  TokenRetrievalException: 377,
  TokenSecurityLevelAgreementPolicyFailure: 446,
  TooLateToEdit: 275,
  TooManyDevices: 134,
  TooManyTerms: 18,
  TOOMomentsList: 449,
  TrendDataUnavailable: 35,
  TrendsAvailableTransientException: 103,
  TrustedFriendsCreateNotAllowed: 459,
  TrustedFriendsEngagementNotAllowed: 457,
  TrustedFriendsInvalidParams: 455,
  TrustedFriendsQuoteTweetNotAllowed: 460,
  TrustedFriendsRetweetNotAllowed: 456,
  TweetEngagementsLimited: 425,
  TweetIsBounced: 421,
  TweetIsBounceDeleted: 422,
  UnexpectedDeviceProvided: 291,
  UnknownInterpreterError: 190,
  UnsupportedDevice: 148,
  UnsupportedProfileImageSize: 24,
  UnusedBackgroundUploadError: 132,
  UpdateProfileColorsError: 122,
  UrlLimitInTweetExceeded: 372,
  UserActionRateLimitExceeded: 344,
  UserAlreadyHasVerifiedPhone: 287,
  UserIsNotOneFactorEligible: 346,
  UserIsNotSdkUser: 269,
  UserMustBeAlcoholAgeScreened: 250,
  UserSleeping: 230,
  V11Restricted: 453,
  V11TierRestricted: 467,
  ValidationFailure: 85,
  ValidIpv6TokenRequired: 428,
  ValueCannotBeEmpty: 361,
  ValueTooLarge: 359,
  ValueTooSmall: 360,
  VerifiedDeviceNotFound: 157,
  VideoTranscodingError: 314,
  VoiceVerifyRateLimitExceeded: 395,
  WoeidDataUnavailable: 30,
  WrongHttpMethod: 86,
} as const;

export type XErrorCodeName = keyof typeof XErrorCode;
export type XErrorCodeValue = (typeof XErrorCode)[XErrorCodeName];

/** Reverse index mapping numeric X API error code to canonical symbol name. */
export const X_ERROR_NAME_BY_CODE: Readonly<Record<number, string>> = Object.fromEntries(
  Object.entries(XErrorCode).map(([name, code]) => [code, name]),
);

/** Look up the canonical `x-web` error name for a numeric API error code. */
export function getXErrorName(code: number): string | null {
  return X_ERROR_NAME_BY_CODE[code] ?? null;
}

/** Codes that force session logout (`Id` set in `x-web`). */
export const FATAL_LOGOUT_ERROR_CODES: ReadonlySet<number> = new Set([
  XErrorCode.BadOauthToken,
  XErrorCode.RestrictedAuthToken,
]);

/** Fatal viewer-session / auth errors (`Ld` set in `x-web`). */
export const FATAL_AUTH_ERROR_CODES: ReadonlySet<number> = new Set([
  XErrorCode.BadOauthToken,
  XErrorCode.RestrictedAuthToken,
  XErrorCode.InvalidCredentials,
  XErrorCode.BadAuthenticationData,
]);

/** Codes that trigger the Bouncer / locked-account redirect flow (`Qte` set in `x-web`). */
export const BOUNCER_ERROR_CODES: ReadonlySet<number> = new Set([
  XErrorCode.AccessDeniedByBouncer,
  XErrorCode.ReadOnlyTokenAuthenticationNotAllowed,
]);

/** Account suspension / inactivity error codes. */
export const SUSPENDED_ERROR_CODES: ReadonlySet<number> = new Set([
  XErrorCode.CurrentUserSuspended,
  XErrorCode.InactiveUser,
  XErrorCode.GenericSuspended,
]);

/** Tweet edit eligibility / window / staleness error codes. */
export const EDIT_INELIGIBLE_ERROR_CODES: ReadonlySet<number> = new Set([
  XErrorCode.TooLateToEdit,
  XErrorCode.StaleTweetEngagementNotAllowed,
  XErrorCode.StaleTweetQuoteTweetNotAllowed,
  XErrorCode.FieldEditNotAllowed,
  XErrorCode.StaleTweetRetweetNotAllowed,
  XErrorCode.NotEligibleForEdit,
]);

/** Rate-limit / daily-post-limit error codes. */
export const RATE_LIMIT_ERROR_CODES: ReadonlySet<number> = new Set([
  XErrorCode.RateLimitExceeded,
  XErrorCode.UserActionRateLimitExceeded,
  XErrorCode.DailyPostLimitExceeded,
]);

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && "type" in value;
}

function propKeyName(prop: AstNode): string | null {
  const key = prop.key;
  if (!isAstNode(key)) return null;
  if (key.type === "Identifier" && typeof key.name === "string") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  return null;
}

function numericLiteral(node: unknown): number | null {
  if (!isAstNode(node)) return null;
  if (node.type === "Literal" && typeof node.value === "number" && Number.isFinite(node.value)) {
    return node.value;
  }
  if (
    node.type === "UnaryExpression" &&
    node.operator === "-" &&
    isAstNode(node.argument) &&
    node.argument.type === "Literal" &&
    typeof node.argument.value === "number"
  ) {
    return -node.argument.value;
  }
  return null;
}

function walkAst(node: unknown, visit: (n: AstNode) => void): void {
  if (!isAstNode(node)) return;
  visit(node);
  for (const val of Object.values(node)) {
    if (Array.isArray(val)) {
      for (const item of val) walkAst(item, visit);
    } else if (isAstNode(val)) {
      walkAst(val, visit);
    }
  }
}

/**
 * Dynamically extract the canonical X API error-code map from any live `x-web`
 * `startup-*.js` bundle by locating the object literal defining
 * `AccessDeniedByBouncer: 326` and `PasswordVerificationRequired: 410`.
 */
export function extractErrorCodesFromSource(source: string): Record<string, number> {
  if (
    !source.includes("AccessDeniedByBouncer") ||
    !source.includes("PasswordVerificationRequired")
  ) {
    return {};
  }
  let program: unknown;
  try {
    program = parseSync("startup.js", source, { sourceType: "module" }).program;
  } catch {
    return {};
  }

  let best: Record<string, number> = {};
  walkAst(program, (node) => {
    if (node.type !== "ObjectExpression" || !Array.isArray(node.properties)) return;
    if (node.properties.length < 50) return;
    const candidate: Record<string, number> = {};
    for (const prop of node.properties) {
      if (!isAstNode(prop) || prop.type !== "Property") continue;
      const key = propKeyName(prop);
      const val = numericLiteral(prop.value);
      if (key && val !== null) candidate[key] = val;
    }
    if (
      candidate.AccessDeniedByBouncer === 326 &&
      candidate.PasswordVerificationRequired === 410 &&
      Object.keys(candidate).length > Object.keys(best).length
    ) {
      best = candidate;
    }
  });
  return best;
}
