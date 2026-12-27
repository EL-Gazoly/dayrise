# Dayrise

A personal planner that combines a daily task board, a habit tracker, and goals with a life list. It is an installable, offline-first web app built with Next.js, React and TypeScript, with Neon Postgres for sync between devices. Every change is saved in the browser first, so it stays fast and works offline.

## Run

```bash
npm install
npm run dev
```

The service worker (install and offline support) only runs in a production build: `npm run build && npm start`.

Without the settings below, the app runs from the browser alone and Settings says sync isn't set up. For sync while developing, copy `.env.example` to `.env.local` and fill it in, ideally with a separate Neon branch.

## Set up Neon and Vercel

1. **Neon:** create a project in a region close to your Vercel functions. Open the SQL Editor, paste all of `db/schema.sql` and run it. Then choose Connect, keep connection pooling on, and copy the connection string (its host contains `-pooler`).
2. **Vercel:** create the project, then add these under Settings, Environment Variables, for Production. Mark them as sensitive.

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | The pooled connection string from Neon |
   | `APP_PASSCODE` | What you'll type to unlock the app, at least 8 characters. Use several random words. |
   | `SESSION_SECRET` | The output of `openssl rand -base64 32` |
   | `NEON_AUTH_BASE_URL` | Optional. Neon Auth URL, for Google sign-in |
   | `NEON_AUTH_COOKIE_SECRET` | Optional. `openssl rand -base64 32`, required with `NEON_AUTH_BASE_URL` |

3. Deploy with `npx vercel --prod`. If you deployed before adding the variables, deploy again, because they only apply to new deployments.

### Google sign-in (Neon Auth)

Google always returns to Neon Auth (`{NEON_AUTH_BASE_URL}/callback/google`), not to this app. Dayrise starts that flow with a top-level POST to Neon Auth so Safari on iPhone can store the OAuth state cookie on the Neon host. A same-origin `fetch` to `/api/auth/sign-in/social` stores that cookie on the app instead, and iPhone then shows `{"message":"State integrity check failed"}` on `*.neon.tech`.

In the **Neon** console, add every URL people use to open Dayrise (production and previews) as a trusted origin / allowed domain for Auth. Do not point Google’s redirect URI at the app.

In the **Google Cloud** OAuth client, the authorized redirect URI must be exactly:

```
{NEON_AUTH_BASE_URL}/callback/google
```

for example `https://ep-xxxx.neonauth.us-east-1.aws.neon.tech/neondb/auth/callback/google`. Adding the Dayrise origin as a Google redirect URI will not work with Neon’s shared Google keys. If you use your own Google client ID in Neon, that same Neon callback URL is still the one Google must allow.
4. Open the site first on the device that already has your planner, unlock it, and check that Settings, Sync says "Up to date". Then unlock the others.

Never give these names a `NEXT_PUBLIC_` prefix: that would put them in the browser.

Changing `APP_PASSCODE` or `SESSION_SECRET` (and redeploying) signs every device out. After restoring Neon to an earlier point in time, run `update sync_state set epoch = gen_random_uuid();` so every device sends its data again.

## Test

```bash
npm test                          # rules, streaks, progress, sync and the API, on an in-process Postgres
npm run build && npm run test:e2e # drag and drop, touch, dates, persistence, offline
```

The first end-to-end run needs a browser: `npx playwright install chromium`.

To include sync in the browser tests, and to run the sync tests against a Postgres server, set `TEST_DATABASE_URL`. **The tests empty its tables, so never use your real database:**

```bash
TEST_DATABASE_URL="postgresql://…" npx vitest run tests/sync --no-file-parallelism
TEST_DATABASE_URL="postgresql://…" npm run test:e2e
```

## How it is organised

| Path | What it holds |
|---|---|
| `lib/store.ts` | Records, undo, localStorage with an IndexedDB mirror, import and export |
| `lib/sync.ts` | When to sync, retries, unlocking and locking |
| `lib/server/` | Database pool, passcode and sessions, saving and reading changes. Can't be imported by browser code. |
| `app/api/` | `session` (unlock, lock) and `sync` (send and fetch changes) |
| `db/schema.sql` | Tables, safe to run again |
| `lib/model.ts` | Boards, repeats, rollover, streaks, goal progress, quick-add parsing |
| `lib/actions.ts` | What a drop, tick or freeze does |
| `components/useDrag.ts` | Mouse and touch drag and drop |
| `components/` | Views and dialogs |
| `public/sw.js` | Offline cache |

State is a flat map of records with an `id`, a kind `k` and a last-changed time `u`; the newest version wins when copies merge. A repeating task is stored once as a `series` with dated rules. Each day's copy has the fixed id `o_<series>_<date>` and is only written when touched, so it cannot be duplicated.

### Sync

A device sends the records the server hasn't confirmed, plus the number of the last change it has seen. The server keeps a record only if its `u` is newer than the stored one, numbers each accepted change, and returns everything after the device's number. Deletions are records too, so they travel the same way. "Newest" is by each device's own clock.

Every table row for planner data has a `user_id`, currently always `owner`, taken from the signed session and never from the request. To add accounts, have `app/api/session` check a person's login and pass their id to `createSession`.
