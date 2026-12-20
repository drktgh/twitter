# Roadmap — `@drktgh/twitter`

Tracking correctness, live `x-web` parity, and extended surfaces (benchmarked against `emusks` and audited in [RESEARCH.md](RESEARCH.md)) while staying **100% dynamic** via `@drktgh/virtual`: zero hardcoded query IDs, zero static bundle hashes, zero AGPL code, and strict TypeScript (`no any`, `no !`, `noUncheckedIndexedAccess`).

---

## Baseline (v0.1.0 — Shipped)

- Live `x-web` bundle crawler & `oxc-parser` catalog index (`874` GraphQL ops, `110` REST endpoints, `1,503` fragments, `12` stored-op refs).
- Feature-switch extractor (`src/discovery/feature-flags.ts`) & structural `__relay_internal__pv__*` resolver (`src/discovery/providers.ts`).
- Live `x-client-transaction-id` signer executed inside `@drktgh/virtual` (`src/runtime/tx-id.ts`).
- In-process Castle SDK (`createRequestToken`) + Jetfuel SDUI login (`src/runtime/castle.ts`) with no Chrome dependency.
- `TwitterClient` with 5 auth modes, generic `graphql()` / `rest()`, stale `queryId` retry, 10 typed namespaces, 15 direct categorized examples, offline unit tests (`12/12`), and live verification (`X_LIVE_TEST=1`).

---

## Milestone 1 — P0 Correctness, Discovery Accuracy & Transport Hardening (`v0.2.0` Blocker)

Fix every verified bug and silent misbehavior uncovered in [RESEARCH.md](RESEARCH.md):

- [x] **Proxy & bridge resolution:** Fix `networkInterface` → `network` in `src/runtime/session.ts` (so `proxyUrl` actually applies); forward `timeoutMs`, `bindAddress`, `profileOverrides`, and `limits`; route `discoverCatalog` chunk fetches through the same proxy/runtime; auto-discover sibling `../virtual/target/{release,debug}/virtual_bridge` under Bun `file:` installs.
- [x] **AST-exact Relay providers (`29/29` accuracy):** Resolve `providedVariables` across ES exports directly to `ps(flag, default, transform)` bindings during `discoverCatalog()` and persist them in `x-apis.json` (eliminating all 15 heuristic misses and 6 wrong live values, and fixing window bleed in `extractOperationArgsFromSource`).
- [x] **Feature-flag parity (`432/432` defaults) & boot wiring:** Add `TemplateLiteral`, `CallExpression(.split)`, `BinaryExpression(+)`, `UnaryExpression(+)`, `NullLiteral`, and computed keys to `extractFeatureSwitchDefaults`; use AST longest dotted-key list; fix `loadFeatureFlagsFile()` (`parsed.bundle?.url`); auto-extract startup bundle defaults and call `refreshFeatureFlags()` during boot/login.
- [x] **Request metadata & GraphQL correctness:** Fix `asLoggedInAccount` semantics (suppress delegation headers, do NOT map to `requireAuth`); parse & merge call-site `metadata.headers` (`x-twitter-polling`, `x-twitter-session-*`, `x-xp-forwarded-with`), `forcePost`, `keepalive`, `getSendVariables`, `fieldToggles`, `timeoutMs` (`AbortSignal.timeout`), configurable GraphQL origin, and non-persisted `text` ops.
- [x] **Transport hardening:** Base64-marshal binary `Uint8Array` bodies (stop UTF-8 decoding); narrow `isLikelyStaleOperation` so generic HTTP `400` does not trigger full bundle recrawls; case-insensitive header merging; eliminate double `syncCookies()` IPC per request; normalize `x-twitter-client-language`; fix `users.getById` (replace `intentFollowUserByRestIdQuery` with `setupProfileFlowSlotViewerProfileQuery` / `UsersByRestIds`); fix `search.tweets({ product: "People" })` (return users).
- [x] **Media upload & resilience:** Add `upload2.json` support, default videos to `"amplify_video"` with 5 MiB chunks, retries/backoff on `408`/`429`/`5xx`, and `AbortSignal` polling cancellation.
- [x] **Rate limits & guest rotation:** Parse `x-rate-limit-{limit,remaining,reset}`, add `onResponse` hook + `TwitterRateLimitError` + optional `429` backoff, and auto-rotate expired guest tokens (`401`/`429`/codes `88`/`239`).
- [x] **Leverage `@drktgh/virtual` capabilities:** Expose `client.diagnose()`, warm `snapshot()` / `fork()` worker pools, `replayHar` / `exportHar()` offline fixtures, and default `network.addRule()` blocking for unneeded analytics/media during boot.

