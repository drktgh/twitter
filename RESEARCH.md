# Research — Live X (`x-web`) APIs, Headers, Feature Flags & Framework Audit

> Snapshot audited read-only on **2026-12-20** against live `x-web` build `7351963b9c12e8f4c0c2a4d0772cd5b14af2e72b` (`1,363` cached / `1,371` discovered chunks, `874` GraphQL ops, `1,503` shared fragments, `12` stored-op refs, `110` REST endpoints, `445` cached / `460` startup-bundle feature flags, and `29` unique `__relay_internal__pv__*` Relay providers). Zero cookies, tokens, or session contents are included.

---

## 1. Live GraphQL Catalog (`874` Ops Across `26` Domains)

- **Operations:** `874` total (`616` `query` / `GET`, `258` `mutation` / `POST`).
- **Shared fragments:** `1,503` across `176` types (largest: `Tweet` 315, `User` 177, `Query` 75, `TweetResults` 50, `BirdwatchProfile` 42, `Broadcast` 36, `Community` 32, `BirdwatchNote` 32, `ApiMediaEntity` 30, `List` 15, `ElectionRace` 10, `FinanceAsset` 9).
- **Stored-operation references (`12` total, `11` absent from `graphql.operations`):** Delegate team management (`GroupDetailDelegateQuery`, `GroupsDelegateQuery`, `MembersDelegateQuery`, `useAddMemberModalMutation_add_Mutation`, `useChangeMemberRoleModalMutation_change_Mutation`, `useMemberMenuMutation_cancel_invite_Mutation`, `useMemberMenuMutation_remove_Mutation`), Audience/Video downloads (`AudienceAndTaggingQuery`, `AudienceAndTaggingAllowVideoDownloadsMutation`), DMs/Sessions (`DmMutedTimeline`, `UserSessionsList`), and overlap `UserByScreenName`.

