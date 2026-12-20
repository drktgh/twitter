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
- **Native V8 `WebAssembly`:** Run XChat's `juicebox-sdk_bg.wasm` directly inside `@drktgh/virtual`. *(Updated by Section 8: Juicebox WASM is not inside `x-web`; it lives in the federated `chat.x.com` remote bundle.)*

---

## 6. Account Authority, Viewer Claims, Standing & Per-Object Gates

> Deep audit of live cached `x-web` bundles (`1,363` chunks, `build: 7351963b9c12e8f4c0c2a4d0772cd5b14af2e72b`). Zero reliance on `emusks`; zero cookies, tokens, or session contents read.

### 6.1 Viewer Claims & Entitlement Hydration (`startup-cf99aa928033f.js`, `d6b927cf6-c5af549af25d9.js`)

- **Queries:** `viewerQuery` (`id: "sUuqkmiut_Gy0VhiipdyZw"`) and `ViewerClaimsQuery` (`id: "18VM_ncdme7og0LuAoxrhQ"`) query `viewer_v2(safety_level: "UserSelfViewOnly") -> claims { rest_id, origin, resources { rest_id } }`.
- **Parser `yf(claims)` -> `new _f(config, { holdsUnifiedPlan })`:**
  1. **Subscription matching:** strips any namespace prefix from `claim.rest_id` (`rest_id.includes(":") ? rest_id.split(":")[1] ?? rest_id : rest_id`), matches against map `df`, sets `config.subscriptions[bucket] = { value: "true" }`, and sets `holdsUnifiedPlan ||= (claim.origin === "Commerce")`.
  2. **Resource -> feature switch hydration:** splits each `resource.rest_id` by `/`; when `ns === "client_feature_switch" && key != null`, writes `config.features[key] = { value: val ?? "" }`.
- **Claims helper `_f`:** `getValue()`, `isTrue()`, `hasSubscription()`, `holdsUnifiedPlan()`, `isAnyPremiumSubscriber()`, `isPaidVerifiedOrg()`, `isFreeVerifiedOrg()`, `isVerifiedOrg()`, `isGovVerifiedOrg()`, `isNonGovPaidVerifiedOrg()`, `isLegacyVerifiedOrg()`, `isVerifiedOrgAffiliate()`, `isAnyVerifiedOrgOrAffiliate()`.

#### Subscription Product IDs Map `df` (13 Buckets)

| Bucket | Group | Literal Product / Claim `rest_id` Values |
|---|---|---|
| `one_dollar` | — | `one-dollar-1`, `one-dollar-1-sandbox`, `one-dollar-subscription` |
| `premium_basic` | `ff` | `premium-basic`, `premium-basic-test`, `premium-basic-sandbox`, `premium-basic-gift-test` |
| `premium_standard` | `ff` | `rogue-one-prod-2`, `rogue-one-test-2-1`, `rogue-one-sandbox-2` |
| `premium_plus` | `ff` | `premium-plus`, `premium-plus-test`, `premium-plus-sandbox`, `rogue-one-beta-2` |
| `twitter_blue_legacy` | — | `rogue-one-test-1`, `rogue-one-prod-1` |
| `verified_org_basic` | `pf` | `verified-organizations-prod-1-3`, `verified-organizations-test-1-3` |
| `verified_org_full_access` | `pf` | `verified-organizations-prod-1`, `verified-organizations-test-1`, `verified-organizations-beta-1` |
| `verified_org_free` | `pf` | `verified-organizations-prod-1-2` |
| `verified_org_gov_paid` | `pf` | `verified-organizations-gov-prod-1`, `verified-organizations-gov-test-1` |
| `verified_org_gov_free` | `pf` | `verified-organizations-gov-prod-1-2` |
| `verified_org_legacy` | `pf` | `verified-organizations-prod-1-1` |
| `verified_org_affiliate` | `mf` | `verified-organizations-affiliate-prod-1`, `verified-organizations-affiliate-prod-1-1` |
| `verified_org_gov_affiliate` | `mf` | `verified-organizations-gov-affiliate-prod-1` |