---

## Milestone 2 — Parser Parity, Content Disclosures (Paid Sponsorship / AI / Grok), Pagination & Auth

- [x] **Content Disclosures, Paid Sponsorship & AI / Grok Provenance:**
  - Models & parsers: `tweet.disclosure` (`isPaidPromotion`, `brandPartner.{status, allowBrandBoost, user}`, `isAiGenerated`, `aiDetectionSource: "UserDeclared" | "GrokSignature" | "C2paClient" | "AgentApplied"`, `canEditAiDisclosure`, `isMadeByGrok`, `grokPostIds`) + `media[].grokPostId`.
  - Posting & updates: `paidPartnership`, `aiGenerated`, `aiDetectionSource` on `tweets.create()` / `createNote()`; `tweets.updateDisclosure()` / `removeDisclosure()` (`contentDisclosureModal{Update,Remove}Mutation`); `tweets.approveBrandPartner()` / `approveBrandPartnerCreator()` / `denyBrandPartner()` (`brandPartnerReview*Mutation`).
- [x] **Resilient Relay URT & notification parsers:** General cycle-safe DFS `findInstructions`, full snake_case + camelCase URT entries/cursors/modules, fix `parseNotifications` for Relay (`rich_message`, `from_users`, `target_objects`, `timestamp_ms`), fix `parseTrends` count parsing (`"12.5K posts"`), filter promoted/ad tweets (`includeAds?: boolean`), preserve `TimelinePinEntry`, `ShowMore` cursors, `parseCard` (polls & unified cards), `TweetTombstone`, `TweetWithVisibilityResults`, `TweetPreviewDisplay`, Community Notes (`birdwatch_pivot`), `article`, `edit_control`, and `note_tweet.entity_set`.
- [x] **Ergonomics & pagination:** Bidirectional `userId <-> screenName` cache across `users.*`, async pagination iterators (`paginate()`, `collectPages()`), and HAR-recorded offline contract tests in `test/`.
- [x] **Robust auth & multi-account:** Structured Jetfuel binary message/form decoder + state-machine login loop with `onChallenge` callback (2FA/TOTP, email OTP, SMS, Arkose/FunCaptcha, passkey/WebAuthn), dynamic `x-jf-v` discovery (remove hardcoded `"JP-5"`), `account.elevate(password)` (`/1.1/account/verify_password.json`), delegate acting (`x-act-as-user-id`, `x-contributor-version`), and multi-account switcher (`x-web-auth-multi-user-id`, `/1.1/account/multi/*`).

---

## Milestone 3 — Depth Inside Existing 10 Namespaces

Close every remaining live `x-web` op inside the shipped namespaces:

- [x] **`tweets`:** Polls (`caps.x.com/v2/cards/create.json`), GIF picker/attachment, `pin`/`unpin` (`pinTweetMutation`), `highlight`/`undo`, `hideReply`/`unhideReply` + `hiddenRepliesModeratedTimelineQuery`, `editHistory` (`tweetEditHistoryQuery`), `updateConversationControl`, quotes via `SearchByRawQuery` (`quoted_tweet_id:<id>`), `leaveConversationMutation`, label appeals.
- [x] **`users`:** Batch `getByIds` (`UsersByRestIds`), `about` (`AboutAccountQuery`), `extendedProfile`, parody labels (`AccountParody*`), `articles` (`UserArticlesTweets`), `originals`, `reposts`, `live`, `superFollowTweets`, `verifiedFollowers`, `followersYouFollow`, follow requests (`accept`/`deny`/`cancel`/`removeFollower`), avatar & banner upload, muted keywords & advanced filters CRUD.
- [x] **`lists`:** `addMember` (`ListMemberAdd`), `tweets` (`ListTimeline`), `subscribers` (`listSubscribersQuery`), `owned`/`memberships`/`discover`/`search`, `pin`/`unpin`, banner upload/delete.
- [x] **`bookmarks`:** Full folder CRUD (`bookmarkFolderPagesQuery`, `bookmarkCollectionQuery`, `bookmarksAddToFolder{Put,Remove}Mutation`, `bookmarksFolderModalsEditMutation`) and `clearAll` (`historyClearMutation`).
- [x] **`timelines` & `search`:** `pinnedTimelines`, `immersiveTimeline`, `feedbackContextApplyMutation`, GraphQL `globalSearchTypeaheadQuery` (cashtags), `mentionTypeaheadQuery`, `hashtagTypeaheadQuery`, search safety (`strato` columns).
- [x] **`notifications` & `media`:** `notificationDetailQuery`, `tweetNotificationsQuery`, `/2/badge_count/badge_count.json`, notification settings, `uploadFromUrl()`, subtitles (`/1.1/media/subtitles/create.json`), media tag deletion.

