import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { empty, openDb, setEnv, task } from "./helpers";

let db: Awaited<ReturnType<typeof openDb>>;
const { queue, sendPush } = vi.hoisted(() => ({ queue: vi.fn(), sendPush: vi.fn() }));
vi.mock("@/lib/server/db", () => ({ db: () => db }));
vi.mock("@vercel/queue", () => ({ send: queue, handleCallback: (f: unknown) => f }));
vi.mock("web-push", () => ({ sendNotification: sendPush }));
import { GET as daily } from "@/app/api/push/daily/route";
import { deliver, focus, plan, subscribe } from "@/lib/server/alerts";
import { sync } from "@/lib/server/sync";
import { zoned } from "@/lib/alerts";

const TZ = "Africa/Cairo", day = "2026-03-11", now = zoned(day, 9 * 60, TZ), ten = zoned(day, 600, TZ);
const sub = (n: string) => ({ endpoint: "https://push.test/" + n, keys: { p256dh: "p", auth: "a" } });
const save = (u: number, more: object) => sync(db, "owner", { epoch: null, cursor: 0, changes: [task("a", "Call", u, more) as never] });
const block = () => queue.mock.calls.map((c) => c[1]).filter((m) => m.id === "block:a");

beforeAll(async () => { db = await openDb(); });
afterAll(() => db.end());
beforeEach(async () => {
  setEnv(); vi.stubEnv("VAPID_PUBLIC_KEY", "pub"); vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  await empty(db); queue.mockReset(); sendPush.mockReset();
  await subscribe(db, "owner", sub("1"), TZ);
});
afterEach(() => vi.unstubAllEnvs());

describe("queueing", () => {
  it("queues each alert once, delayed until its time", async () => {
    await save(1, { at: 600 });
    await plan(db, "owner", now); await plan(db, "owner", now);
    expect(block()).toHaveLength(1);
    expect(queue.mock.calls.find((c) => c[1].id === "block:a")![2]).toMatchObject({ delaySeconds: 3600, retentionSeconds: 7200 });
  });
  it("tries again after the queue fails", async () => {
    await save(1, { at: 600 });
    queue.mockRejectedValueOnce(new Error("down"));
    await expect(plan(db, "owner", now)).rejects.toThrow("down");
    await plan(db, "owner", now);
    expect(queue.mock.calls.length).toBeGreaterThan(1);
    expect(block()).not.toHaveLength(0);
  });
  it("leaves a preview deployment out of it, as it may share the real database", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    await save(1, { at: 600 }); await plan(db, "owner", now);
    await focus(db, "owner", { endsAt: now + 60000, title: "t", body: "b" }, now);
    expect(queue).not.toHaveBeenCalled();
  });
  it("does nothing without keys", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    await save(1, { at: 600 }); await plan(db, "owner", now);
    expect(queue).not.toHaveBeenCalled();
  });
});

describe("delivery", () => {
  const msg = { kind: "alert" as const, user: "owner", id: "block:a", at: ten };
  it("sends once, even if delivered twice", async () => {
    await save(1, { at: 600 }); await plan(db, "owner", now);
    await deliver(db, msg, ten); await deliver(db, msg, ten);
    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendPush.mock.calls[0][1])).toEqual({ title: "Call", body: "Your time block starts now.", tag: "block:a" });
  });
  it("sends nothing for a task finished or retimed since, or far too late", async () => {
    await save(1, { at: 600 }); await plan(db, "owner", now);
    await deliver(db, msg, ten + 11 * 60000);
    await save(2, { at: 660 }); await deliver(db, msg, ten);
    await save(3, { at: 600, status: "done" }); await deliver(db, msg, ten);
    expect(sendPush).not.toHaveBeenCalled();
  });
  it("drops a subscription that no longer exists and still reaches the others", async () => {
    await subscribe(db, "owner", sub("2"), TZ);
    await save(1, { at: 600 }); await plan(db, "owner", now);
    sendPush.mockImplementation((s) => (s.endpoint.endsWith("/1") ? Promise.reject(Object.assign(new Error("gone"), { statusCode: 410 })) : Promise.resolve()));
    await deliver(db, msg, ten);
    expect(sendPush).toHaveBeenCalledTimes(2);
    expect((await db.query("select endpoint from push_subscriptions")).rows).toEqual([{ endpoint: "https://push.test/2" }]);
  });
});

describe("focus timer", () => {
  const f = { endsAt: now + 1500000, title: "Time for a break", body: "25 minutes done." };
  const msg = { kind: "focus" as const, user: "owner", at: f.endsAt };
  it("alerts at the end, once", async () => {
    await focus(db, "owner", f, now);
    expect(queue.mock.calls[0][2]).toMatchObject({ delaySeconds: 1500 });
    await deliver(db, msg, f.endsAt); await deliver(db, msg, f.endsAt);
    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendPush.mock.calls[0][1]).tag).toBe("focus:" + f.endsAt);
  });
  it("stays quiet after the timer is paused or stopped", async () => {
    await focus(db, "owner", f, now); await focus(db, "owner", { cancel: f.endsAt }, now);
    await deliver(db, msg, f.endsAt);
    expect(sendPush).not.toHaveBeenCalled();
  });
});

describe("daily job", () => {
  it("runs only with the secret", async () => {
    const call = (h?: string) => daily(new Request("https://dayrise.test/api/push/daily", { headers: h ? { authorization: h } : {} }));
    expect((await call()).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await call("Bearer nope")).status).toBe(401);
    expect((await call("Bearer s3cret")).status).toBe(200);
  });
});