#### Claim-Gated `client_feature_switch` & `subscriptions_feature_*` Keys

Many capabilities dual-gate on `claims.isTrue(k) && featureSwitches.isTrue(k)`:

| Resource / Feature Key | Capability Gated |
|---|---|
| `subscriptions_feature_labs_1004` | **Edit Tweet** (1-hour window; dual-gated with feature switch) |
| `subscriptions_feature_1014` | **Long Tweets / Note Tweets** (expanded composer char limit) |
| `subscriptions_feature_1002` | **Bookmark Folders** (preload, folder picker, `createFolder`) |
| `subscriptions_feature_article_composer` | **Articles Composer** (dual-gated, or `responsive_web_twitter_article_free_creation_enabled`) |
| `subscriptions_feature_account_analytics` | **Account Analytics** (`/i/account_analytics`, or `isAnyPremiumSubscriber()` / `isVerifiedOrg()`) |
| `subscriptions_feature_premium_insights` | **Radar / Premium Insights** (`/i/radar`) |
| `subscriptions_feature_highlights` | **Highlights** (add/remove Highlights menu action) |
| `subscriptions_feature_organization_affiliates` | **Verified Org Affiliates** (`/i/verified/affiliates`, requires `isVerifiedOrg()`) |
| `subscriptions_feature_create_premium_content` | **Subscriber / Exclusive Content** (dual-gated, or `viewer.isActiveCreator === true`) |
| `subscriptions_feature_hide_subscriptions` | **Profile Customization / Hide Subscriptions** |
| `subscriptions_features_syscache_read`, `subscriptions_features_syscache_write`, `subscriptions_features_premium_syscache_write`, `subscriptions_features_premium_real_syscache_write` | **Handle Marketplace / Syscache** (paired with `syscache_xweb_marketplace_enabled`) |
| `subscriptions_long_video_upload` | **Longer Video Uploads** (dual-gated, or `blue_longer_video_enabled`) |
| `subscriptions_inapp_grok` | **In-App Grok** (or `premium_*` / `isPaidVerifiedOrg` / `isVerifiedOrgAffiliate` / `isLegacyVerifiedOrg`) |
| `xchat_grok_bots` | **XChat Grok Bots** (when `xchat_grok_bots_claim_gating_enabled`) |

*Note:* Undo Tweet has no active `subscriptions_feature_*` claim gate in `x-web` (only `undo_tweet_demo_*` icon assets remain). Creator Studio gates on `creator_studio_nav_enabled && !isDelegate`.

### 6.2 Account Standing, Restrictions & Delegation

- **Viewer standing fields (`viewerQuery` -> `ep(e, t)`):**
  - `viewer_v2.is_tfe_restricted_session` -> `viewer.isRestrictedSession` (restricts right sidebar, forces anonymous Spaces listener).
  - `viewer_v2.is_active_creator` -> `viewer.isActiveCreator` (gates `/$username/subscribers`, subscriber counts, exclusive content composer).
  - `user.has_graduated_access` -> `viewer.hasGraduatedAccess` (`false` triggers graduated-access prompt when `graduated_access_*` flags are enabled).
  - `user.privacy.suspended` -> `viewer.isSuspended` (write enforcement via codes `64`, `141`, `159`).
  - `user.privacy.protected` -> `viewer.isProtected` (blocks quoting protected tweets, community posting `450`, bookmarking `406`).
  - `user.verification.is_blue_verified` & `user.verification.verified_type` (`Business` / `Government`).
  - `canAccessPayments === true && accountContext?.delegation == null` gates X Money.