---

## Milestone 4 — Streaming Transport & High-Demand Extended Namespaces

- [x] **Prerequisite — Streaming HTTP (NDJSON/SSE) & WebSocket support:** Add streaming RPCs to `virtual_bridge` (preferred for TLS/H2 parity) or a hybrid `@drktgh/virtual`-signed native Bun `fetch`/WS adapter.
- [x] **`grok` & AI (`19` ops + `/2/grok/*`):** Streaming chat (`add_response.json`), attachments (`x-xai-request-id`), translation, `grokAccountJwtQuery`, `GrokShare`, `AiTrendBy*`, settings & memory preferences.
- [x] **`dms` & `notifications.stream()`:** Classic v1.1/v2 DMs + `LivePipeline` SSE (`LivePipeline-Session`).
- [x] **`communities` (`86` ops):** Discover, join/leave, timelines, members, moderation log, rules, spam keywords, spotlights.
- [x] **`articles` (`15` ops) & `drafts` / scheduled (`13` ops):** Full Articles CMS CRUD and drafts/scheduled tweets queue.
- [x] **`notes` / Community Notes (`51` ops):** Note creation/rating/appeals, contributor profile, `MediaHistory*` provenance matching.
- [x] **`cashtags` / Finance (`21` ops):** Tickers, charts, smart tags, watchlists.
- [x] **`spaces` & broadcasts (`45` ops):** AudioSpaces, live broadcasts, chat send/moderation/reactions, clipping.
- [x] **Additional namespaces:** `safety`, `report`, `translate`, `topics`, `syndication`, `news`, `sports` (`122` ops), `elections` (`25` ops), `immersive`.

---

## Milestone 5 — E2EE XChat, WebRTC XCalls, X Money & Business Surfaces

- [x] **`xchat` & `xcalls`:** E2EE messaging using `@drktgh/virtual`'s native V8 `WebAssembly` for Juicebox WASM key recovery, `keyregistry` REST endpoints, ECDH/AES-GCM, protobuf codec, WebSocket events, and WebRTC voice/video signaling.
- [x] **`money` / X Payments (`25` ops):** Transfers, claim metadata, creator payouts (`x-xp-forwarded-with`, `x-xp-auth-token`).
- [x] **`handles` (Handle Marketplace, `10` ops):** Drops, search, bids, watchlists.
- [x] **`studio` / `analytics` (`29` ops) & `insights` (`15` ops):** Account/audience/post/video analytics (`amplify_revenue`), real-time metrics, business monitoring.
- [x] **`subscriptions` (`15` ops), `premium` / Verified Orgs (`56` ops), `ads` / Boost (`23` ops), `devices`, `webpush`, `delegates`, `professional`.**

---

## Milestone 6 — Multi-Client Identities, BoringSSL/JA4 Parity & Catalog Codegen

- [x] Expand catalog crawler to preserve multi-method REST `requests[]`, `upload.x.com`, `jf.x.com`, `/fleets/v1/*`, and Periscope/Spaces paths.
- [x] Optional alternate client identities (mobile/TweetDeck profiles) where dynamically discoverable.
- [x] BoringSSL / GREASE / JA4 TLS+HTTP2 transport parity track in `@drktgh/virtual` (`--features network-wreq` when CMake + C++ toolchain is available).
- [x] TypeScript response-shape codegen from `x-apis.json` Relay fragments & Valibot schemas, plus automated live contract tests on X deployments.

---

