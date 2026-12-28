import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertsBetween, zoned } from "@/lib/alerts";
import { all, applySync, merge, records, adoptMeta, reset, restartSync, syncPoint } from "@/lib/store";
import * as m from "@/lib/model";
import { dropTask } from "@/lib/actions";

const T = "2026-03-11", TZ = "Africa/Cairo", next = "2026-03-12";
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 2, 11, 10)); reset(); });
afterEach(() => vi.useRealTimers());
const pill = () => m.createTask(T, { title: "pill", times: [480, 840, 1200], at: 600, rule: { type: "daily" } });
const day = (d = T) => m.tasksOn(d)[0];
const alerts = () => alertsBetween([...records("task"), ...all("series")], TZ, zoned(T, 0, TZ), zoned(T, 1439, TZ)).filter((a) => !/^(am|pm):/.test(a.id)).map((a) => [a.id.split(":")[0], a.at]);

describe("several times a day", () => {
  it("is done only once every time is ticked, and each day starts fresh", () => {
    const id = pill();
    m.tick(id, 480); m.tick(id, 840);
    expect([day().status, day().ticks]).toEqual(["doing", [480, 840]]);
    m.tick(id, 1200);
    expect(day().status).toBe("done");
    expect([day(next).status, day(next).ticks]).toEqual(["todo", undefined]);
    m.tick(id, 840);
    expect([day().status, day().ticks]).toEqual(["doing", [480, 1200]]);
  });
  it("ticks or clears them all with the task's own checkbox", () => {
    const id = pill();
    m.setStatus(id, "done");
    expect(day().ticks).toEqual([480, 840, 1200]);
    m.setStatus(id, "todo");
    expect(day().ticks).toBeUndefined();
  });
  it("alerts at each time still to do, instead of the time block", () => {
    const id = pill();
    expect(alerts()).toEqual([["dose", zoned(T, 480, TZ)], ["dose", zoned(T, 840, TZ)], ["dose", zoned(T, 1200, TZ)]]);
    m.tick(id, 840);
    expect(alerts().map((a) => a[1])).toEqual([zoned(T, 480, TZ), zoned(T, 1200, TZ)]);
    m.setStatus(id, "done");
    expect(alerts()).toEqual([]);
  });
  it("accepts only sensible times from a file or another device", () => {
    merge([{ id: "a", k: "task", u: 9e15, date: T, title: "x", status: "todo", times: [1200, "480", 480, -1, 1440, "no"], ticks: "?" }]);
    expect([day().times, day().ticks]).toEqual([[480, 1200], undefined]);
  });
  it("starts a moved task over", () => {
    const id = m.createTask("2026-03-10", { title: "one-off", times: [480, 900] });
    m.tick(id, 480);
    m.rollOver(m.tasksOn("2026-03-10"));
    expect(m.taskById(id)).toMatchObject({ date: T, times: [480, 900] });
    expect(m.taskById(id)?.ticks).toBeUndefined();
  });
});

describe("changing the times or the day", () => {
  const change = (id: string, times: number[]) => { const b = m.taskById(id)!; m.setTask(id, { times }); m.retime(id, b); };
  it("reopens a finished task when a time is added", () => {
    const id = m.createTask(T, { title: "p", times: [480] });
    m.tick(id, 480); change(id, [480, 1200]);
    expect(m.taskById(id)).toMatchObject({ status: "doing", ticks: [480] });
  });
  it("finishes it when the only time left to do is removed", () => {
    const id = m.createTask(T, { title: "p", times: [480, 1200] });
    m.tick(id, 480); change(id, [480]);
    expect(m.taskById(id)?.status).toBe("done");
  });
  it("keeps the tick on a time that is corrected", () => {
    const id = m.createTask(T, { title: "p", times: [480, 1200] });
    m.tick(id, 480); change(id, [510, 1200]);
    expect(m.taskById(id)?.ticks).toEqual([510]);
  });
  it("clears the ticks when the task moves to another day", () => {
    const id = m.createTask(T, { title: "p", times: [480, 1200] });
    m.tick(id, 480); m.setTask(id, { date: next });
    expect(m.taskById(id)?.ticks).toBeUndefined();
  });
});

describe("after an app update", () => {
  it("fetches everything again, because the older app may have dropped what it did not know", () => {
    const saved = (v?: number) => ({ app: "dayrise", recs: [], sync: { epoch: "e", cursor: 7, acked: {}, ...(v ? { v } : {}) } });
    adoptMeta(saved().sync); expect(syncPoint()).toEqual({ epoch: "e", cursor: 0 });
    reset(); restartSync("e"); applySync({ epoch: "e", cursor: 7, records: [], sent: [] });
    expect(syncPoint().cursor).toBe(7);
  });
});

describe("time blocks", () => {
  it("refuses a task that already has several times", () => {
    const id = m.createTask(T, { title: "p", times: [480] });
    dropTask(id, "time", { minutes: 600, visible: [] });
    expect(m.taskById(id)?.at).toBeUndefined();
  });
});

describe("moves by itself", () => {
  it("to In progress with the first tick, Done with the last, and back again", () => {
    const id = pill(), s = () => m.taskById(id)!.status;
    m.tick(id, 480); expect(s()).toBe("doing");
    m.tick(id, 840); m.tick(id, 1200); expect(s()).toBe("done");
    m.tick(id, 840); expect(s()).toBe("doing");
    m.tick(id, 480); m.tick(id, 1200); expect(s()).toBe("todo");
  });
  it("back to To do when it goes to another day", () => {
    const id = m.createTask("2026-03-10", { title: "p", times: [480, 900] });
    m.tick(id, 480); m.rollOver(m.tasksOn("2026-03-10")); expect(m.taskById(id)?.status).toBe("todo");
    m.tick(id, 480); m.setTask(id, { date: next }); expect(m.taskById(id)?.status).toBe("todo");
  });
});