- **Delegation (`accountContext.delegation`):**
  - Active delegation injects `x-act-as-user-id: delegation.accountId` and `x-contributor-version: "1"` unless `asLoggedInAccount === true`, `x-web-auth-multi-user-id` is set, host is `jf.x.com`, or path matches `/^\/(?:i\/jfapi\/)?onboarding(?:\/|$)/`.
  - Roles: `Owner | Admin | Contributor | PendingInvite`.
  - **Admin-only route gate (`ActAsAdminGate`):** preloads `actAsAdminGateQuery` (`id: "SbQADgffhIlB4FR2dpDe0g"`, `metadata: { asLoggedInAccount: true }`), checking `list_delegation_groups(roles: ["Admin"], status: "Accepted")` for 5 routes: `/settings/security_and_account_access`, `/settings/delegate`, `/settings/delegate/members`, `/settings/delegate/groups`, `/settings/delegate/group/$groupId`.
  - **Allowed for all delegates:** `/settings/explore`, `/settings/explore/location`, `/settings/trends`, `/settings/trends/location`.
  - **Blocked for all delegates:** Ads (`ads.x.com`), Creator Studio (`studio.*`), Analytics, Community Notes, XChat (`/i/chat`), X Money (`canAccessPayments`), `/i/flow/*`, and all other `/settings/*` routes. Disallowed API mutations return error code `90` (`ContributionNotPermitted`).

### 6.3 Per-Object Authority Gates

- **Unified `limited_actions` engine (`cbb0064abdc72.js`, `df2d7bdf4-c21d54414f288.js`):**
  - Server-returned `TweetWithVisibilityResults.limited_action_results.limited_actions[]` contains `{ limited_action_type, prompt }` (`BasicLimitedActionPrompt` or `CtaLimitedActionPrompt`).
  - Exact 18-item `limited_action_type` set: `AddToBookmarks`, `AddToMoment`, `ConversationControls`, `Delete`, `EditTweet`, `Embed`, `HideCommunityTweet`, `Highlight`, `Like`, `ListsAddRemove`, `PinToProfile`, `QuoteTweet`, `Reply`, `ReplyDownVote`, `Retweet`, `SendViaDm`, `ShareTweetVia`, `VoteOnPoll` (client helper also queries `Follow`, `MuteConversation`, and `ViewTweetActivity`).
- **Edit Tweet (9 exact client-side conditions):**
  1. `!limited(id, "EditTweet", is_stale_edit)`
  2. `edit_control.is_edit_eligible === true`
  3. `edit_control.edits_remaining !== "0"`
  4. `Number.isFinite(Number(editable_until_msecs)) && Date.now() <= editableUntil`
  5. `edit_control.edit_tweet_ids.at(-1) === rest_id`
  6. `author.rest_id === viewerId`
  7. `!author.pinned_items?.tweet_ids_str?.includes(rest_id)`
  8. `article?.article_results?.result == null`
  9. `claims.isTrue("subscriptions_feature_labs_1004") && featureSwitches.isTrue("subscriptions_feature_labs_1004")`
- **Other per-object checks:**
  - **Reply / Conversation Control:** uses `conversation_control.policy` (`Subscribers`, `ByInvitation`, `Community`, `Verified`, `Followers`) + `limited_actions("Reply")` — not legacy REST `reply_settings`.
  - **Quote Tweet:** `!limited("QuoteTweet", is_stale_edit) && author.privacy?.protected !== true`.
  - **Content Disclosures:** own author only; checks `content_disclosure.ai_generated_disclosure.can_edit`, `ai_generated_detection_source` (`AgentApplied | C2paClient | GrokSignature | UserDeclared`), and `content_disclosure.advertising_disclosure.brand_partner.status`.
  - **Communities:** `community.viewer_relationship?.role` (`Admin | Moderator | Member | NonMember`); moderation requires `Admin` or `Moderator`.
  - **Lists:** `list_by_rest_id_v2.owner_results?.result?.rest_id === viewerId` gates editing.
  - **Delete / Pin / Highlight / Hide Reply:** own-author checks (except hide reply) combined with `limited_actions` (`Delete`, `PinToProfile`, `Highlight`) and `claims.isTrue("subscriptions_feature_highlights")`.

---

## 7. Canonical 498-Code X Error, Bounce & Password Re-Auth Taxonomy

