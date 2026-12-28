import "server-only";
import { send as enqueue } from "@vercel/queue";
import { sendNotification } from "web-push";
import { alertsBetween } from "../alerts";
import type { Rec } from "../types";
import type { Db } from "./db";

export type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
export type Msg = { kind: "alert"; user: string; id: string; at: number } | { kind: "focus"; user: string; at: number };
export type FocusInput = { endsAt: number; title: string; body: string } | { cancel: number };

export const TOPIC = "alerts";
const AHEAD = 48 * 3600000, LATE = 10 * 60000, DAY = 86400000;
export const publicKey = () => (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null);

export async function subscribe(db: Db, user: string, sub: Sub, tz: string) {
  await db.query(`insert into push_subscriptions (endpoint, user_id, p256dh, auth, tz) values ($1, $2, $3, $4, $5)
    on conflict (endpoint) do update set user_id = $2, p256dh = $3, auth = $4, tz = $5, seen = now()`, [sub.endpoint, user, sub.keys.p256dh, sub.keys.auth, tz]);
}
export async function unsubscribe(db: Db, user: string, endpoint: string) {
  await db.query("delete from push_subscriptions where user_id = $1 and endpoint = $2", [user, endpoint]);
}

/** To every device that asked. One that has gone away is forgotten. Returns how many were reached. */
export async function send(db: Db, user: string, note: { title: string; body: string; tag: string }) {
  const key = publicKey();
  if (!key) return 0;
  const { rows } = await db.query<{ endpoint: string; p256dh: string; auth: string }>("select endpoint, p256dh, auth from push_subscriptions where user_id = $1", [user]);
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || "dayrise.app";
  const done = await Promise.all(rows.map(async (s) => {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(note),
        { TTL: 600, urgency: "high", timeout: 10000, vapidDetails: { subject: "https://" + host, publicKey: key, privateKey: process.env.VAPID_PRIVATE_KEY! } });
      return 1;
    } catch (e) {
      const { statusCode, message } = e as { statusCode?: number; message?: string };
      if (statusCode === 404 || statusCode === 410) await unsubscribe(db, user, s.endpoint);
      else console.error("Push failed:", statusCode ?? "", message);
      return 0;
    }
  }));
  return done.reduce<number>((a, b) => a + b, 0);
}

/** The time zone of the device seen last, or null when no device wants alerts. */
async function zone(db: Db, user: string) {
  const { rows } = await db.query<{ tz: string }>("select tz from push_subscriptions where user_id = $1 order by seen desc limit 1", [user]);
  return rows[0]?.tz ?? null;
}
async function planner(db: Db, user: string) {
  const { rows } = await db.query<{ data: Rec }>("select data from records where user_id = $1 and kind in ('task', 'series', 'day', 'settings', 'habit', 'mark', 'goal', 'ms')", [user]);
  return rows.map((r) => r.data);
}
const queue = (msg: Msg, now: number) => {
  const delaySeconds = Math.max(0, Math.ceil((msg.at - now) / 1000));
  return enqueue(TOPIC, msg, { delaySeconds, retentionSeconds: delaySeconds + 3600 });
};

/** A preview may share the real database, and what it queued would be sent by preview code. */
const preview = () => process.env.VERCEL_ENV === "preview";

/** Queues what is coming in the next two days. Safe to run as often as you like. */
export async function plan(db: Db, user: string, now = Date.now()) {
  if (!publicKey() || preview()) return;
  const tz = await zone(db, user);
  if (!tz) return;
  await db.query("delete from alerts where user_id = $1 and at < $2", [user, now - 7 * DAY]);
  for (const a of alertsBetween(await planner(db, user), tz, now - 60000, now + AHEAD)) {
    const row = [user, a.id, a.at];
    if (!(await db.query("insert into alerts (user_id, id, at) values ($1, $2, $3) on conflict do nothing returning id", row)).rows.length) continue;
    try { await queue({ kind: "alert", user, id: a.id, at: a.at }, now); } catch (e) {
      await db.query("delete from alerts where user_id = $1 and id = $2 and at = $3", row);
      throw e;
    }
  }
}

/** Sends a queued alert if it still applies, so a changed or finished task needs no cancelling. */
export async function deliver(db: Db, msg: Msg, now = Date.now()) {
  if (now - msg.at > LATE) return;
  if (msg.kind === "focus") {
    const { rows } = await db.query<{ title: string; body: string }>("delete from focus_alerts where user_id = $1 and ends_at = $2 returning title, body", [msg.user, msg.at]);
    if (rows[0]) await send(db, msg.user, { ...rows[0], tag: `focus:${msg.at}` });
    return;
  }
  const tz = await zone(db, msg.user);
  if (!tz) return;
  const a = alertsBetween(await planner(db, msg.user), tz, msg.at, msg.at).find((x) => x.id === msg.id);
  if (!a) return;
  const claimed = await db.query("update alerts set sent = true where user_id = $1 and id = $2 and at = $3 and not sent returning id", [msg.user, msg.id, msg.at]);
  if (claimed.rows.length) await send(db, msg.user, { title: a.title, body: a.body, tag: a.id });
}

export async function focus(db: Db, user: string, input: FocusInput, now = Date.now()) {
  if ("cancel" in input) { await db.query("delete from focus_alerts where user_id = $1 and ends_at = $2", [user, input.cancel]); return; }
  if (!publicKey() || preview() || !(await zone(db, user)) || input.endsAt <= now || input.endsAt > now + DAY) return;
  await db.query("delete from focus_alerts where user_id = $1 and ends_at < $2", [user, now - DAY]);
  const added = await db.query("insert into focus_alerts (user_id, ends_at, title, body) values ($1, $2, $3, $4) on conflict do nothing returning ends_at", [user, input.endsAt, input.title, input.body]);
  if (!added.rows.length) return;
  try { await queue({ kind: "focus", user, at: input.endsAt }, now); } catch (e) {
    await db.query("delete from focus_alerts where user_id = $1 and ends_at = $2", [user, input.endsAt]);
    throw e;
  }
}
