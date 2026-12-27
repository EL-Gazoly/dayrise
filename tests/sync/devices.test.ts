import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { empty, openDb, PASSCODE, setEnv } from "./helpers";

/** Two or more whole apps (store and sync engine) talking to the real API routes and Postgres. */
let db: Awaited<ReturnType<typeof openDb>>;
vi.mock("@/lib/server/db", () => ({ db: () => db }));
import * as session from "@/app/api/session/route";
import * as api from "@/app/api/sync/route";

const T = "2026-03-11";
let online = true, now = 0;
beforeAll(async () => { db = await openDb(); });
afterAll(() => db.end());
beforeEach(async () => { setEnv(); await empty(db); online = true; now = Date.UTC(2026, 2, 11, 10); vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] }); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const later = (ms = 1000) => vi.setSystemTime((now += ms));

let loseAnswer = false;
async function device() {
  vi.resetModules();
  const store = await import("@/lib/store"), sync = await import("@/lib/sync"), model = await import("@/lib/model");
  let cookie = "";
  const net = async (path: string, init: RequestInit = {}) => {
    if (!online) throw new TypeError("Failed to fetch");
    const r = new Request("https://d.test" + path, { method: init.method, body: init.body, headers: { cookie } });
    const res = await (path === "/api/sync" ? api.POST(r) : r.method === "GET" ? session.GET(r) : session.POST(r));
    cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    if (loseAnswer) { loseAnswer = false; throw new TypeError("Connection lost"); }
    return res;
  };
  const using = <T>(f: () => T) => { vi.stubGlobal("fetch", net); return f(); };
  return {
    store, sync, model,
    go: () => using(sync.syncNow), open: () => using(sync.openApp), unlock: (p = PASSCODE) => using(() => sync.unlock(p)),
    add: (title: string) => model.createTask(T, { title }),
    titles: () => model.tasksOn(T).map((t) => t.title).sort(),
  };
}
async function pair() { const a = await device(), b = await device(); await a.unlock(); await b.unlock(); return [a, b] as const; }