- **`nr` enum (`startup-cf99aa928033f.js`):** defines **498** numeric X API error codes (`0`–`506`), with **84** actively referenced in client UI logic.
- **Routing rule:** `x-web` routes authorization, permission, rate-limit, password-reverify, and bounce handling **strictly by numeric code** (`err.code ?? err.extensions?.code ?? httpStatusFallback`). The only `extensions.{kind, name, source}` string check in the entire app is `source === "Client" && (kind === "Validation" || name === "BadRequestError")`.
- **Classification sets:** `Id = {89, 220}` (force `/logout`); `Ld = {89, 220, 32, 215}` (fatal session / login redirect); `Rd = {89, 220, 32, 215, 64, 37, 200, 141, 88}` (expected non-bug errors); `Qte = {326, 445}` (bouncer redirect pipeline).

| Code(s) | Exact `nr` Symbol(s) | Live `x-web` Handling |
|---|---|---|
| `27` | `AccountLocked` | Defined in `nr` |
| `32`, `215` | `InvalidCredentials`, `BadAuthenticationData` | Fatal session (`Ld`); redirects to `/i/jf/onboarding/web?mode=login` |
| `34`, `37`, `200`, `88` | `GenericNotFound`, `GenericAccessDenied`, `GenericForbidden`, `RateLimitExceeded` | HTTP `404`/`401`/`403`/`429` fallbacks |
| `63`, `64`, `141`, `159`, `242` | `OtherUserSuspended`, `CurrentUserSuspended`, `InactiveUser`, `GenericSuspended`, `DeactivatedUser` | Suspension/deactivation handling (`63` suppressed from toast) |
| `89`, `220` | `BadOauthToken`, `RestrictedAuthToken` | Fatal auth (`Id`); forces `/logout` |
| `90` | `ContributionNotPermitted` | Delegate mutation rejected (`"You can't do this while acting as another account."`) |
| `136`, `496`, `499` | `BlockedUserError`, `BlockedUserQuoteTweetNotAllowed`, `RootAuthorBlockedUserReplyNotAllowed` | Block / reply / quote restrictions |
| `144`, `179`, `385` | `StatusNotFound`, `StatusViewForbidden`, `InReplyToTweetNotFound` | Deleted or inaccessible post |
| `185`, `186`, `187` | `OverStatusUpdateLimit`, `StatusTooLongError`, `DuplicateStatusError` | Composer daily/length/duplicate limits |
| `225–228`, `263`, `283`, `292`, `429` | `TieredAction{Follow,Tweet}{Spammer,Creeper}`, `ChallengeCaptcha`, `FavoriteSpammer`, `ConversationSpammer`, `TweetUrlSpam` | Anti-spam / temporary action blocks & harmful-link warning |
| `239`, `353` | `BadGuestToken`, `DeniedByApiCsrfProtection` | Guest token / CSRF rejection |
| `261` | `AppInReadOnlyMode` | Read-only mode |
| `262`, `344` | `CurrentUserNeedsPhoneVerification`, `UserActionRateLimitExceeded` | Action limit prompt -> `/settings/phone` |
| `275`, `461`, `462`, `464`, `465`, `466` | `TooLateToEdit`, `StaleTweet*`, `FieldEditNotAllowed`, `NotEligibleForEdit` | Tweet edit eligibility / window expiry |
| `326`, `445` | `AccessDeniedByBouncer`, `ReadOnlyTokenAuthenticationNotAllowed` | Bounce pipeline (`Qte`): reads `bounce_location` / `extensions.bounce.bounce_location` & `bounce_not_suppressible`; honors `deferBounceCheck: true`; rewrites `/i/bouncer/static?view=teams_contributee_bounced` -> `/i/delegate/not-supported?reason=locked`; suppressed on `/i/money` unless `bounce_not_suppressible === true` |
| `388` | `FeatureAccessLimited` | Feature entitlement gate |
| `406` | `ProtectedTweetBookmarkError` | Bookmarking protected tweet denied |
| `410` | `PasswordVerificationRequired` | Caught across 13 settings/data flows -> modal submitting `POST /1.1/account/verify_password.json` |
| `421`, `422`, `425` | `TweetIsBounced`, `TweetIsBounceDeleted`, `TweetEngagementsLimited` | Moderation bounce / disabled actions |
| `430–433`, `435` | `ConversationControl*` (`433` `ConversationControlReplyRestricted`) | Reply/conversation control enforcement |
| `440–444`, `450` | `Community*` (`450` `CommunityProtectedUserCannotTweet`) | Community auth / protected-account posting |
| `481–491` | AV call errors & `485` `ConversationHasBeenUpgradedToXchat` | Legacy Secret DM -> XChat migration & AV call permissions |
| `493–495` | `PremiumContent{InvalidParams,CreateNotAuthorized,EngagementNotAllowed}` | Exclusive/subscriber content gates |
| `501` | `DailyPostLimitExceeded` | Triggers Premium upsell if `!isAnyPremiumSubscriber()` |
| `506` | `FollowRequestGuardianApprovalRequired` | Guardian approval required |

