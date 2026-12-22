# Castle token-swap experiment — 2026-12-22

## Question

If `begin_login` is being rejected for slots A and D, is the rejection tied to the
Castle token minted in that slot's own browser session?

Experiment requested:

1. Mint a Castle token in slot B and use it for slot A's login.
2. Mint a Castle token in slot C and use it for slot D's login.
3. Then let slots B and C log in normally using their own tokens.

## Method

- Script: `tmp/token-swap.ts`
- Uses the same browser identity and production login sequence as the current
  `src/runtime/castle.ts` flow (locale `en-GB`, `.cache`, shared bridge,
  production telemetry, landing, wall-clock pause, `createRequestToken()` rAF
  wait, `begin_login`, `login_enter_password`, `/home` warm-up).
- No passkey request is sent (matches the current working tree).
- Requests execute in the target slot's own browser session. Only the
  `$castle_token` form value is borrowed from the donor session.
- Attempts were spaced by at least 6 seconds.
- No credentials, cookie values, auth tokens, csrf tokens, session files, or
  Castle token values are printed or stored in this directory.

Run with:

```sh
bun run tmp/token-swap.ts --cases='A<-B,D<-C,B,C'
```

Other case forms:

```sh
bun run tmp/token-swap.ts --cases=A,D
bun run tmp/token-swap.ts --cases='A<-B,D<-C'
```

## Result — borrowed tokens

Source log: `tmp/token-swap-borrowed.log`

| Target | Token source | `begin_login` | `login_enter_password` | Result |
| --- | --- | --- | --- | --- |
| A | B | 200, 6088 bytes, 7 actions | 200, 180 bytes | **PASS** |
| D | C | 200, 4402 bytes, 4 actions | 200, 181 bytes | **PASS** |
| B | B (normal) | 200, 4404 bytes, 4 actions | 200, 182 bytes | **PASS** |
| C | C (normal) | 200, 4394 bytes, 4 actions | 200, 177 bytes | **PASS** |

Token lengths observed (not values):

- B donor tokens: 7093, 7085 characters.
- C donor tokens: 7093, 7085 characters.
- A's unused own token: 7073 characters.
- D's unused own token: 7113 characters.
- B own tokens: 7065, 7061 characters.
- C own tokens: 7085, 7093 characters.

## Follow-up — A and D with their own tokens

Because borrowed tokens worked, the next control run used the same script and
flow but let A and D use their own tokens.

Source log: `tmp/token-swap-self-ad.log`

| Target | Token source | `begin_login` | `login_enter_password` | Result |
| --- | --- | --- | --- | --- |
| A | A | 200, 6088 bytes, 7 actions | 200, 180 bytes | **PASS** |
| D | D | 200, 4401 bytes, 4 actions | 200, 181 bytes | **PASS** |

This means the borrowed-token success was not unique to using B's or C's token.
A and D also passed with their own fresh tokens in the same production-like
harness.

## Production client check

The production `TwitterClient.login()` path was then run once per slot with
`arena:check --fresh --no-save`.

Source logs: `tmp/token-swap-production-a.log`,
`tmp/token-swap-production-d.log`

| Slot | Result | Notes |
| --- | --- | --- |
| A | **PASS** | Password login, viewer query succeeded. |
| D | FAIL at `begin_login` | `We've temporarily limited your login. Please try again later.` |

The first D attempt was rejected at 17:37:53, after two D successes in the
preceding two minutes (`D<-C` and `D self`).

### D cooldown recheck

At 17:43+ (about 6 minutes later), a single production `D` attempt
(`arena:check --fresh --no-save --slots D`) was still rejected at
`begin_login` with the same temporary-limit error.

Source log: `tmp/token-swap-production-d-cooldown.log`

This short cooldown was not sufficient. No further D attempts were made after
that failure.

## Working conclusion

1. Cross-slot Castle tokens are accepted: B's token worked for A, and C's
   token worked for D, through both `begin_login` and
   `login_enter_password`.
2. Token transfer is **not required**: A and D also passed with their own
   tokens in the production-like harness when the account was not currently
   limited.
3. The account-level limit is real and persists after repeated attempts:
   - D passed twice in a fresh harness, then the production attempt and a
     ~6-minute-later production recheck both failed at `begin_login`.
   - A passed three attempts in roughly the same window.
   - The failure is account- or slot-state-dependent, not caused by a missing
     or donor Castle token.
4. No further repeated login attempts should be made against D while limited.
   A longer cooldown and/or reusing a successful saved session is required
   before another clean production check.
5. The current working tree has no passkey request in
   `src/runtime/castle.ts` / `scripts/diagnose-login.ts` (uncommitted), and
   no-passkey logins passed for all four slots in the harness when fresh.
