import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/server/db";
import { BadRequest, parseRequest, sync } from "@/lib/server/sync";
import type { SyncResponse } from "@/lib/protocol";
import { empty, openDb, realServer, task } from "./helpers";

let db: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => { db = await openDb(); });
afterAll(() => db.end());
beforeEach(() => empty(db));

type Ok = Extract<SyncResponse, { records: unknown[] }>;
const call = async (changes: unknown[], cursor = 0, epoch: string | null = null, user = "owner", on: Db = db) =>
  (await sync(on, user, { epoch, cursor, changes: changes as never })) as Ok;
const titles = (r: Ok) => r.records.map((x) => (x as unknown as { title: string }).title);

describe("newest version wins", () => {
  it("keeps the newer change, whichever arrives first, and hands it to the loser", async () => {
    await call([task("a", "newer", 200)]);
    const late = await call([task("a", "older", 100)]);
    expect(titles(late)).toEqual(["newer"]);
    await call([task("a", "newest", 300)]);
    expect(titles(await call([]))).toEqual(["newest"]);
  });
  it("keeps the first of two versions with the same time", async () => {
    await call([task("a", "first", 100)]);
    expect(titles(await call([task("a", "second", 100)]))).toEqual(["first"]);
  });
  it("lets a newer deletion win and an older one lose", async () => {
    await call([task("a", "x", 100), task("b", "y", 100)]);
    await call([task("a", "x", 200, { del: 1 }), task("b", "y", 50, { del: 1 })]);
    const r = await call([]);
    expect(Object.fromEntries(r.records.map((x) => [x.id, x.del]))).toEqual({ a: 1, b: undefined });
  });
  it("uses the newest when one request repeats a record", async () => {
    await call([task("a", "new", 200), task("a", "old", 100)]);
    expect(titles(await call([]))).toEqual(["new"]);
  });
});

describe("cursor", () => {
  it("sends each change once and doesn't echo the device's own", async () => {
    const one = await call([task("a", "x", 1)]);
    expect(one.records).toEqual([]);
    expect(titles(await call([]))).toEqual(["x"]);
    expect((await call([], one.cursor, one.epoch)).records).toEqual([]);
    await call([task("b", "y", 1)]);
    expect(titles(await call([], one.cursor, one.epoch))).toEqual(["y"]);
  });
  it("is safe to repeat a request whose answer was lost", async () => {
    await call([task("a", "x", 1)]);
    const again = await call([task("a", "x", 1)]);
    expect(titles(again)).toEqual(["x"]);
    expect((await db.query("select * from records")).rows).toHaveLength(1);
  });
  it("pages through a large history without gaps", async () => {
    for (let p = 0; p < 5; p++) await call(Array.from({ length: 500 }, (_, i) => task(`t${p}_${i}`, "x", 1)));
    const ids = new Set<string>(); let cursor = 0, pages = 0;
    for (let more = true; more; pages++) { const r = await call([], cursor); r.records.forEach((x) => ids.add(x.id)); cursor = r.cursor; more = r.more; }
    expect([ids.size, pages]).toEqual([2500, 3]);
  });
  it("limits a page by size as well", async () => {
    const big = "x".repeat(200_000);
    for (let i = 0; i < 20; i++) await call([task("n" + i, "t", 1, { notes: big })]);
    const r = await call([]);
    expect(r.more).toBe(true);
    // clean() may shorten notes; whatever was stored must still fit Vercel's 4.5 MB
    expect(JSON.stringify(r).length).toBeLessThan(4_500_000);
  });
  it("returns a version that replaced the device's own in the middle of its request", async () => {
    // Another device writes between this request's save and its read.
    let hit = false;
    const between: Db = { query: async (t, p) => {
      if (!hit && t.includes("with page")) { hit = true; await call([task("a", "theirs", 200)]); }
      return db.query(t, p) as never;
    } };
    const r = await call([task("a", "mine", 100)], 0, null, "owner", between);
    expect(hit).toBe(true);
    expect(titles(r)).toEqual(["theirs"]);
  });
  it.runIf(realServer)("misses nothing while many devices write at once", async () => {
    const reader = { ids: new Set<string>(), cursor: 0 };
    let writing = true;
    const read = async () => { const r = await call([], reader.cursor); r.records.forEach((x) => reader.ids.add(x.id)); reader.cursor = r.cursor; return r.more; };
    const reading = (async () => { while (writing) await read(); })();
    await Promise.all(Array.from({ length: 8 }, async (_, d) => { for (let i = 0; i < 40; i++) await call([task(`d${d}_${i}`, "x", 1), task("shared", `d${d}`, d * 1000 + i)]); }));
    writing = false; await reading; while (await read());
    expect(reader.ids.size).toBe(321);
    expect((await db.query<{ updated: string }>("select updated from records where id = 'shared'")).rows[0].updated.toString()).toBe("7039");
  });
});

describe("safety", () => {
  it("keeps users apart, even with the same record id", async () => {
    await call([task("a", "mine", 1)], 0, null, "owner");
    await call([task("a", "theirs", 2)], 0, null, "someone");
    expect(titles(await call([], 0, null, "owner"))).toEqual(["mine"]);
    expect(titles(await call([], 0, null, "someone"))).toEqual(["theirs"]);
  });
  it("asks the device to start over when the database was replaced or rolled back", async () => {
    const { epoch } = await call([task("a", "x", 1)]);
    expect(await call([], 99, epoch)).toEqual({ reset: true, epoch });
    expect(await call([task("b", "y", 1)], 0, "00000000-0000-0000-0000-000000000000")).toEqual({ reset: true, epoch });
    expect((await db.query("select * from records")).rows).toHaveLength(1);
  });
  it("refuses bad records without holding up good ones", async () => {
    const r = await call([{ id: "bad", k: "nonsense", u: 1 }, task("ok", "x", 1), null]);
    expect(r.rejected).toEqual(["bad"]);
    expect(titles(await call([]))).toEqual(["x"]);
  });
  it("stores text Postgres can't hold as is", async () => {
    await call([task("a", "a\0b \ud83d", 1), task("b", "it's; drop table records;-- 😀 \\u0000", 1)]);
    expect(titles(await call([]))).toEqual(["ab \ufffd", "it's; drop table records;-- 😀 \\u0000"]);
  });
  it("rejects malformed requests", () => {
    for (const x of [null, 1, {}, { changes: [], cursor: -1, epoch: null }, { changes: [], cursor: 0.5, epoch: null }, { changes: [], cursor: 0 }, { changes: Array(501).fill({}), cursor: 0, epoch: null }])
      expect(() => parseRequest(x)).toThrow(BadRequest);
  });
});