---

## 8. XChat & XCalls Module Federation Remotes, gRPC-Web Protobufs & Native WebRTC

### 8.1 Architectural Finding: XChat & XCalls Are Federated Remote Apps (Not Inside `x-web`)

- **XChat Remote:** manifest `https://chat.x.com/embed-v1.json` (staging: `chat-staging.x.com/embed-v1.json`) -> `https://abs.twimg.com/x-web/xchat/embed/<40-hex-sha>/mf-manifest.json` -> `<40-hex-sha>/remoteEntry.js` (`contractVersion: 1`, remote `xchat`, surfaces: `route`, `settings`, `overlays`, `share`, `drawer`).
- **XCalls Remote:** manifest `https://call.x.com/embed-v1.json` -> `https://abs.twimg.com/x-web/xcalls/embed/(<40-hex-sha>/)?` (`contractVersion: 1`, remote `xcalls`, exposed module `mount`; `/i/call/$id` redirects to `https://call.x.com/<id>`).
- **Negative confirmation (1,363 `x-web` chunks audited):** **zero** XChat E2EE crypto (X25519/Ed25519/HKDF/AES-GCM/ChaCha20/Double Ratchet/MLS), **zero** Juicebox WASM PIN recovery, **zero** XChat protobuf schemas, and **zero** XCalls WebRTC signaling exist inside `x-web`. Those live inside the remote bundles served from `chat.x.com` / `call.x.com`.
- **Host bridge & key registry endpoints present in `x-web`:**
  - Host passes `signRequest(host, path, method)` to mint `x-client-transaction-id` for `(jf|grok|api|mobile).(twitter|x).com` and `caps.(twitter|x).com`.
  - Key registry REST (device metadata only; Valibot strips raw key material):
    - `GET https://api.x.com/1.1/keyregistry/extract_public_keys/{userId}` -> `{ public_keys: [{ device_type, is_current_device, registration_token, registration_ts }] }`
    - `DELETE https://api.x.com/1.1/keyregistry/delete/{registrationToken}`
  - Host GraphQL/REST: `chatInviteHandoffQuery`, `xchatUnreadCountShowAllGrokBotsQuery`, `DmMutedTimeline`, `GET /2/badge_count/badge_count.json?supports_ntab_urt=1&include_xchat_count=1`, `POST /1.1/dm/user/update_relationship_state.json`.
  - Note: `@drktgh/twitter`'s current `wss://api.x.com/2/xchat/ws` default and 4-field envelope in `src/namespaces/xchat.ts` are placeholders pending ingestion of the federated remote bundles.

### 8.1.1 Live Federated Remote Audit (`chat.x.com/embed-v1.json` & `call.x.com/embed-v1.json`)

> Audited live on **2026-12-20** against `https://chat.x.com/embed-v1.json` (`231` assets, `184` non-locale, `remoteEntry`: `d22d4fd9f16bb0fbfaefef9c4a375443dedcb298/remoteEntry.js`) and `https://call.x.com/embed-v1.json` (`70` assets, `26` non-locale, `publicPath`: `.../dbe88b93e2f9a789c3834b5edbe2d23463f011e2/`). Note: exposed JS asset paths resolve directly against `metaData.publicPath` (NOT the `remoteEntry` hash subdirectory).

