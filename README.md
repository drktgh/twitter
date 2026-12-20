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
| `client.tweets` | `get`, `detail`, `create` (polls, disclosures, AI/Grok), `createNote`, `createThread`, `pin`/`unpin`, `highlight`, `hideReply`, `editHistory`, `quotes`, `updateDisclosure`, `brandPartner*`, `favoriters`, `retweeters` |
| `client.users` | `viewer`, `getByUsername`, `getById`, `getByIds`, `resolveUserId`/`resolveUsername`, `about`, `parodyLabel`, `articles`, `originals`, `reposts`, `live`, `followers`, `verifiedFollowers`, `follow`, `avatar`/`banner`, `mutedKeywords` |
| `client.timelines` | `home`, `homeLatest`, `pinned`, `updatePinned`, `immersive`, `applyFeedback` |
| `client.search` | `tweets`, `users` (`People`), `typeahead`, `globalTypeahead`, `mentionTypeahead`, `hashtagTypeahead`, `getSafety`/`updateSafety` |
| `client.bookmarks` | `list`, `search`, `add`, `remove`, `folders`, `folderTweets`, `addToFolder`/`removeFromFolder`, `createFolder`, `renameFolder`, `deleteFolder`, `clearAll` |
| `client.lists` | `get`, `create`, `update`, `delete`, `tweets`, `members`, `subscribers`, `addMember`/`removeMember`, `owned`, `memberships`, `discover`, `search`, `pin`/`unpin`, `setBanner`/`deleteBanner` |
| `client.notifications` | `list`, `detail`, `tweetNotifications`, `badgeCounts`, `restBadgeCounts`, `updateSettings`, `markSeen`, `stream` (LivePipeline SSE) |
| `client.account` | `settings`, `updateSettings`, `updateProfile`, `verifyCredentials`, `elevate`, `listMultiAccounts`, `switchMultiAccount`, `logoutAllMultiAccounts` |
| `client.media` | `upload` (`upload.json` / `upload2.json`, retries, `AbortSignal`), `uploadFromUrl`, `setAltText`, `addSubtitles`, `deleteMediaTags` |
| `client.trends` | `explore`, `trends`, `forYou`, `news` |
| Extended & Streaming | `grok` (`chatStream` NDJSON), `dms` (`streamEvents` SSE), `communities`, `articles`, `drafts`, `notes`, `cashtags`, `spaces`, `safety`, `report`, `translate`, `topics`, `syndication`, `news`, `sports`, `elections`, `immersive` |
| E2EE & Business | `xchat` (ECDH P-256 + AES-256-GCM + protobuf + keyregistry), `xcalls` (WebRTC WS signaling), `money`, `handles`, `studio`, `insights`, `subscriptions`, `premium`, `ads`, `devices`, `webpush`, `delegates`, `professional` |

## Identities, Streaming & TLS Parity

- `identity?: "web" | "mobile-web" | "x-pro"` — switches origin/referer/browser preset dynamically.
- `client.streamNdjson()` / `client.streamSse()` / `client.openWebSocket()` — signs cookies, Bearer, CSRF/guest, and `x-client-transaction-id` via `@drktgh/virtual`.
- `client.capabilities()` — reports active identity, streaming support, and TLS backend (`rustls-preset-h2`, or `boringssl-ja4` when `virtual_bridge` is built with `--features network-wreq`).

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
bun test test/      # fast offline unit & contract tests (mock transport)
bun run codegen     # generate strict TypeScript types from x-apis.json
bun run test:live   # opt-in live X integration test (X_LIVE_TEST=1)
```

## Examples

See [examples/README.md](examples/README.md) for 15 direct `createTwitterClient()` examples organized into `auth/`, `discovery/`, `posting/`, `reading/`, `organization/`, and `account/`.

## License

MIT — see [RESEARCH.md](RESEARCH.md) for the full live `x-web` API/header/flag audit and [ROADMAP.md](ROADMAP.md) for prioritized milestones.
