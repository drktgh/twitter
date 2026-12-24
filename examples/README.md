# `@drktgh/twitter` Examples

15 focused examples organized by purpose/category. Every script imports and uses `createTwitterClient(...)` directly with zero wrapper helpers.

Placeholders like `tigerman` / `ilovetigers` / `a1b2c3d4...` are used as defaults so every example reads naturally. Override them with environment variables (`X_AUTH_TOKEN`, `X_CT0`, `X_SESSION_PATH`, `X_USERNAME`, `X_PASSWORD`, `X_EMAIL`, `X_CACHE_DIR`, `X_IMAGE_PATH`, `X_TWEET_ID`, `X_TARGET_USER`) to run against a real account.

## Categories

### `auth/` — Authentication & Session Modes

| Script                                                                   | Demonstrates                                                                     |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| [`auth/cookie-login.ts`](auth/cookie-login.ts)                           | `authToken` + `ct0` login, `users.viewer()`, and `saveSession()`                 |
| [`auth/castle-credentials-login.ts`](auth/castle-credentials-login.ts)   | Dynamic Castle SDK + Jetfuel SDUI credentials login (`tigerman` / `ilovetigers`) |
| [`auth/guest-and-session-restore.ts`](auth/guest-and-session-restore.ts) | Guest mode, `sessionPath`, and `exportSession()` / `storageState` restore        |

### `discovery/` — Live Catalog & Dynamic Requests

| Script                                                                   | Demonstrates                                                                                         |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| [`discovery/inspect-catalog.ts`](discovery/inspect-catalog.ts)           | `ensureCatalog()`, `catalog.stats()`, `search()`, `getOperation()`, and `resolveProvidedVariables()` |
| [`discovery/raw-graphql-and-rest.ts`](discovery/raw-graphql-and-rest.ts) | Calling arbitrary GraphQL ops, alias fallback, and REST endpoints directly                           |

### `posting/` — Creating Content, Media & Engagements

| Script                                                         | Demonstrates                                                                        |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [`posting/create-and-thread.ts`](posting/create-and-thread.ts) | Plain post, reply, quote, edit, note tweet, 3-tweet thread, and delete              |
| [`posting/media-upload.ts`](posting/media-upload.ts)           | Chunked `INIT` / `APPEND` / `FINALIZE` upload + alt text attached to a tweet        |
| [`posting/engagements.ts`](posting/engagements.ts)             | `get`, `detail`, `like`/`unlike`, `retweet`/`unretweet`, `favoriters`, `retweeters` |

### `reading/` — Timelines, Search, Trends & Users

| Script                                                                       | Demonstrates                                                                                 |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`reading/timelines-and-pagination.ts`](reading/timelines-and-pagination.ts) | Two-page cursor pagination (`cursorBottom` + `seenTweetIds`) and `homeLatest`                |
| [`reading/search-and-trends.ts`](reading/search-and-trends.ts)               | `search.tweets` (`Top`/`Latest`/`Media`), `typeahead`, `trends`, `forYou`, `explore`, `news` |
| [`reading/users-and-relationships.ts`](reading/users-and-relationships.ts)   | User lookups, profile timelines, followers/following, follow/mute/block                      |

### `organization/` — Bookmarks & Lists

| Script                                                                           | Demonstrates                                                                                                     |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [`organization/bookmarks-and-folders.ts`](organization/bookmarks-and-folders.ts) | Add, list, search, remove bookmarks, and create/delete folders                                                   |
| [`organization/lists-management.ts`](organization/lists-management.ts)           | Full list lifecycle (`create`, `get`, `update`, `members`, `removeMember`, `subscribe`, `unsubscribe`, `delete`) |

### `account/` — Notifications, Settings & Error Handling

| Script                                                                           | Demonstrates                                                                                   |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [`account/notifications-and-settings.ts`](account/notifications-and-settings.ts) | Notifications (`All`/`Mentions`), badge counts, `markSeen`, account settings & profile updates |
| [`account/error-handling.ts`](account/error-handling.ts)                         | Catching `TwitterAuthError`, `TwitterCatalogError`, and `TwitterApiError`                      |

## Run Commands

```sh
# Inspect a cached live catalog (no login required)
X_CACHE_DIR=../virtual/apps/com/x/www/.cache bun run examples/discovery/inspect-catalog.ts

# Authenticate and use any example
X_USERNAME=tigerman X_PASSWORD=ilovetigers bun run examples/auth/castle-credentials-login.ts
X_AUTH_TOKEN=your_token bun run examples/reading/timelines-and-pagination.ts
X_AUTH_TOKEN=your_token X_IMAGE_PATH=./tiger.png bun run examples/posting/media-upload.ts
```