- **Real XChat WebSocket:** `wss://chat-ws.x.com/ws?token=<token>` (minted via `GenerateXChatTokenMutation`).
- **Real Juicebox PIN Recovery:** `juicebox-sdk-Ra1ujYy4.js` + `juicebox-sdk_bg-BPr87NJR.wasm` inside `dm-core-21EdjnAV.js`, with pinned realms `https://realm-a.x.com/`, `https://realm-b.x.com/`, and `https://d1muhwhmpsz4u8.cloudfront.net/`.
- **Real XChat Media:** `https://upload.x.com/1.1/media/upload.json` and `https://ton.x.com/i/ton/data/xchat_media/`.
- **Real XChat & XCalls Operations:**
  - **48** Relay GraphQL ops across the federated chunks (including 16 `xCalls*` ops: `xCallsStartCall`, `xCallsJoinCall`, `xCallsLeaveCall`, `xCallsGetCallPreJoinData`, `xCallsGenerateAuthToken`, `xCallsRequestToken`, `xCallsInviteToCall`, `xCallsModerateCall`, `xCallsSendCallEvent`, `xCallsRecoverMedia`, `xCallsRequestJoinCall`, `xCallsStartTranscript`, `xCallsStopTranscript`, `xCallsGetCallTranscribing`, `xCallsGetGuestJoinBlocked`, `xCallsUnlockXNumber`; plus `xChatDmSettingsQuery`, `xChatUpdateDmSettingsMutation`, `xChatInvitePreviewQuery`, `xChatInviteUserMutation`, `xChatRedeemInviteLinkMutation`, `xMoneySessionConfigQuery`, `xMoneySessionCreateMutation`, `grokBot*`, `bookingPage*`).
  - **106** Kotlin/JS Apollo `operationId()`/`operationName()` ops in `dm-core-21EdjnAV.js` (e.g., `GenerateXChatTokenMutation`, `GetInitialXChatPageQuery`, `GetInboxPageRequestQuery`, `GetConversationPageQuery`, `GetMessageEventsPageQuery`, `SendMessageCreateMutation`, `DeleteMessageMutation`, `GetPublicKeysQuery`, `AddXChatPublicKeyMutation`, `DeleteXChatPublicKeyMutation`, `AddEncryptedConversationKeysMutation`, `GetConversationRecoveryDataQuery`, `UpdateXChatUserRealmStateMutation`, `XChatInitiatePasscodeRetrievalMutation`, `ResetPasscodeMutation`, `CreateGroupConversationMutation`, `AddGroupMembersMutation`, `RemoveFromGroupMutation`, `InitializeXChatMediaUploadMutation`, `FinalizeXChatMediaUploadMutation`).
- **Real XCalls Batch/ConnectRPC Surface:** `POST https://x.com/xcalls/batch` (`accept: application/x-ndjson, application/json`, `text/event-stream` fallback) & service `/xai.xchat_calling.v1.XChatCallingService`, returning media grants `{ gw_url, ice_urls, ice_username, ice_credential, room_id, stream_jwt, stream_name }`.
- **Additional Grok WebSockets Discovered in XChat Remote:** `wss://grok.com/ws/bot/`, `wss://grok.com/ws/v1/stt?sample_rate=16000&encoding=pcm&interim_results=true&model=grok-stt-2-fast&vad_threshold=0.4`, and `wss://grok.com/ws/app_chat/stream_audio`.

### 8.2 Real gRPC-Web Stack & All 26 Embedded `FileDescriptorProto`s

`x-web` bundles `@bufbuild/protobuf` v2 + `@connectrpc/connect-web` (`application/grpc-web+proto`, `application/grpc-web+json`, headers `X-Grpc-Web`, `X-User-Agent`, `Grpc-Timeout`, `Grpc-Status`, `Grpc-Status-Details-Bin`). Decoding every base64 `FileDescriptorProto` finds **0 XChat/DM protos** and **26** real `.proto` descriptors across 4 domains:

1. **Grok AI Chat (`package chat`, xAI Grok — not XChat):**
   - `prod/grok/gix-grpc/proto/chat_types.proto` (**309** messages: `ChatMessage`, `AgentThinkingTrace`, `ChatAttachment`, etc.)
   - `prod/grok/gix-grpc/proto/tool_usage.proto` (**58** messages: `ToolUsageCard`, `WebSearchTool`, `XSearchTool`, etc.)
   - `prod/grok/gix-grpc/proto/shop_types.proto` (**15** messages), `prod/grok/gix-grpc/proto/config_override.proto` (**10** messages)
