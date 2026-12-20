# `@drktgh/twitter` Examples

15 focused, runnable examples organized by purpose/category.

Every example runs **offline out of the box** using clearly fake/bogus credentials and the synthetic `x-web` transport in [`_shared/demo-env.ts`](_shared/demo-env.ts). No real tokens, cookies, or network access are required.

To switch any example to live execution via `@drktgh/virtual`, replace `createDemoClient()` with:

```ts
import { createTwitterClient } from "../src/index.ts";

await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({ authToken: process.env.X_AUTH_TOKEN ?? "" });
```

## Categories

### `auth/` — Authentication & Session Modes
| Script | Demonstrates |
| --- | --- |
| [`auth/cookie-login.ts`](auth/cookie-login.ts) | `authToken` + `ct0` login and `users.viewer()` |
| [`auth/castle-credentials-login.ts`](auth/castle-credentials-login.ts) | Dynamic Castle SDK + Jetfuel SDUI credentials login |
| [`auth/guest-and-session-restore.ts`](auth/guest-and-session-restore.ts) | Guest mode, `sessionPath`, and `storageState` restore |

### `discovery/` — Live Catalog & Dynamic Requests
| Script | Demonstrates |
| --- | --- |
| [`discovery/inspect-catalog.ts`](discovery/inspect-catalog.ts) | `catalog.stats()`, `search()`, `getOperation()`, `resolveProvidedVariables()` (supports real `X_CACHE_DIR`) |
| [`discovery/raw-graphql-and-rest.ts`](discovery/raw-graphql-and-rest.ts) | Calling arbitrary GraphQL ops, alias fallback, and REST endpoints |

### `posting/` — Creating Content, Media & Engagements
| Script | Demonstrates |
| --- | --- |
| [`posting/create-and-thread.ts`](posting/create-and-thread.ts) | Plain post, reply, quote, edit, note tweet, 3-tweet thread, delete |
| [`posting/media-upload.ts`](posting/media-upload.ts) | Chunked `INIT` / `APPEND` / `FINALIZE` upload + alt text attached to a tweet |
| [`posting/engagements.ts`](posting/engagements.ts) | `get`, `detail`, `like`/`unlike`, `retweet`/`unretweet`, `favoriters`, `retweeters` |

### `reading/` — Timelines, Search, Trends & Users
| Script | Demonstrates |
| --- | --- |
| [`reading/timelines-and-pagination.ts`](reading/timelines-and-pagination.ts) | Two-page cursor pagination (`cursorBottom` + `seenTweetIds`) and `homeLatest` |
| [`reading/search-and-trends.ts`](reading/search-and-trends.ts) | `search.tweets` (`Top`/`Latest`/`Media`), `typeahead`, `trends`, `explore`, `news` |
| [`reading/users-and-relationships.ts`](reading/users-and-relationships.ts) | User lookups, profile timelines, followers/following, follow/mute/block |

### `organization/` — Bookmarks & Lists
| Script | Demonstrates |
| --- | --- |
| [`organization/bookmarks-and-folders.ts`](organization/bookmarks-and-folders.ts) | Add, list, search, remove bookmarks, and create/delete folders |
| [`organization/lists-management.ts`](organization/lists-management.ts) | Full list lifecycle (`create`, `get`, `update`, `members`, `removeMember`, `subscribe`, `unsubscribe`, `delete`) |

### `account/` — Notifications, Settings & Error Handling
| Script | Demonstrates |
| --- | --- |
| [`account/notifications-and-settings.ts`](account/notifications-and-settings.ts) | Notifications (`All`/`Mentions`), badge counts, `markSeen`, account settings & profile updates |
| [`account/error-handling.ts`](account/error-handling.ts) | Inspecting `TwitterCatalogError`, `TwitterApiError` (`isLikelyStaleOperation`), and `TwitterAuthError` |

## Run Commands

```sh
# Run any single example
bun run examples/auth/cookie-login.ts
bun run examples/posting/create-and-thread.ts
X_CACHE_DIR=../virtual/apps/com/x/www/.cache bun run examples/discovery/inspect-catalog.ts

# Run all 15 examples
for f in examples/{auth,discovery,posting,reading,organization,account}/*.ts; do
  echo ">>> $f" && bun run "$f" > /dev/null
done
```