| Domain | Total | Q / M | Representative Operations |
|---|---:|---:|---|
| Sports & Live Scores | 122 | 104 / 18 | `MLBGameHydrate`, `NBALiveGame`, `NFLGameOdds`, `NHLStandings`, `SoccerGameHydrate`, `SportsHubBySport`, `FollowTeamRoster` |
| Communities | 86 | 46 / 40 | `CommunityByRestId`, `communityTimelineQuery`, `communityJoinButtonJoinMutation`, `communityMembersQuery`, `communityModerationLogQuery`, `communitySpamKeywordsMutation` |
| Tweets, Composer & Disclosures | 69 | 45 / 24 | `TweetResultByRestId`, `TweetDetail`, `CreateTweet`, `createTweetNoteTweetMutation`, `deleteTweetMutation`, `FavoriteTweet`, `pinTweetMutation`, `tweetEditHistoryQuery`, `contentDisclosureModalUpdateMutation`, `brandPartnerReviewApproveMutation`, `gifPickerModalQuery` |
| Users, Profiles & Relationships | 64 | 46 / 18 | `UserByScreenName`, `UsersByRestIds`, `AboutAccountQuery`, `userExtendedProfileQuery`, `UserTweets`, `UserArticlesTweets`, `verifiedFollowersQuery`, `followersYouFollowQuery`, `acceptFollowRequestMutation`, `removeFollowerMutation`, `useWorkExperienceWritesCreateMutation` |
| Verified Orgs, Premium & Billing | 56 | 37 / 19 | `PremiumHubQuery`, `verifiedWelcomeQuery`, `verifiedAffiliatesQuery`, `verifiedOrgCheckoutMutation`, `premiumBusinessTierSwitchInitiateMutation`, `verifiedCancelSubscriptionMutation` |
| Auth, Account, Settings & Delegates | 55 | 31 / 24 | `viewerQuery`, `ViewerClaimsQuery`, `AccountParodyUpdateLabelMutation`, `passkeyQuery`, `login_verificationQuery`, `delegateAccountsQuery`, `faceLivenessHostCreateSessionMutation`, `palmLivenessHostCreateSessionMutation`, `id_verification_startMutation`, `autoTranslateSettingsButtonSaveMutation` |
| Community Notes (Birdwatch) | 51 | 35 / 16 | `CommunityNotesHomePageQuery`, `useNoteEditorCreateMutation`, `useNoteRatingCreateMutation`, `useAppealMutation`, `MediaHistoryPageQuery`, `ContributorProfilePageQuery`, `noteTranslationFeedbackMutation` |
| Spaces, Broadcasts & Live Chat | 45 | 28 / 17 | `AudioSpaceById`, `spaceCardSubscribeMutation`, `BroadcastQuery`, `LatestBroadcastQuery`, `UserLiveTimeline`, `broadcastChatSessionSendMutation`, `reactToMessageMutation`, `exploreLiveQuery` |
| Lists | 33 | 22 / 11 | `ListByIdQuery`, `ListTimeline`, `ListCreate`, `ListMemberAdd`, `setListMembershipRemoveMutation`, `listMembersQuery`, `listSubscribersQuery`, `listsManagementQuery`, `userListsQuery`, `ListsDiscovery`, `listBannerFieldPutMutation`, `pinListButtonPinMutation` |
| Creator Studio & Analytics | 29 | 29 / 0 | `accountOverviewDailyQuery`, `audienceOverviewDataQuery`, `postDetailsProviderQuery`, `postDetailsProviderRealtimeDataQuery`, `tweetAnalyticsQuery`, `videoDetailsProviderQuery` (`amplify_revenue`) |
| X Money & Payments | 25 | 20 / 5 | `moneyAccessGateQuery`, `paymentsSessionCreateAuthTokenMutation`, `likeTransferCreateTransferMutation`, `MoneyClaimMetadataQuery`, `moneyCreatorHandoffLinkPayoutMutation`, `xmoneyApiLinkCheckoutSessionPreviewQuery` |
| Elections & Live Events | 25 | 23 / 2 | `electionsHubQuery`, `electionLiveResultsQuery`, `electionRaceForecastQuery`, `electionPollAveragesQuery`, `liveEventTimelineQuery`, `liveEventReminderButtonMutation` |
| Ads, Boost & Quick Promote | 23 | 17 / 6 | `boostedPostsQuery`, `boostMyPostsQuery`, `quickPromoteFlowQuery`, `quickPromoteBudgetSelectCreatePromotionMutation`, `preRollAdsEligibilityQuery` |
| Safety, Moderation & Appeals | 21 | 13 / 8 | `blockedAccountsQuery`, `mutedAccountsQuery`, `hideReplyItemMutation`, `unhideReplyMutation`, `hiddenRepliesModeratedTimelineQuery`, `leaveConversationMutation`, `downvoteButtonCreateMutation`, `postLabelPageSubmitAppealMutation` |
| Cashtags, Smart Tags & Finance | 21 | 19 / 2 | `cashtagTypeaheadQuery`, `cashtagAttachmentsExactMatchQuery`, `TickerOverviewQuery`, `TickerPostsQuery`, `TickerYearStatsQuery`, `smartTagChartSheetQuery`, `watchlistToggleAddMutation` |
| Search, Explore & Trends | 20 | 19 / 1 | `SearchByRawQuery`, `globalSearchTypeaheadQuery`, `mentionTypeaheadQuery`, `hashtagTypeaheadQuery`, `explorePageQuery`, `exploreTrendsQuery`, `exploreForYouQuery`, `ExploreNewsFeed`, `StoryTopicStories` |
| Grok & AI | 19 | 13 / 6 | `grokAccountJwtQuery`, `LinkGrokAccount`, `GrokShare`, `grokSettingsQuery`, `grokSettingsPreferencesMutation`, `GrokCategoryTopics`, `GrokTags`, `AiTrendById`, `AiTrendByRestId` |
| Bookmarks & Folders | 17 | 8 / 9 | `BookmarkTimeline`, `bookmarkSearchQuery`, `BookmarkAdd`, `BookmarkDelete`, `bookmarkFolderPagesQuery`, `bookmarkCollectionQuery`, `bookmarksCreateFolderModalMutation`, `bookmarksFolderModalsEditMutation`, `bookmarksAddToFolderPutMutation`, `historyClearMutation` |
| Articles (Long-Form) | 15 | 8 / 7 | `ArticleByEntityIdQuery`, `ArticleByTweetId`, `UserArticlesTweets`, `articleComposerCreateDraftMutation`, `articleComposerUpdateContentMutation`, `articleComposerPublishMutation`, `articleReaderModeByTweetIdQuery` |
| Business Insights & Monitoring | 15 | 10 / 5 | `businessInsightsOverviewTabQuery`, `businessInsightsMonitorTabPostsQuery`, `createInsightInputMutation`, `queryInputMutation`, `toggleAlertNotificationMutation` |
| Creator Subscriptions | 15 | 10 / 5 | `UserSuperFollowTweets`, `creatorSubscribePaywallQuery`, `creatorSubscribeButtonMutation`, `creatorSubscribersQuery`, `creatorSubscriptionsManageCancelMutation` |
| Drafts & Scheduled Posts | 13 | 7 / 6 | `draftPostsQuery`, `saveDraftTweetCreateMutation`, `deleteDraftTweetsMutation`, `scheduledPostsQuery`, `scheduleTweetCreateMutation`, `deleteScheduledTweetMutation` |
| Timelines & Immersive Feeds | 13 | 9 / 4 | `HomeTimeline`, `HomeLatestTimelineQuery`, `genericTimelineQuery`, `immersiveTimelineQuery`, `pinnedTimelinesQuery`, `pinButtonMutation`, `feedbackContextApplyMutation` |
| Handle Marketplace | 10 | 7 / 3 | `dropsListQuery`, `handlePageQuery`, `handlesViewerQuery`, `requestsListQuery`, `watchButtonAddMutation`, `watchlistListQuery` |
| Notifications | 8 | 6 / 2 | `NotificationsTimeline`, `notificationDetailQuery`, `tweetNotificationsQuery`, `fetchNotificationBadgeCountsQuery`, `useReportNotificationsSeenMutation`, `email_notificationsMutation` |
| XChat & DMs | 4 | 4 / 0 | `chatInviteHandoffQuery`, `xchatUnreadCountShowAllGrokBotsQuery`, `dmReportMessageListSlotQuery`, `screenNameMessagesCreateQuery` |