2. **Grok Billing:** `prod/grok/backend/proto/grok_build_billing.proto` (`grok_api_v2.GrokBuildBilling`), `prod/charger-proto/proto/types.proto`
3. **Commerce & Subscriptions:**
   - `commerce.billing.v1.AcquisitionService` (`acquisition_service.proto`, **27** RPCs)
   - `commerce.prepurchase.v1.PrePurchaseService` (`prepurchase_service.proto`, **18** RPCs)
   - `commerce.subscription.v1.EntitlementService` (`GetEntitlements`) & `SubscriptionService` (**6** RPCs)
   - Supporting protos: `common`, `charge_schedule`, `sku`, `cart`, `promo_grant`, `benefit`, `pricing`, `sku_pricing`, `subscription`
4. **Auth & Well-Known:** `prod_auth.proto`, `auth_mgmt.proto` (`auth_mgmt.AuthManagement`), `google/protobuf/{timestamp,any,empty,struct}.proto`, `google/rpc/status.proto`

### 8.3 Native WebRTC Bundled in `x-web`: Periscope / Proxsee / GuestService / Janus

The only `RTCPeerConnection` stack in `x-web` serves AudioSpaces and exposes generic P2P/AV signaling:

1. **Proxsee Auth & TURN (`https://proxsee.pscp.tv`):**
   - Headers: `X-Attempt: 1`, `X-Idempotence: <monotonic ms>`, `X-Periscope-User-Agent: Twitter/m5`.
   - Flow: GraphQL `proxseeSpacesLoginQuery` (`iNDCuvN2zM4LksdD3jnl6g`) -> `POST /api/v2/loginTwitterToken` (`vendor_id: "m5-proxsee-login-a2011357b73e"`) -> `POST /api/v2/turnServers` (or `/api/v2/twitter/turnServers`) & `POST /api/v2/authorizeToken` (`{ service: "guest" }`).
   - Telemetry: `POST /api/v2/{webrtcBroadcastMeta, webrtcBroadcastPeriodicMeta, webrtcPlaybackMeta, webrtcPlaybackPeriodicMeta}`.
2. **GuestService (`https://guest.pscp.tv/api/v1/*`, `authorization: <guest token>`):**
   - P2P & signaling: `p2p/broadcast/{create,join,publish,leave,status}`, `signaling/{send,receive}`.
   - AudioSpaces: `audiospace/{join,stream/negotiate,stream/publish,stream/end,stream/eject,call/status}`, `audiospace/request/{submit,cancel,approve,reject}`, speaker/hand/camera & admin actions.
3. **Janus VideoRoom HTTP + Long-Poll (`webrtc_gw_url`, `Authorization: <janus_jwt>`):**
   - `POST <janusUrl>` (`create`) -> `POST <janusUrl>/<sessionId>` (`attach`, `janus.plugin.videoroom`, dual `publisher` + `subscriber` handles) -> `GET <janusUrl>/<sessionId>?maxev=1` (32s long-poll; 404 or Janus error `458`/`433` restarts session) -> `POST` messages (`create`, `join`, `configure` with SDP offer/restart, `subscribe`/`start` with SDP answer, `trickle`, `leave`, `detach`, `destroy`).

---

## 9. Live `x-web` Wire Drift, Call-Site Metadata & Uncovered Hosts/Protocols

### 9.1 Concrete Wire Bugs in `@drktgh/twitter` (Missing Required Non-Null `LocalArgument`s)

