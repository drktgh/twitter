# Fixed-seed experiment — 2026-12-22

## Change

`src/runtime/session.ts` no longer generates a fresh cryptographic seed per
runtime. The default is now the stable constant `DEFAULT_VIRTUAL_SEED = 42`,
matching `@drktgh/virtual`'s own default. Explicit `seed` options still
override it.

## Checks

- `bun run typecheck` passed.
- `bun test` passed: 97 pass, 1 skip, 0 fail.

## Live checks after the seed change

All checks used the production client path:

```sh
bun run scripts/check-accounts.ts --fresh --no-save --slots <slot>
```

| Slot | Time | Result | Notes |
| --- | --- | --- | --- |
| A | ~17:50 | FAIL at `begin_login` | Still returned `We've temporarily limited your login. Please try again later.` |
| C | ~17:52 | **PASS** | Password login succeeded (`login=7841ms`); viewer query was slow (~108s) but succeeded. |

Logs:

- `tmp/fixed-seed-production-a.log`
- `tmp/fixed-seed-production-c.log`

D was not retested immediately because its most recent rejected attempt was at
~17:43 and repeated attempts can extend the temporary limit.

## Current status

- Fixed seed works on a known-good account (C passed).
- A still shows the same temporary-limit rejection at `begin_login`; this is
  indistinguishable from the lingering account limit at this point.
- Next verification is a single A and D production login attempt after a
  longer quiet cooldown, with no intervening retries.
