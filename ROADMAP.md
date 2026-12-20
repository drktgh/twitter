# Roadmap — `@drktgh/twitter`

Tracking parity with full-featured reverse-engineered X clients (benchmarked against `emusks`) while keeping `@drktgh/twitter` **100% dynamic** via `@drktgh/virtual`: zero hardcoded query IDs, zero static bundle hashes, zero AGPL code, and strict TypeScript (`no any`, `no !`, `noUncheckedIndexedAccess`).

---

## Baseline (v0.1.0 — Shipped)

Already working and verified offline (`12/12` unit tests) + live (`X_LIVE_TEST=1`):

- Live `x-web` bundle crawler & `oxc-parser` catalog index (`src/discovery/catalog.ts`) — `874` GraphQL ops & `110` REST endpoints discovered dynamically with lazy `providedVariables` enrichment.
- Feature-switch default extractor & runtime merger (`src/discovery/feature-flags.ts`) + dynamic `__relay_internal__pv__*` resolver (`src/discovery/providers.ts`).
- Live `x-client-transaction-id` signer executed inside `@drktgh/virtual` (`src/runtime/tx-id.ts`).
- In-process Castle SDK (`createRequestToken`) + Jetfuel SDUI login (`src/runtime/castle.ts`) with no Chrome/CDP dependency.
- `TwitterClient` with 5 auth modes, generic `graphql()` / `rest()` escape hatches, stale `queryId` auto-refresh + retry, and 10 typed namespaces (`tweets`, `users`, `timelines`, `search`, `bookmarks`, `lists`, `notifications`, `account`, `media`, `trends`).
- Resilient URT/Relay parsers (`parseUser`, `parseTweet`, `parseTimeline`, `parseUserTimeline`, `parseList`, `parseNotifications`, `parseTrends`).

---

## Milestone 1 — Core Ergonomics, Auth & Session Polish

Highest-leverage improvements across every namespace:

- [ ] Auto-discover sibling `../virtual/target/release/virtual_bridge` in `VirtualRuntime` when `@drktgh/virtual` is linked via `file:` (no explicit `bridgeBinaryPath` needed).
- [ ] `userId <-> screenName` bidirectional lookup cache so `users.tweets()`, `followers()`, `following()`, etc. accept either ID or `@handle`.
- [ ] Async pagination helpers (`for await (const page of paginate(...))` and `collectPages()`) across timelines, search, lists, bookmarks, and notifications.
- [ ] Rate-limit metadata (`x-rate-limit-limit`, `x-rate-limit-remaining`, `x-rate-limit-reset`) exposed on responses/events with optional `429` backoff & retry policy.
- [ ] 2FA / MFA challenge callback hook (TOTP/SMS step) and Arkose/FunCaptcha hook during `login()`.
- [ ] Password re-auth / elevated cookie helper (`/1.1/account/verify_password.json`) for sensitive account actions.
- [ ] Delegate acting support (`x-act-as-user-id` header) and multi-account switching (`/1.1/account/multi/*`).

---

## Milestone 2 — Depth Inside Existing 10 Namespaces

Close feature gaps inside the namespaces that already exist:

- [ ] **`tweets`:** Text & image polls (`caps.x.com/v2/cards/create.json`), GIF attachment helper, content disclosure flags (`aiGenerated`, `paidPartnership`), pin/unpin tweet, hide/unhide reply, quotes list, edit history, Grok summary.
- [ ] **`users`:** Batch lookup (`UsersByRestIds` / multi-screenName), profile avatar & banner upload (`update_profile_image.json`, `update_profile_banner.json`), verified & mutual followers, muted keywords CRUD, pending follow requests.
- [ ] **`lists`:** `addMember()`, `tweets()` (`ListLatestTweetsTimeline`), user's owned/followed lists, list banner upload, pinned lists.
- [ ] **`bookmarks`:** List folders, add/remove tweet in folder, rename folder, clear all bookmarks.
- [ ] **`timelines` & `search`:** `connect` timeline, `moderated` hidden replies, pinned timeline topics, saved/recent searches, search safety settings.
- [ ] **`media`:** `uploadFromUrl()` helper, video/GIF subtitles (`/1.1/media/subtitles/create.json`), media tags (`/1.1/media/media_tags/delete.json`).
- [ ] **`models/parsers`:** `parseCard` (polls, summary/link previews), tweet tombstones, visibility labels, edit controls, and Valibot/Relay-derived schema tests.

---

## Milestone 3 — High-Demand Extended Namespaces

Add clean typed wrappers over already-discoverable `x-web` operations:

- [ ] `dms` — classic v1.1/v2 Direct Messages (inbox, conversations, send, reactions, typing, media).
- [ ] `grok` — streaming SSE chat (`grok_add_response`), image generation, tweet analysis, conversation history.
- [ ] `communities` — discover, join/leave, tweets, members, moderation, tags.
- [ ] `drafts` — compose drafts & scheduled tweets.
- [ ] `articles` & `notes` (Community Notes).
- [ ] `translate` & `news`.
- [ ] `safety` & `report` (content reporting, safety preferences, advanced mute filters).
- [ ] `topics`, `spaces`, `broadcasts`, `sports`, `elections`, `immersive`.
- [ ] `syndication` — zero-auth public tweet/profile embeds.

---

## Milestone 4 — E2EE XChat, WebRTC XCalls & Specialized Surfaces

Larger standalone protocol work & niche API families:

- [ ] `xchat` — X's E2EE messaging stack (Juicebox WASM PIN/key recovery via `@drktgh/virtual`'s `wasmi` or native JS, ECDH/AES-GCM message crypto, protobuf wire codec).
- [ ] `xcalls` — WebRTC voice/video & group call signaling over XChat.
- [ ] `devices` & `webpush` — registered devices and Web Push subscription helpers.
- [ ] `delegates`, `jetfuel`, `premium`, `subscriptions`, `money`.
- [ ] `ads`, `analytics`, `insights`, `professional`.

---

## Milestone 5 — Multi-Client Identities, Transport Parity & Codegen

Long-term platform upgrades (coordinated with `@drktgh/virtual`):

- [ ] Optional alternate client identities (e.g. mobile/TweetDeck profiles) where dynamically discoverable, without hardcoding stale secrets where live discovery is viable.
- [ ] BoringSSL / GREASE / JA4 TLS+HTTP2 transport parity track in `@drktgh/virtual` (external-toolchain opt-in `--features network-wreq` when CMake + C++ are available).
- [ ] Optional TypeScript codegen from discovered `x-apis.json` Relay/Valibot response shapes so raw `client.graphql(opName)` calls gain inferred types automatically.
- [ ] Live contract test suite checking that core namespaces continue matching the latest live `x-web` bundle graph on every X deployment.