1. **`tweets.detail()` (`src/namespaces/tweets.ts`):** sends `restId` instead of `focalTweetId` and omits `withRuxInjections` (plus `rankingMode`, `referrer`, `ruxContext`).
2. **`tweets.get()` (`src/namespaces/tweets.ts`):** omits required non-null boolean `withFocalTweet` on `TweetResultByRestId`.
3. **`tweets.create()` / `createNote()` (`src/namespaces/tweets.ts`):** omit `isEdit: false` on non-edit tweets.
4. **Catalog-wide gap:** **59** operations in `x-web` declare required non-null `Condition` boolean `LocalArgument`s (e.g., `withIdentity`, `sortByMostLiked`, `withCashtag`, `withUser`, `withPhotos`, `includesVideo`, `withLoggedInAccount`, `withCard`, `withChatPanel`, `withDock`, `withPage`, `includePeek`, `withImmersiveTweet`, `withMediaGridTweet`). Extracting `argumentDefinitions` from the Relay AST eliminates silent HTTP `422` `"must be defined"` errors across all 59 ops.

### 9.2 Query Params & Call-Site Metadata Reality

- **Zero `features` and zero `fieldToggles` params in modern `x-web` GraphQL:** `fieldToggles` has **0** matches across all 1,363 chunks. GET sends only `?variables=...`; POST sends only `{ queryId, variables }` (or `{ query, operationName, variables }`). Feature gating is **100% `__relay_internal__pv__*`** (29 provided variables).
- **Static `params.metadata` is always `{}`:** all 871 compiled ops carry empty `params.metadata`. Real transport metadata lives at **call sites** (`networkCacheConfig.metadata` / `cacheConfig.metadata`):
  - `forcePost: true` (verified org analytics, `BusinessHeaderCheckoutQuery`, `moneyCreatorHandoffQuery`).
  - `getSendVariables` (also forces POST on `HomeTimeline` / `HomeLatestTimelineQuery` first-page preload/refresh).
  - `keepalive: true` (`broadcastViewerSessionMutation` when `action === "Stop"`).
  - `asLoggedInAccount: true` (`actAsAdminGateQuery`, `delegateAccountsQuery`, `businessPortalNavQuery`, `/1.1/account/multi/{list,switch}.json`; also auto-skipped on `jf.x.com` & `/onboarding`).
  - Per-call headers: `x-twitter-polling: "true"` (14 chunks), `x-twitter-session-{tokenhash,signature,timestamp}` (`CreateWebSessionBind`), `x-xp-forwarded-with` / `x-xp-auth-token` (`paymentsSession{Create,Refresh}AuthTokenMutation`).

### 9.3 Real Hosts, Cookies & Protocols Corrections

- **Grok WebSocket:** live `x-web` connects to **`wss://grok.com`** (`d932a18e6-c21d2554203b6.js`, subprotocol `xai-x-user` or `grok.bearer`) and uses xAI commerce headers `x-xai-app`, `x-xai-commerce-surface`, `x-xai-commerce-x-user-id`, `x-xai-request-id`.
- **Web Session Binding (`CreateWebSessionBind`, `id: 0qFmnKTY3JwBZnqDdQrtHw`):** uses WebCrypto `ECDSA` (`P-256`, `SHA-256`, DER-encoded signature, `spki` export) to sign `x-twitter-session-{tokenhash,signature,timestamp}` headers.
- **No LivePipeline `EventSource` SSE in modern `x-web`:** modern `x-web` uses WebSockets (`wss://grok.com`, `jf.x.com`) and HTTP polling (`x-twitter-polling: true`).
- **X Money real hosts:** `money.x.com` and `payments-prod.x.com` (not `pay.x.com`), plus Stripe.
- **Cookies actually used by `x-web`:** `auth_token`, `ct0`, `gt`, `twid`, `guest_id`, `guest_id_ads`, `guest_id_marketing`, `personalization_id`, `d_prefs`, `night_mode`, `ab_decider`, `external_referer` (`att` / `kdt` are not read/written by client JS; `lang` comes from `<html lang>` / `accept-language`).
- **Verification & anti-fraud surfaces:** Arkose (`iframe.arkoselabs.com`), WebAuthn/Passkeys, Bounce (`deferBounceCheck: true`), Au10tix ID/selfie/liveness verification, `@prelude.so/js-sdk` anti-fraud WASM (`core-worker-cf36fd0ac4f3f.js`), and Castle (18 chunks).
