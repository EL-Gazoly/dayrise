import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertsBetween, zoned } from "@/lib/alerts";
import { findUrls } from "@/lib/links";
import { all, merge, put, records, reset } from "@/lib/store";
import * as m from "@/lib/model";

const T = "2026-03-11", TZ = "Africa/Cairo";
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 2, 11, 10)); reset(); });
afterEach(() => vi.useRealTimers());
const alerts = (from = T, to = from) => alertsBetween((["task", "series", "habit", "mark", "goal", "ms", "day"] as const).flatMap((k) => [...records(k)]), TZ, zoned(from, 0, TZ), zoned(to, 1439, TZ))
  .filter((a) => !/^(am|pm):/.test(a.id)).map((a) => [a.id.split(":")[0], a.at, a.title]);
const on = (dates: string[]) => dates.map((d) => m.tasksOn(d).length);

describe("a reminder on a repeating task", () => {
  it("comes every time it repeats, unless that day is done or has its own time", () => {
    const id = m.createTask(T, { title: "gym", bell: 1080, rule: { type: "daily" } });
    expect(alerts(T, "2026-03-13")).toEqual([T, "2026-03-12", "2026-03-13"].map((d) => ["bell", zoned(d, 1080, TZ), "gym"]));
    m.setStatus(id, "done"); m.setTask(m.tasksOn("2026-03-12")[0].id, { bell: -1 });
    expect(alerts(T, "2026-03-13")).toEqual([["bell", zoned("2026-03-13", 1080, TZ), "gym"]]);
    expect(m.tasksOn("2026-03-12")[0].bell).toBeUndefined();
  });
  it("does not double up with a time block at the same minute", () => {
    m.createTask(T, { title: "gym", bell: 600, at: 600, rule: { type: "daily" } });
    expect(alerts()).toHaveLength(1);
  });
  it("on a single task moves with it when it was for that day", () => {
    const id = m.createTask(T, { title: "a", remindAt: new Date(2026, 2, 11, 18).getTime() });
    m.setTask(id, { date: "2026-03-12" });
    expect(m.taskById(id)?.remindAt).toBe(new Date(2026, 2, 12, 18).getTime());
  });
});

describe("more ways to repeat", () => {
  it("monthly and yearly keep to the last day of shorter months", () => {
    m.createTask("2026-01-31", { title: "rent", rule: { type: "monthly" } });
    expect(on(["2026-02-27", "2026-02-28", "2026-03-30", "2026-03-31", "2026-04-30"])).toEqual([0, 1, 0, 1, 1]);
    reset(); m.createTask("2024-02-29", { title: "birthday", rule: { type: "yearly" } });
    expect(on(["2025-02-28", "2026-02-28", "2028-02-28", "2028-02-29", "2026-03-29"])).toEqual([1, 1, 0, 1, 0]);
  });
  it("can end on a day, and the end can be changed or taken away", () => {
    m.createTask(T, { title: "antibiotic", rule: { type: "daily" }, end: "2026-03-13" });
    expect(on(["2026-03-13", "2026-03-14"])).toEqual([1, 0]);
    m.editSeries(m.tasksOn(T)[0], { title: "antibiotic" }, { type: "daily" });
    expect(all("series")[0].end).toBe("2026-03-13");
    m.setStatus(m.tasksOn("2026-03-13")[0].id, "doing");
    m.editSeries(m.tasksOn(T)[0], { title: "antibiotic" }, { type: "daily" }, "2026-03-12");
    expect(on(["2026-03-12", "2026-03-13"])).toEqual([1, 0]);
    m.editSeries(m.tasksOn(T)[0], { title: "antibiotic" }, { type: "daily" }, null);
    expect(on(["2026-03-14"])).toEqual([1]);
  });
  it("survive a sync", () => {
    merge([{ id: "s", k: "series", u: 9e15, title: "x", bell: "600", rules: [{ from: T, type: "monthly" }] }]);
    expect(m.tasksOn("2026-04-11")[0]).toMatchObject({ bell: 600 });
  });
  it("can be typed, and so can several times", () => {
    expect(m.parseQuick("Rent every month")).toEqual({ title: "Rent", rule: { type: "monthly" } });
    expect(m.parseQuick("Bins every 2 weeks")).toEqual({ title: "Bins", rule: { type: "every", every: 14 } });
    expect(m.parseQuick("Pill @20 @8 @2pm every day")).toEqual({ title: "Pill", times: [480, 840, 1200], rule: { type: "daily" } });
  });
});

