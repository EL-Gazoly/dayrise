# Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (chosen: native, one final review). TDD.

**Goal:** Push alerts that arrive with the app closed, including per-task "Remind me".

**Architecture:** A pure function turns planner records into timed alerts. The server queues a delayed Vercel Queue message for each new alert in the next 48 hours, and on delivery recomputes to check it still applies before sending a Web Push.

**Tech Stack:** Next.js 16, Neon Postgres, `@vercel/queue`, `web-push`.

**Spec:** docs/superpowers/specs/2026-12-28-notifications-design.md

## Global Constraints
- Vercel Hobby: one daily cron; no new outside service.
- Every push shows a visible notification.
- Env: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`. Without them the app works as before.
- Alerts more than 10 minutes late are dropped.
- Never push `CLAUDE.md` to `main`.

## Review Focus
- Time zone and daylight saving: 09:00 stays 09:00 local.
- Task finished, deleted or retimed after queuing: nothing sent for the old time.
- Redelivered message: one notification only.
- Missing tables or keys: sync still succeeds.
- Expired subscription (404/410): removed, others still receive.

## Task 0: Queue spike (done: delivered after 91s for a 90s delay)
- [x] Remove `app/api/spike`, its trigger and the proxy exclusion.

## Task 1: Which alerts are due
**Files:** Create `lib/repeat.ts`, `lib/alerts.ts`, `tests/unit/alerts.test.ts`. Modify `lib/model.ts` (use repeat.ts), `lib/types.ts`, `lib/records.ts`.
**Produces:** `TaskRec.remindAt?: number`; `zoned(date, minutes, tz): number`; `alertsBetween(recs: Rec[], tz: string, from: number, to: number): Alert[]` with `Alert = {id, at, title, body}`, ids `remind:<task>`, `block:<task>`, `am:<date>`, `pm:<date>`, `from <= at <= to`.
- [ ] Failing tests: zone conversion across DST; reminder, time block, repeat occurrence; done/deleted excluded; am/pm skipped when planned/reflected.
- [ ] Implement, `npm test`, commit.

## Task 2: Server
**Files:** Modify `db/schema.sql` (`push_subscriptions`, `alerts`, `focus_alerts`), `app/api/sync/route.ts`, `proxy.ts`, `vercel.json`, `tests/sync/helpers.ts`. Create `lib/server/alerts.ts`, `app/api/push/route.ts` (GET key, POST subscribe, DELETE), `app/api/push/test`, `app/api/push/focus`, `app/api/push/daily`, `app/api/queue/alerts`, `tests/sync/push.test.ts`.
**Produces:** `plan(db,user,now)`, `deliver(db,msg,now)`, `POST /api/push/focus {endsAt,title,body} | {cancel}`.
- [ ] Failing tests: queued once; retimed/done not sent; redelivery sends once; focus cancel; dead subscription removed; daily needs the secret.
- [ ] Implement, `npm test`, commit.

## Task 3: Device
**Files:** Create `lib/push.ts`. Modify `public/sw.js` (`push` event, cache version), `lib/focus.ts`, `components/usePWA.ts` (use `alertsBetween`), `components/Settings.tsx` (per-device toggle, "Send a test"), `components/TaskDialog.tsx` ("Remind me"), `lib/model.ts` (`createTask` keeps `remindAt`), `lib/sync.ts` (lock unsubscribes).
- [ ] Unit test `createTask` with `remindAt`; e2e: set "Remind me", reload, still there.
- [ ] Implement, `npm run typecheck`, `npm run build`, tests, commit.

## Task 4: Ship
- [ ] README setup steps; fresh review of the branch; fix; push to the branch (not `main`).
