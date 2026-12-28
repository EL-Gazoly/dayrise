# Notifications and reminders when the app is closed

## Why
Alerts today only fire while Dayrise is open. The owner uses it from a phone and wants to be nudged when it is closed or the phone is locked.

## Goals
- Push alerts, with the app closed, for:
  - the end of a focus round and of a break
  - the start of a task's time block
  - the morning plan and evening reflection (skipped if already done that day, as now)
  - a new per-task "Remind me" at any date and time the user picks
- Alerts arrive within about a minute of their time.
- Works on an iPhone with the app on the Home Screen, and in desktop and Android browsers.
- Settings: "Notify me" turns alerts on for this device, with a "Send a test" button.

## Not doing
- No repeating nag until a task is done. No email or SMS. No new outside service.
- Profiles (separate design, after this).

## Constraints
- Next.js on Vercel, Hobby plan; Neon Postgres; offline-first, so changes reach the server only on sync.
- Recurring cron on Hobby is limited; delayed queue messages reach at most 7 days ahead.
- The focus timer is stored only on the device today.
- Every iOS push must show a visible notification.

## Approaches
1. **Vercel Queues delayed messages (chosen).** No new account. Needs a top-up for alerts more than 7 days out.
2. An outside scheduler. Works much the same, but another account and key.
(The existing calendar file cannot cover Pomodoro.)

## How it works
- The device registers a Web Push subscription and its time zone with the server.
- After a sync, the server works out upcoming alerts from the saved records and queues one delayed message for each. A repeat of the same alert is ignored.
- Starting, pausing, resuming or stopping the focus timer tells the server directly.
- When a message comes due, the server checks it still applies (task not finished or deleted, time unchanged, timer not paused or stopped) and only then sends. So nothing needs cancelling.
- A daily job queues alerts that have come within 7 days, and each day's morning and evening alerts, even if the app is not opened.
- Signing out or turning "Notify me" off removes this device's subscription.

## Rules (builder's calls, for the owner to check)
- "Remind me" on a repeating task applies to that one day's copy.
- A finished or deleted task sends nothing.
- All devices with "Notify me" on get each alert.
- Offline: an alert set while offline is queued at the next sync; if its time has passed by then, it is not sent. While the app is open, it still alerts by itself, without doubling a push.
- The calendar file stays.
- "Notify me" becomes a per-device setting (today it syncs to all devices).
- If devices are in different time zones, the most recently used one sets the alert times.
- A timer paused or stopped while offline may still send its alert.

## Setup the owner needs
- Add the push key pair and a job secret in Vercel.
- Run the updated database schema on Neon.

## Check before building
A small throwaway test that a delayed queue message is delivered on this Hobby project. If it is not, stop and come back to the owner. This is the first build step.

## Left to the builder
Table shape, routes, sharing the repeat logic between browser and server, tests (unit for which alerts are due and whether they still apply; API tests; a manual check on the phone).