describe("alerts for habits and deadlines", () => {
  it("a habit alerts at its time on its days until it is marked", () => {
    put("habit", "h", { name: "Read", start: T, days: [3], bell: 1260 });
    expect(alerts(T, "2026-03-12")).toEqual([["habit", zoned(T, 1260, TZ), "Read"]]);
    m.setMark("h", T, "min");
    expect(alerts()).toEqual([]);
  });
  it("a goal or milestone alerts on the morning it is due, unless finished", () => {
    put("goal", "g", { title: "Ship", format: "smart", start: "2026-01-01", deadline: T });
    put("ms", "x", { goal: "g", title: "Beta", due: T }); put("ms", "y", { goal: "g", title: "Alpha", due: T, done: T });
    expect(alerts()).toEqual([["due", zoned(T, 480, TZ), "Ship"], ["due", zoned(T, 480, TZ), "Beta"]]);
  });
});

describe("editing repeats keeps what you did", () => {
  const W = { type: "weekly" as const, days: [3] }, D = { type: "daily" as const };
  it("saving a repeat with an end keeps a day that was moved", () => {
    m.createTask(T, { title: "a", rule: W, end: "2026-06-01" });
    m.setTask(m.tasksOn("2026-03-18")[0].id, { date: "2026-03-19" });
    m.editSeries(m.tasksOn(T)[0], { title: "b" }, W, "2026-06-01");
    expect(on(["2026-03-18", "2026-03-19"])).toEqual([0, 1]);
  });
  it("shortening and then extending brings the days back", () => {
    m.createTask(T, { title: "a", rule: D });
    m.setTask(m.tasksOn("2026-03-14")[0].id, { ord: 5 });
    m.editSeries(m.tasksOn(T)[0], { title: "a" }, D, "2026-03-12");
    expect(on(["2026-03-14"])).toEqual([0]);
    m.editSeries(m.tasksOn(T)[0], { title: "a" }, D, null);
    expect(on(["2026-03-14"])).toEqual([1]);
  });
  it("a repeat turned off leaves a plain task, with nothing showing through", () => {
    m.createTask(T, { title: "a", notes: "n", bell: 600, rule: D });
    m.editSeries(m.tasksOn(T)[0], { title: "a" });
    const [t] = m.tasksOn(T);
    expect([t.series, t.repeat, t.notes, t.bell]).toEqual([undefined, undefined, undefined, undefined]);
    expect(on([T, "2026-03-12"])).toEqual([1, 0]); expect(alerts()).toEqual([]);
  });
  it("a monthly repeat moved to another day stays on that day", () => {
    m.createTask("2026-03-01", { title: "rent", rule: { type: "monthly" } });
    const t = m.tasksOn("2026-03-01")[0];
    m.setTask(t.id, { date: "2026-03-05" }); m.restart(t.series!, t.date, "2026-03-05");
    expect(on(["2026-03-01", "2026-03-05", "2026-04-01", "2026-04-05"])).toEqual([0, 1, 0, 1]);
    m.createTask("2026-05-01", { title: "x", rule: { type: "every", every: 2 } });
    const x = m.tasksOn("2026-05-01")[0];
    m.setTask(x.id, { date: "2026-05-04" }); m.restart(x.series!, x.date, "2026-05-04");
    expect(on(["2026-05-01", "2026-05-03", "2026-05-04", "2026-05-06"])).toEqual([0, 0, 1, 1]);
  });
  it("a finished course completes its goal, and a stopped one does not", () => {
    const g = put("goal", "g", { title: "Heal", format: "smart", start: T });
    m.createTask(T, { title: "pill", goal: "g", rule: D, end: "2026-03-12" });
    m.setStatus(m.tasksOn(T)[0].id, "done"); expect(m.goalProgress(g).p).toBe(0.5);
    m.setStatus(m.tasksOn("2026-03-12")[0].id, "done"); expect(m.goalProgress(g).p).toBe(1);
    reset(); const h = put("goal", "g", { title: "Run", format: "smart", start: T });
    m.createTask(T, { title: "run", goal: "g", rule: D }); m.setStatus(m.tasksOn(T)[0].id, "done");
    m.stopSeries(m.tasksOn("2026-03-12")[0]); expect(m.goalProgress(h).p).toBeLessThan(0.1);
  });
  it("quick add takes the parts in any order", () => {
    expect(m.parseQuick("Pill every day @8 @20 10m")).toEqual({ title: "Pill", times: [480, 1200], est: 10, rule: { type: "daily" } });
    expect(m.parseQuick("Bins every week #home")).toEqual({ title: "Bins", tag: "home", rule: { type: "every", every: 7 } });
  });
  it("links end before Arabic punctuation", () => {
    expect(findUrls("https://x.com/a، https://y.com؟ https://z.com/b…")).toEqual(["https://x.com/a", "https://y.com", "https://z.com/b"]);
  });
});