### 1.1 Content Disclosures, Paid Sponsorship & AI / Grok Provenance

Verified directly in `contentDisclosure_tweet`, `contentDisclosureModal_tweet`, `contentDisclosurePaidPartnershipLabel_tweet`, `brandPartnerReview_tweet`, and `CreateTweet`:

- **Paid sponsorship / partnership:**
  - `tweet.content_disclosure.advertising_disclosure.is_paid_promotion: boolean`
  - `tweet.content_disclosure.advertising_disclosure.brand_partner.{status, allow_brand_boost, brand_user_results}`
- **Made with AI:**
  - `tweet.content_disclosure.ai_generated_disclosure.has_ai_generated_media: boolean`
  - `tweet.content_disclosure.ai_generated_disclosure.can_edit: boolean`
  - `tweet.content_disclosure.ai_generated_disclosure.ai_generated_detection_source`: `"UserDeclared" | "GrokSignature" | "C2paClient" | "AgentApplied"`
- **Made by Grok:**
  - `ai_generated_detection_source === "GrokSignature"` (cryptographic Grok provenance), and/or
  - `tweet.media_entities2[].grok_post_id` (media entity linked back to the generating Grok post).
- **Live mutations:**
  - At post time (`CreateTweet` / `createTweetNoteTweetMutation`): `content_disclosure_options: { advertising_disclosure?: { is_paid_promotion: true }, ai_generated_disclosure?: { has_ai_generated_media: true, ai_generated_detection_source: "UserDeclared" } }`
  - Post-edit: `contentDisclosureModalUpdateMutation` & `contentDisclosureModalRemoveMutation` (`{ tweet_id, advertising_disclosure, ai_generated_disclosure }`)
  - Brand partner approval: `brandPartnerReviewApproveMutation`, `brandPartnerReviewApproveCreatorMutation`, `brandPartnerReviewDenyMutation` (`{ tweet_id, user_id }`)

### 1.2 Other Modern X Features Present in the Catalog

- **Cashtags & Finance (`21` ops):** `FinanceAsset` / `FinanceSmartTagInfo` (`quote`, `stock`/`crypto`, `chain_logo_url`, `tradable_platforms`), watchlists.
- **Edit History & Reply Controls:** `tweetEditHistoryQuery`, `pinTweetMutation`, `highlightItemHighlightMutation`, `hideReplyItemMutation`, `hiddenRepliesModeratedTimelineQuery`, `leaveConversationMutation`, `changeConversationControlPutMutation`, `downvoteButtonCreateMutation`, toxic reply filter (`repliesMutation`), label appeals.
- **Quotes:** No dedicated `QuotesTimeline` op exists in `x-web`; live X queries quotes via `SearchByRawQuery` with `rawQuery: "quoted_tweet_id:<id>"`.
- **Account Transparency & Identity:** `AboutAccountQuery` (`about_profile`), `AccountParodyUpdateLabelMutation`, `passkeyQuery`, face/palm liveness, `delegateAccountsQuery`.
- **Handle Marketplace, X Money & Revenue Analytics:** `dropsListQuery`/`requestsListQuery`, `likeTransferCreateTransferMutation`, `videoDetailsProviderQuery` (`amplify_revenue.revenue_usd`).