it("asks a new device for the passcode, then fills it before opening", async () => {
  const a = await device(); await a.open();
  expect(a.sync.getSync().phase).toBe("locked");
  expect(await a.unlock("wrong one")).toBe("wrong");
  expect(await a.unlock()).toBe("ok");
  a.add("One"); await a.go();
  const b = await device(); await b.open(); await b.unlock();
  expect(b.sync.getSync()).toMatchObject({ phase: "open", status: "synced" });
  expect(b.titles()).toEqual(["One"]);
});
it("saves offline first and catches up on both sides", async () => {
  const [a, b] = await pair();
  online = false; a.add("From A"); b.add("From B");
  expect(a.titles()).toEqual(["From A"]);
  expect(await a.go()).toBe(false);
  expect(a.sync.getSync().status).toBe("offline"); expect(a.sync.pendingCount()).toBe(1);
  online = true; await a.go(); await b.go(); await a.go();
  expect(a.titles()).toEqual(["From A", "From B"]); expect(b.titles()).toEqual(["From A", "From B"]);
  expect([a.sync.pendingCount(), b.sync.pendingCount()]).toEqual([0, 0]);
});
it("retries by itself after a failure", async () => {
  const [a] = await pair();
  online = false; a.add("One"); await a.go();
  online = true; vi.advanceTimersByTime(2000); await a.go();
  expect(a.sync.pendingCount()).toBe(0);
});
it("settles on the newest edit, even when the older one syncs last", async () => {
  const [a, b] = await pair(), id = a.add("Draft"); await a.go(); await b.go();
  later(); a.store.put("task", id, { title: "Older" });
  later(); b.store.put("task", id, { title: "Newer" });
  await b.go(); await a.go(); await b.go();
  expect(a.titles()).toEqual(["Newer"]); expect(b.titles()).toEqual(["Newer"]);
});
it("settles when both edit in the same millisecond", async () => {
  const [a, b] = await pair(), id = a.add("Draft"); await a.go(); await b.go();
  later(); a.store.put("task", id, { title: "A" }); b.store.put("task", id, { title: "B" });
  await a.go(); await b.go(); await a.go();
  expect(b.titles()).toEqual(a.titles());
});
it("carries deletions and undo across", async () => {
  const [a, b] = await pair(); a.add("One"); await a.go(); await b.go();
  later(); a.store.transact(() => a.store.remove(a.store.all("task")[0].id)); await a.go(); await b.go();
  expect(b.titles()).toEqual([]);
  later(); a.store.undo(); await a.go(); await b.go();
  expect(b.titles()).toEqual(["One"]);
});
it("syncs undoing something new, habit ticks included", async () => {
  const [a, b] = await pair();
  a.store.transact(() => a.model.setMark("h1", T, "done")); await a.go(); await b.go();
  expect(b.model.markOf("h1", T)).toBe("done");
  later(); a.store.undo(); await a.go(); await b.go();
  expect(a.sync.pendingCount()).toBe(0);
  expect(b.model.markOf("h1", T)).toBeUndefined();
});
it("undo leaves another device's newer version alone", async () => {
  const [a, b] = await pair(), id = a.add("One"); await a.go(); await b.go();
  later(); a.store.transact(() => a.store.put("task", id, { title: "Mine" })); await a.go(); await b.go();
  later(); b.store.put("task", id, { title: "Theirs" }); await b.go(); await a.go();
  a.store.undo();
  expect(a.titles()).toEqual(["Theirs"]);
});
it("keeps habit ticks made on two devices on the same day", async () => {
  const [a, b] = await pair();
  a.model.setMark("h1", T, "done"); b.model.setMark("h2", T, "min");
  await a.go(); await b.go(); await a.go();
  for (const d of [a, b]) expect([d.model.markOf("h1", T), d.model.markOf("h2", T)]).toEqual(["done", "min"]);
});
it("doesn't duplicate a repeating task completed on both", async () => {
  const [a, b] = await pair();
  a.model.createTask(T, { title: "Daily", rule: { type: "daily" } }); await a.go(); await b.go();
  for (const d of [a, b]) { later(); d.model.setStatus(d.model.tasksOn(T)[0].id, "done"); }
  await a.go(); await b.go(); await a.go();
  for (const d of [a, b]) expect(d.model.tasksOn(T).map((t) => t.status)).toEqual(["done"]);
});
it("sends a change made while a sync is running", async () => {
  const [a, b] = await pair();
  a.add("One"); const running = a.go(); a.add("Two"); await running;
  expect(a.sync.pendingCount()).toBe(0);
  await b.go(); expect(b.titles()).toEqual(["One", "Two"]);
});
it("recovers when the server saved but the answer was lost", async () => {
  const [a, b] = await pair();
  a.add("One"); loseAnswer = true; expect(await a.go()).toBe(false);
  await a.go(); await b.go();
  expect(a.titles()).toEqual(["One"]); expect(b.titles()).toEqual(["One"]);
});
it("uploads a planner that existed before sync, in batches", async () => {
  const a = await device();
  for (let i = 0; i < 1200; i++) a.add("t" + i);
  await a.open(); await a.unlock();
  const b = await device(); await b.unlock();
  expect(b.titles()).toHaveLength(1200);
});
it("refills an empty replacement database from the device", async () => {
  const [a] = await pair(); a.add("One"); await a.go();
  await empty(db); await a.go();
  const b = await device(); await b.unlock();
  expect(b.titles()).toEqual(["One"]);
});
it("asks again when the session ends, keeping local changes", async () => {
  const [a] = await pair(); a.add("One");
  vi.stubEnv("APP_PASSCODE", "changed passcode"); await a.go();
  expect(a.sync.getSync().phase).toBe("locked"); expect(a.titles()).toEqual(["One"]);
  expect(await a.unlock("changed passcode")).toBe("ok"); await a.go();
  expect(a.sync.pendingCount()).toBe(0);
});
it("works without a database, as before", async () => {
  vi.stubEnv("DATABASE_URL", ""); const a = await device(); await a.open();
  expect(a.sync.getSync()).toMatchObject({ phase: "open", status: "off", missing: ["DATABASE_URL"] });
});
it("carries an erase to other devices", async () => {
  const [a, b] = await pair(); a.add("One"); await a.go(); await b.go();
  later(); a.store.eraseAll(); await a.go(); await b.go();
  expect(b.titles()).toEqual([]);
});
