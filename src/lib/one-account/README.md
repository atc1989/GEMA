# One Account — shared login engine

Change 2 on the [One Account board](../../../docs/obsidian/One%20Account/One%20Account.md).

`02 - Architecture` says: **shared login is a module, not three divergent copies.**
There is no monorepo (D7), so the module is mirrored byte-for-byte:

| Repo | Path |
|---|---|
| GEMA (**source of truth**) | `src/lib/one-account/` |
| Gentrep Academy | `src/lib/one-account/` |
| GutGuard Lifestyle | `lib/one-account/` |

Edit it in GEMA, run `node src/lib/one-account/rebuild-mirror.mjs`, then copy the
whole directory into the other two in the same change. `npm test` in Lifestyle
and Academy fails when a copy has been edited without re-mirroring. The
`version` in `mirror.ts` is the module's fingerprint — if the three repos print
different versions, one of them is stale.

## What is in here

Only behaviour that must be identical on every origin:

- `onegrinders.ts` — verifies a username/password against the OneGrinders API,
  normalises the account, maps a username to its synthetic auth email.
- `provision.ts` — the identity spine. Ensures the shared auth user, mirrors the
  verified password, and keeps the GEMA profile/member row in step.
- `login-engine.ts` — the sign-in orchestration: throttle, local-first mirror,
  external verification, backup path, session sign-in.
- `person.ts` / `person-admin.ts` — the person row on both sides of the spine
  (`public.profiles` and `gema.profiles`, same id). An account can be created on
  any of the three apps now, so no app may assume its own signup wrote the row
  it needs. A person only — the card and the trainee row are lazy (Change 4).

## Two entry points

- `index.ts` — the engine and the provisioner. **Server only**; importing it
  from a client component fails the build.
- `client.ts` — shared copy and pure helpers a login form needs in the browser.

## What is **not** in here

- **UI.** No Tailwind, no shadcn, no components. Each app renders its own
  "Username or email" field in its own dialect.
- **Redirects.** The engine returns an outcome; each app decides where a member
  lands (see `04 - UX`).
- **Product rows.** The provisioner and `person.ts` write the person spine and
  nothing else. Neither may write an Academy BASE row or a Lifestyle card —
  those are lazy, created on first visit, by the app that owns them (Change 4:
  Lifestyle `lib/lifestyle/ensure-card.ts`, Academy
  `src/lib/academy/first-visit.ts`).
- **Framework imports.** Nothing from `next/*`, so the module works on Next 15
  (GEMA) and Next 16 (spokes) alike. `after()`, `headers()`, and `redirect()`
  are passed in or stay in the app.
- **TypeScript that has to be compiled away.** Lifestyle runs the mirrored tests
  under `node --experimental-strip-types`, which refuses parameter properties,
  enums, and namespaces. Keep to syntax that survives having its types stripped.

## Environment

Server-only, never `NEXT_PUBLIC_`:

- `SUPABASE_SERVICE_ROLE_KEY` — required on any app that hosts login.
- `ONEGRINDERS_API_KEY` — required for username login.
- `ONEGRINDERS_LOGIN_URL` — optional endpoint override.
- `ONE_ACCOUNT_IDENTITY_SCHEMA` — optional; defaults to `gema`.

Email + password login works without the OneGrinders key. A missing key only
turns off the username half.

## Rotating `ONEGRINDERS_API_KEY`

A rejected API key and a rejected member password both come back 401 from the
guild, and only the message tells them apart. A `credentials` verdict revokes
that member's mirrored password, so misreading one for the other would lock
members out a login at a time.

Two guards: a 403 (unless its message says the member's account is inactive), or
a 401 whose message points at the key, is raised as `authorization` and falls back to the mirrored password instead of blaming the
member; and revocation runs only on a confirmed `credentials` verdict. To
suspend revocation entirely for the duration of a rotation, set
`ONE_ACCOUNT_KEEP_MIRROR_ON_REVOKE=1`.