### 1.3 Existing `@drktgh/twitter` Namespace Fixes Found

- **`users.getById` (`src/namespaces/users.ts`):** `intentFollowUserByRestIdQuery` only returns `{ core: { screen_name } }` (no `rest_id`, name, avatar, bio, or stats), and `UserByRestId` is absent from `x-web`. Switch to `setupProfileFlowSlotViewerProfileQuery`, batch `UsersByRestIds`, or chain `screen_name -> UserByScreenName`.
- **`lists.ts`:** Add `ListMemberAdd` (`list_member_add_v4`), `ListTimeline` (`tweets_timeline`), `listSubscribersQuery`, `listsManagementQuery`, `userListsQuery`, `ListsDiscovery`, `pinListButton*`, `listBannerFieldPutMutation`.
- **`bookmarks.ts`:** Add `bookmarkFolderPagesQuery` / `bookmarksAddToFolderFoldersQuery`, `bookmarkCollectionQuery`, `bookmarksAddToFolder{Put,Remove}Mutation`, `bookmarksFolderModalsEditMutation`, and `historyClearMutation`.
- **`tweets.ts`:** Add `pinTweetMutation`/`unpinTweetMutation`, `highlightItem*`, `hideReplyItemMutation`/`unhideReplyMutation`, `tweetEditHistoryQuery`, `changeConversationControl*`, `contentDisclosureModal*`, `brandPartnerReview*`, and consider `CachedFocalTweetQuery` for richer `tweets.get`.
- **`search.ts`:** Fix `search.tweets({ product: "People" })` (currently calls `parseTimeline` instead of `parseUserTimeline`); add GraphQL `globalSearchTypeaheadQuery` (cashtags), `mentionTypeaheadQuery`, and `hashtagTypeaheadQuery`.

---

## 2. REST Catalog (`110` Endpoints Across `15` Domains)

`40` endpoints carry Valibot response schemas (`[V]`); `70` are untyped (`[U]`). All target `https://api.x.com` except `/i/api/graphql` (`https://x.com`).

| Domain | Count | [V] / [U] | Notable Endpoints & Multi-Method Caveats |
|---|---:|---:|---|
| Account Core, Profile & Multi-Account | 18 | 5 / 13 | `settings.json` (**GET+POST**, 23 sites), `backup_code.json` (**GET+POST**), `user_twitter_data` (**GET+POST+PUT**), `multi/{list,switch,logout_all}.json`, `update_profile{,_image,_banner}.json`, `verify_password.json`, `deactivate.json`, `logout.json` |
| Account Personalization & Privacy | 7 | 3 / 4 | `p13n_preferences.json` (**GET+POST**), `p13n_data.json`, `partner_interests.json`, `sync_optout_settings.json` |
| Blocks, Friends & Friendships | 8 | 6 / 2 | `friendships/{create,destroy,update,incoming}.json`, `blocks/{create,destroy}.json`, `friends/{list,following/list}.json` |
| Contacts / Address Book | 3 | 0 / 3 | `contacts/{addressbook,upload_v2,destroy/all}.json` |
| Mutes (Filters, Convos, Keywords, Users) | 10 | 8 / 2 | `mutes/advanced_filters.json` (**GET+POST**), `mutes/keywords/{list,create,update,destroy,discouraged}.json`, `mutes/{users,conversations}/{create,destroy}.json` |
| Users Email / Phone Availability | 3 | 3 / 0 | `users/email_phone_info.json`, `users/phone_number_available.json` |
| Notifications, Devices & Badge Count | 4 | 2 / 2 | `notifications/settings/${e}.json` (32 sites), `/2/badge_count/badge_count.json` (uses `x-web-auth-multi-user-id` & `x-twitter-active-user: no`), `device/unregister.json` |
| DM & E2EE Key Registry | 3 | 1 / 2 | `dm/user/update_relationship_state.json`, `keyregistry/{extract_public_keys,delete}/*` |
| Media Metadata, Subtitles & Tags | 3 | 0 / 3 | `media/metadata/create.json`, `media/subtitles/create.json`, `media/media_tags/delete.json` |
| Auth, Guest & OAuth 1/2 | 5 | 1 / 4 | `guest/activate.json` (**POST**, catalog mislabels GET from URL const), `oauth/{list,revoke}.json`, `/2/oauth2/{authorize,revoke_token_hash}` |
| Onboarding, Flow & Reporting | 10 | 1 / 9 | `onboarding/{begin_verification,verification_status,bounce,callback,referrer,task}.json` (classic `task.json` rejected for login), `flow/{timeline,viewer}.json`, `report/flow.json` |
| Strato Columns | 8 | 2 / 6 | `clients/permissionsState`, `search/searchSafety{,Readonly}`, `account-security/twoFactorAuthSettings2`, `onboarding/hasLaunchedPWA` |
| Search, Guide & Geo | 9 | 4 / 5 | `search/typeahead.json`, `geo/{places,delete_location_data}.json`, `/2/guide.json`, `/2/guide/{get,set}_explore_settings.json` |
| Grok / xAI | 4 | 1 / 3 | `/2/grok/add_response.json`, `/2/grok/attachment.json` (**GET+POST**, `x-xai-request-id`), `/2/grok/translation.json` |
| GraphQL Aux, Telemetry, LivePipeline & Ads | 15 | 3 / 12 | `graphql/{app_context,viewer_context,ces/p2,error_log,user_flow}`, `/1.1/live_pipeline/update_subscriptions` (`LivePipeline-Session`), `hashflags.json`, `help/settings.json`, `jot/external_referer.json`, `promoted_content/log.json`, `videoads/v2/prerolls.json` |

