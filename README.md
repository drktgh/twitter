# `@drktgh/twitter`

Dynamic, strictly-typed Twitter/X API client powered by [`@drktgh/virtual`](../virtual/packages/virtual).

Unlike static reverse-engineered clients that break whenever X deploys a new bundle hash, `@drktgh/twitter` discovers **everything at runtime** from X's live `x-web` bundles inside the virtual browser:

- **Persisted Relay GraphQL operations & IDs** (`id`, `kind`, HTTP method, `variables`, `__relay_internal__pv__*` providers)
- **REST API endpoints** (`/1.1/*`, `/2/*`, `/i/api/*`)
- **Feature switches** merged from live bundle defaults and `window.__INITIAL_DATA__`
- **Bearer authorization token** and guest activation path
- **`x-client-transaction-id` signer** (imported and executed live inside `@drktgh/virtual`)
- **Castle SDK (`createRequestToken`) & `pk_*` key** for dynamic Jetfuel SDUI login (no headless Chrome)

Zero hardcoded query IDs. Zero static bundle hashes. Zero AGPL code. Strict TypeScript (`no any`, `no !`, `noUncheckedIndexedAccess`).

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────┐
│  TwitterClient (`src/client.ts`)                            │
│   • 10 typed namespaces (tweets, users, timelines, search,  │
│     bookmarks, lists, notifications, account, media, trends)│
│   • Generic `graphql(opName)` & `rest(path)` escape hatches │
│   • Automatic stale-queryId refresh + retry                 │
└──────────────┬───────────────────────────┬──────────────────┘
               │                           │
┌──────────────▼──────────────┐ ┌──────────▼──────────────────┐
│ Dynamic Discovery           │ │ Virtual Browser Runtime     │
│ (`src/discovery/`)          │ │ (`src/runtime/`)            │
│  • `catalog.ts` (oxc AST)   │ │  • `@drktgh/virtual` (V8)   │
│  • `feature-flags.ts`       │ │  • `tx-id.ts` live signer   │
│  • `providers.ts` resolver  │ │  • `castle.ts` SDUI login   │
└─────────────────────────────┘ └─────────────────────────────┘
```

---

## Quickstart

```ts
import { createTwitterClient } from "@drktgh/twitter";

await using client = createTwitterClient({ cacheDir: ".cache" });

// Authenticate via auth_token cookie, saved session file, Castle credentials, or guest:
await client.login({ authToken: process.env.X_AUTH_TOKEN ?? "" });

const user = await client.users.getByUsername("x");
console.log(user?.name, user?.stats.followers);

const home = await client.timelines.home({ count: 10 });
for (const tweet of home.items) {
  console.log(`@${tweet.author?.username}: ${tweet.text}`);
}

// Call any discovered Relay operation dynamically — zero hardcoded query IDs:
const raw = await client.graphql("ExploreNewsFeed", { variables: { restId: "123", limit: 10 } });
```

## Namespaces

| Namespace | Highlights |
| --- | --- |
| `client.tweets` | `get`, `detail`, `create`, `createNote`, `createThread`, `delete`, `like`, `unlike`, `retweet`, `unretweet`, `favoriters`, `retweeters` |
| `client.users` | `viewer`, `getByUsername`, `getById`, `tweets`, `replies`, `highlights`, `photos`, `videos`, `likes`, `followers`, `following`, `follow`, `unfollow`, `block`, `unblock`, `mute`, `unmute` |
| `client.timelines` | `home`, `homeLatest` |
| `client.search` | `tweets` (`Top`/`Latest`/`People`/`Media`), `typeahead` |
| `client.bookmarks` | `list`, `search`, `add`, `remove`, `createFolder`, `deleteFolder` |
| `client.lists` | `get`, `create`, `update`, `delete`, `members`, `removeMember`, `subscribe`, `unsubscribe` |
| `client.notifications` | `list` (`All`/`Verified`/`Mentions`), `badgeCounts`, `markSeen` |
| `client.account` | `settings`, `updateSettings`, `updateProfile`, `verifyCredentials` |
| `client.media` | `upload` (chunked `INIT`/`APPEND`/`FINALIZE`/`STATUS`), `setAltText` |
| `client.trends` | `explore`, `trends`, `forYou`, `news` |

## Authentication Modes

- `{ authToken, ct0? }` — existing cookie token (`ct0` fetched automatically if omitted)
- `{ sessionPath }` — reuse saved `client.saveSession(path)` JSON file
- `{ storageState }` — reuse an exported `@drktgh/virtual` `StorageState`
- `{ username, password, email? }` — live Castle + Jetfuel SDUI login inside `@drktgh/virtual`
- `{ guest: true }` — logged-out guest session (`x-guest-token` activated dynamically)

## Commands

```sh
bun install
bun run typecheck   # tsc --noEmit across src/, test/, examples/
bun test test/      # fast offline unit tests (mock transport)
bun run test:live   # opt-in live X integration test (X_LIVE_TEST=1)
```

## Examples

See [examples/README.md](examples/README.md) for 15 direct `createTwitterClient()` examples organized into `auth/`, `discovery/`, `posting/`, `reading/`, `organization/`, and `account/`.

## License

MIT — see [RESEARCH.md](RESEARCH.md) for the full live `x-web` API/header/flag audit and [ROADMAP.md](ROADMAP.md) for prioritized milestones.