## Milestone 7 — Live `x-web` Ground-Truth Alignment, Account Authority & Federated Bundles (`v0.3.0`)

Address every gap, wire bug, and protocol correction verified directly against live cached `x-web` bundles in [RESEARCH.md](RESEARCH.md) Sections 6–9 (zero reliance on `emusks`):

- [x] **Account authority, entitlements & standing layer:**
  - Implement `ViewerClaimsQuery` / `viewerQuery` parser with all 13 subscription product buckets (`one_dollar`, `premium_{basic,standard,plus}`, `twitter_blue_legacy`, `verified_org_*`, `verified_org_*affiliate`), `holdsUnifiedPlan`, and `client_feature_switch/<flag>/<value>` claim hydration.
  - Expose viewer standing flags (`isRestrictedSession`, `isActiveCreator`, `hasGraduatedAccess`, `isSuspended`, `isProtected`, `isBlueVerified`, `verifiedType`, `canAccessPayments`).
  - Add `canEditTweet()` (9 exact `edit_control` + claim conditions) and `canPerform()` evaluating all 18 `limited_action_type` values, `conversation_control.policy`, `content_disclosure.ai_generated_disclosure.can_edit`, community `viewer_relationship.role`, and list `owner_results`.
  - Add delegation admin gate (`actAsAdminGateQuery`, `asLoggedInAccount: true`) and blocked-surface awareness for delegates.
- [x] **Canonical 498-code error, bounce & password re-auth engine:**
  - Extract/maintain the full `XErrorCode` enum from `startup-*.js` (`0`–`506`).
  - Add structured helpers on `TwitterApiError`: `isFatalAuth`, `isBounced`, `bounceLocation`, `bounceNotSuppressible`, `needsPasswordVerification`, `isDelegateNotPermitted`, `isEditIneligible`, `isDailyPostLimit`, `isSuspended`, `isRateLimited`.
  - Wire automatic `410` password-reverify (`onPasswordRequired` -> `/1.1/account/verify_password.json`) and `326`/`445` bouncer (`onBounce`) hooks with `deferBounceCheck` and `teams_contributee_bounced` handling.
- [x] **Live GraphQL wire fixes & AST required-argument / call-site metadata extraction:**
  - Fix `tweets.detail()` (`focalTweetId`, `withRuxInjections`, `rankingMode`, `referrer`, `ruxContext`), `tweets.get()` (`withFocalTweet`), and `tweets.create()`/`createNote()` (`isEdit: false`).
  - Extract all 59 required non-null `argumentDefinitions` booleans from Relay AST and enforce them in catalog codegen and runtime callers.
  - Extract call-site `networkCacheConfig.metadata` (`forcePost`, `getSendVariables`, `keepalive`, `asLoggedInAccount`, per-call `headers` like `x-twitter-polling`) since static `params.metadata` is always `{}`.
- [x] **Federated remote bundle crawler (`chat.x.com` & `call.x.com`):**
  - Extend bundle discovery to fetch `https://chat.x.com/embed-v1.json` and `https://call.x.com/embed-v1.json` (`mf-manifest.json`, `remoteEntry.js`, and remote chunks).
  - Replace placeholder XChat E2EE/Juicebox/protobuf (`wss://api.x.com/2/xchat/ws`, 4-field envelope) and XCalls WebRTC logic with the real remote wire protocols.
- [x] **Real `x-web` native protocols:**
  - Implement Periscope / Proxsee / GuestService / Janus Spaces & P2P WebRTC signaling (`proxseeSpacesLoginQuery`, `proxsee.pscp.tv/api/v2/*`, `guest.pscp.tv/api/v1/*`, Janus HTTP POST + 32s GET long-poll).
  - Add `wss://grok.com` WebSocket transport (`xai-x-user` / `grok.bearer`, `x-xai-*` commerce headers) and a gRPC-Web client for the 26 embedded `.proto` `FileDescriptorProto`s (Grok Chat, Grok Billing, Commerce/Subscriptions, Auth).
  - Implement `CreateWebSessionBind` (`ECDSA P-256 SHA-256` DER -> `x-twitter-session-{tokenhash,signature,timestamp}`).
  - Update X Money defaults to real `x-web` hosts (`money.x.com` / `payments-prod.x.com`) with `x-xp-forwarded-with` / `x-xp-auth-token` headers.