**Non-catalog surfaces present in `x-web` bundles:** `upload.x.com/i/media/upload.json` & **`upload2.json`** (full Valibot schemas; `video` defaults to `"amplify_video"` with **5 MiB** chunks), `jf.x.com/onboarding/web/*`, `/fleets/v1/fleetline`, and Periscope/Spaces `/api/v1/audiospace/*`. Multi-method REST paths are also currently collapsed into one `request` instead of a `requests[]` array.

---

## 3. HTTP Header Matrix & Request Metadata Audit

| Header | X Semantics | `@drktgh/twitter` Status |
|---|---|---|
| `authorization` | `Bearer <token>` (dynamic) | Sent |
| `x-twitter-auth-type` / `x-csrf-token` / `x-guest-token` | Session or guest auth | Sent (guest hardcodes `lang: "en"`; no `gt` rotation on `401`/`429`/codes `88`/`239`) |
| `x-client-transaction-id` | Live signer for `(jf\|grok\|api\|mobile).(twitter\|x).com` | Sent |
| `x-twitter-active-user` | `"yes"` active, `"no"` background (badge count) | Sent (hardcoded `"yes"`) |
| `x-twitter-client-language` | Document language (X sends `"en"` / `"en-US"`) | Sent (lowercased `"en-us"`) |
| `cookie`, `user-agent`, `accept-language`, `sec-ch-ua*`, `sec-fetch-*` | Browser stack | Sent automatically by `@drktgh/virtual` |
| `x-twitter-polling` | `"true"` on polling ops & `/fleets/v1/fleetline` | **Missing** |
| `x-act-as-user-id` / `x-contributor-version` | Delegate acting (`"1"`) unless `asLoggedInAccount` | **Missing** |
| `x-web-auth-multi-user-id` | Multi-account target ID (suppresses delegation) | **Missing** |
| `x-jf-v` / `x-jf-client-theme` / `timezone` | Jetfuel onboarding (`"JP-5"` hardcoded in `castle.ts`) | Only in `castle.ts` (not Relay requests / not dynamic) |
| `x-xai-request-id` / `x-xai-*` | Grok attachments & commerce (`crypto.randomUUID()`) | **Missing** |
| `LivePipeline-Session` | LivePipeline SSE subscriptions | **Missing** |
| `x-twitter-session-{tokenhash,signature,timestamp}` | Attested GraphQL mutations | **Missing** |
| `x-xp-forwarded-with` / `x-xp-auth-token` | X Payments auth | **Missing** |

### Request Metadata Bugs (`src/client.ts`, `src/discovery/catalog.ts`, `src/runtime/transport.ts`)
- **`asLoggedInAccount` misinterpreted:** `client.ts` maps `op.metadata.asLoggedInAccount` to `requireAuth`. In X's fetcher it actually means *"suppress delegation headers (`x-act-as-user-id`)"*, not *"skip auth"*.
- **`metadata.headers` dropped:** `catalog.ts` never parses `headers` (always `{}`), and `client.ts` never merges them. Call-site `networkCacheConfig.metadata` also holds `forcePost` (2 sites), `keepalive` (1 Relay + 2 REST), `getSendVariables` (3 sites), `asLoggedInAccount`, and `headers` (5 sites).
- **`keepalive` / `timeoutMs` / `fieldToggles` / `text` ops:** Not wired in `GraphQLCallOptions`, `RestCallOptions`, or `transport.ts` (`timeoutMs` only hits V8 `limits.timeoutMs`, not `evalAsync`'s `maxWaitMs` or `AbortSignal.timeout()`).

---

## 4. Feature Flags (`445` / `460`) & All `29` Relay Providers

### 4.1 Feature Flags (`x-feature-flags.json` vs `startup-cf99aa928033f.js`)
- Cached snapshot (`startup-ca4a8a66438f5.js`): `445` flags (`387 default`, `33 remote`, `25 unset`; `326 bool`, `50 number`, `37 string`, `7 array`, `25 null`). Top prefixes: `responsive_web_*` (213), `subscriptions_*` (41), `complat_*` (34), `rweb_*` (18), `grok_*` (15), `arkose_*` (12).
- Notable runtime flips (`false -> true`): `rweb_client_transaction_id_enabled`, `payments_auth_token_with_jwt_enabled`, `subscriptions_sign_up_enabled`, `grok_xweb_bot_promotion_enabled`, `responsive_web_trends_ui_enable_new_sidebar`. Flipped `true -> false`: `responsive_web_profile_spotlight_v0_{config,display}`, `responsive_web_location_spotlight_*`.
- Newer cached startup chunk (`startup-cf99aa928033f.js`) has `460` keys (+16 new including `content_disclosure_brand_partner_{label,review}_enabled` and `responsive_web_jetfuel_supplementary_frame_enabled`).
- **Bugs in `src/discovery/feature-flags.ts`:**
  1. `evalLiteral()` lacks `TemplateLiteral`, `CallExpression(.split)`, `BinaryExpression(+)`, `UnaryExpression(+)`, `NullLiteral`, and computed keys — **drops all 42 string & array defaults** (`390/432` vs `virtual`'s `432/432`).
  2. `LONG_DOTTED_PATTERN.exec` takes only the first match instead of the longest valid AST key list.
  3. `loadFeatureFlagsFile()` reads `parsed.bundleUrl` instead of `parsed.bundle?.url ?? parsed.bundleUrl`, always returning `null` on `.cache/x-feature-flags.json`.

### 4.2 Relay Provider Audit (`__relay_internal__pv__*` — 29 Unique Keys)
- **Current `resolveProvidedVariables()` accuracy:** `1/29` (`viewerisloggedin`) + `13/29` suffix matches (all 13 exact true positives) + **`15/29` fall back to `false`** (**6 wrong live values**, **7 wrong against defaults**).
- **The 6 live-wrong providers (returning `false` instead of `true`):**
  1. `xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider` → `ps("responsive_web_grok_show_grok_translated_post", true)` *(default `true`!)*
  2. `xclientsfeaturestranslationnoteautotranslationenabledrelayprovider` → `ps("responsive_web_grok_community_note_auto_translation_is_enabled")`
  3. `xclientsfeaturestweetsportspostcontextenabledrelayprovider` → `ps("rweb_sports_post_context_enabled")`
  4. `xclientsfeaturestweetliveeventpostcontextliveeventpostcontextenabledrelayprovider` → `ps("x_elections_post_context_enabled")`
  5. `xclientsfeaturestweetcomponentsgrokanalyzepostrelayprovider` → `ps("grok_xweb_analyze_post_enabled")`
  6. `timelineuserbioautotranslationrelayprovider` → OR of `responsive_web_grok_bio_auto_translation_in_{followers,search}_enabled`
- **Other notable non-trivial providers:** `profilespotlightenabled` (`responsive_web_profile_spotlight_v0_config`), `liveclippingenabled` (`live_clipping_lookback_sec > 0`), `xclientsfeaturesappviewercansendmoney` (runtime `canAccessPayments && !delegation`), `brandpartner{label,review}enabled` (`content_disclosure_brand_partner_{label,review}_enabled`), `replydownvoteenabled` (`rweb_conversational_replies_downvote_enabled`), `postctapostctafetchenabled` (`post_ctas_fetch_enabled`), `supplementaryframeenabled` (`responsive_web_jetfuel_supplementary_frame_enabled`), `newboostanalytics` (`responsive_web_qp_new_boost_analytics_enabled`).
- **Root-cause fix (29/29, zero hardcoded tables):** Resolve `providedVariables: { __relay_internal__pv__X: ident }` across ES module exports directly to `ps(flag, default, transform)` AST bindings during `discoverCatalog()`, and persist them inside `x-apis.json`.

---

## 5. P0 Bugs, Streaming Boundary & Unused `@drktgh/virtual` Capabilities

### 5.1 P0 Code-Level Bugs in `@drktgh/twitter`
1. **`proxyUrl` silently ignored (`runtime/session.ts:82`):** Passes `networkInterface` instead of **`network`** to `createVirtual()`. Also `catalog.ts` fetches bundle chunks via bare `fetch()`, bypassing proxy/cache/TLS.
2. **Feature flags never populated on boot:** `extractFeatureSwitchDefaults` is dead code and `refreshFeatureFlags()` is never called during `login()` or `ensureCatalog()`.
3. **Relay snake_case URT & notification parsers (`models/parsers.ts`):** Misses `entry_id`, `cursor_type`, `module_items`, `content.content`, `rich_message.text`, `from_users`, `target_objects`; `findInstructions` uses a hardcoded 22-key allowlist instead of cycle-safe DFS; `parseTrends` runs `Number("12.5K posts")` → `NaN`/`null`; `parseTimeline` doesn't filter promoted ads or keep `TweetTombstone`/`card`/`birdwatch_pivot`/`edit_control`/`TweetPreviewDisplay`.
4. **`resolveBridgeBinary` fails under Bun `file:` installs:** Copies `node_modules/@drktgh/virtual`, breaking `resolve(import.meta.dir, "../../..")`.
5. **Binary `Uint8Array` request body corruption (`runtime/transport.ts:107`):** Uses `new TextDecoder().decode(req.body)` instead of base64 marshaling.
6. **Aggressive HTTP `400` recrawl (`errors.ts:56`):** `status === 400` unconditionally triggers full `refreshCatalog({ force: true })` and retry.
7. **Transport overhead & casing:** Calls `syncCookies()` twice per request; case-sensitive header merge allows duplicate `Authorization`/`authorization`; `media.ts` lacks `upload2.json`, `amplify_video` 5 MiB default, retries, and `AbortSignal`.

### 5.2 Streaming & WebSocket Boundary
`@drktgh/virtual`'s Rust HTTP passthrough (`env/network/http.rs`) buffers full bodies via `resp.bytes().await`, and `VirtualWebSocket` blocks WebSockets. Supporting Grok NDJSON streaming, LivePipeline SSE, XChat WebSockets, WebPush Autopush, and XCalls requires either:
- **Preferred long-term:** Streaming HTTP/WS RPCs inside `virtual_bridge` (keeps browser TLS/H2 identity), or
- **Fast unblock:** Hybrid transport (`@drktgh/virtual` mints cookies, Bearer, Castle, and `x-client-transaction-id`; native Bun `fetch` stream / `WebSocket` opens the connection with those headers + proxy).

### 5.3 Unused `@drktgh/virtual` Capabilities to Leverage
- **`snapshot()` / `fork()`:** Boot `x.com` + prime `tx-id` once, snapshot, and fork isolated worker/account sessions instantaneously.
- **`replayHar` / `network.importHar()` / `network.exportHar()`:** Redacted offline fixture testing in CI.
- **`network.addRule()`:** Block heavy media/analytics URLs (`analytics.x.com`, Sentry, `t.co`) during boot.
- **`hooks.fetch` / `onMissingProp` & `diagnose()`:** First-class telemetry, rate-limit capture, and early detection of new Castle/tx-id probes.
- **`input.*` (organic mouse/keyboard):** Behavioral telemetry before `createRequestToken()`.
- **Native V8 `WebAssembly`:** Run XChat's `juicebox-sdk_bg.wasm` directly inside `@drktgh/virtual`.
