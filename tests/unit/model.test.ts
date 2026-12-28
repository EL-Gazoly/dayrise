import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { add, today } from "@/lib/dates";
import { all, eraseAll, get, importJSON, merge, put, reset, serialize, transact, undo } from "@/lib/store";
import * as m from "@/lib/model";

// Wednesday
const T = "2026-03-11";
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 2, 11, 10)); reset(); });
afterEach(() => { vi.useRealTimers(); });
const titles = (d: string) => m.tasksOn(d).map((t) => t.title);

describe("repeating tasks", () => {
  it("expands each rule on the right days and never before it starts", () => {
    m.createTask(T, { title: "d", rule: { type: "daily" } });
    m.createTask(T, { title: "w", rule: { type: "weekdays" } });
    m.createTask(T, { title: "k", rule: { type: "weekly", days: [3] } });
    m.createTask(T, { title: "c", rule: { type: "custom", days: [0, 6] } });
    expect(titles(add(T, -1))).toEqual([]);
    expect(titles(T).sort()).toEqual(["d", "k", "w"]);
    expect(titles("2026-03-14").sort()).toEqual(["c", "d"]);
    expect(titles("2026-03-18").sort()).toEqual(["d", "k", "w"]);
  });
  it("tracks completion per day and never duplicates", () => {
    const id = m.createTask(T, { title: "a", rule: { type: "daily" } });
    for (let i = 0; i < 5; i++) { m.tasksOn(T); m.setStatus(id, i % 2 ? "todo" : "done"); }
    merge(JSON.parse(serialize()).recs);
    expect(m.tasksOn(T)).toHaveLength(1);
    expect(m.tasksOn(T)[0].status).toBe("done");
    expect(m.tasksOn(add(T, 1))[0].status).toBe("todo");
  });
  it("keeps the old schedule on past days when the rule changes", () => {
    m.createTask("2026-03-02", { title: "a", rule: { type: "daily" } });
    const t = m.tasksOn(T)[0];
    m.editSeries(t, { title: "b" }, { type: "weekly", days: [3] });
    expect(titles("2026-03-10")).toHaveLength(1);
    expect(titles("2026-03-12")).toEqual([]);
    expect(titles("2026-03-18")).toEqual(["b"]);
  });
  it("deletes one day or all later days", () => {
    m.createTask("2026-03-09", { title: "a", rule: { type: "daily" } });
    m.deleteForDay(m.tasksOn(T)[0]);
    expect(titles(T)).toEqual([]);
    expect(titles("2026-03-12")).toEqual(["a"]);
    m.stopSeries(m.tasksOn("2026-03-12")[0]);
    expect(titles("2026-03-12")).toEqual([]);
    expect(titles("2026-03-10")).toEqual(["a"]);
  });
  it("can be moved to another day without reappearing on the first", () => {
    const id = m.createTask(T, { title: "a", rule: { type: "weekly", days: [3] } });
    m.setTask(id, { date: "2026-03-12" });
    expect(titles(T)).toEqual([]);
    expect(titles("2026-03-12")).toEqual(["a"]);
  });
  it("turning a repeat off keeps that day's copy", () => {
    m.createTask("2026-03-09", { title: "a", rule: { type: "daily" } });
    m.editSeries(m.tasksOn(T)[0], { title: "once" });
    expect(titles(T)).toEqual(["once"]);
    expect(titles("2026-03-12")).toEqual([]);
    expect(titles("2026-03-10")).toEqual(["a"]);
  });
  it("undo returns an untouched repeat to its generated state", () => {
    const id = m.createTask(T, { title: "a", rule: { type: "daily" } });
    transact(() => m.setStatus(id, "done"));
    undo();
    expect(m.tasksOn(T)).toMatchObject([{ title: "a", status: "todo" }]);
  });
});

describe("rollover", () => {
  it("moves one-off tasks once and leaves daily repeats behind", () => {
    const y = add(T, -1);
    m.createTask(y, { title: "one" });
    m.createTask(y, { title: "daily", rule: { type: "daily" } });
    m.createTask(y, { title: "tuesdays", rule: { type: "weekly", days: [2] } });
    m.createTask(y, { title: "finished", status: "done" });
    expect(m.leftovers().map((t) => t.title).sort()).toEqual(["one", "tuesdays"]);
    m.rollOver(m.leftovers());
    expect(titles(T).sort()).toEqual(["daily", "one", "tuesdays"]);
    expect(m.leftovers()).toEqual([]);
  });
});

describe("ordering", () => {
  it("drops a task exactly where asked, even after many moves", () => {
    const ids = ["a", "b", "c"].map((title, i) => { const id = m.createTask(T, { title }); m.setTask(id, { ord: i }); return id; });
    for (let i = 0; i < 80; i++) m.reorder(ids[i % 2 ? 0 : 2], m.tasksOn(T), ids[1]);
    m.reorder(ids[2], m.tasksOn(T), ids[0]);
    expect(titles(T)[titles(T).indexOf("a") - 1]).toBe("c");
    m.reorder(ids[2], m.tasksOn(T));
    expect(titles(T).at(-1)).toBe("c");
  });
});

describe("habits", () => {
  const habit = (days = [0, 1, 2, 3, 4, 5, 6]) => put("habit", "h1", { name: "Read", days, start: "2026-03-01" });
  it("survives one miss, ends after two, and today never counts against you", () => {
    const b = habit();
    for (const d of ["2026-03-06", "2026-03-07", "2026-03-09"]) m.setMark("h1", d, "done");
    expect(m.streak(b)).toEqual({ run: 3, best: 3, grace: true });
    m.setMark("h1", "2026-03-10", "freeze");
    expect(m.streak(b)).toEqual({ run: 3, best: 3, grace: false });
    m.setMark("h1", "2026-03-10"); m.setMark("h1", "2026-03-09");
    expect(m.streak(b).run).toBe(0);
  });
  it("ignores days the habit is not due", () => {
    const b = habit([1]);
    m.setMark("h1", "2026-03-02", "done"); m.setMark("h1", "2026-03-09", "min");
    expect(m.streak(b).run).toBe(2);
  });
});

describe("goals", () => {
  it("averages milestones, tasks and routines", () => {
    const g = put("goal", "g1", { title: "G", format: "smart", start: T });
    expect(m.goalProgress(g).p).toBe(0);
    put("ms", "a", { goal: "g1", title: "A", done: T }); put("ms", "b", { goal: "g1", title: "B", target: 10, current: 5 });
    expect(m.goalProgress(g).p).toBeCloseTo(0.75);
    m.createTask(T, { title: "t", goal: "g1" });
    expect(m.goalProgress(g).p).toBeCloseTo(0.375);
  });
  it("handles targets that go down", () => {
    const g = put("goal", "g1", { title: "G", format: "smart", start: T, from: 90, target: 80, current: 85 });
    expect(m.goalProgress(g).p).toBe(0.5);
  });
});

describe("data", () => {
  it("round-trips an export, and replace restores even after erasing", () => {
    m.createTask(T, { title: "a", rule: { type: "daily" } });
    const file = serialize();
    eraseAll(); expect(titles(T)).toEqual([]);
    importJSON(file, "replace"); expect(titles(T)).toEqual(["a"]);
  });
  it("rejects foreign files and drops broken records", () => {
    expect(() => importJSON("{}", "merge")).toThrow();
    const recs = [{ id: "x", k: "task", date: "nope" }, { id: "<b>", k: "task", date: T }, { id: "s", k: "series", title: "s", rules: [] }, { id: "ok", k: "task", date: T, status: "??", title: 5, subs: "no" }];
    expect(importJSON(JSON.stringify({ app: "dayrise", recs }), "merge")).toBe(1);
    expect(get("task", "ok")).toMatchObject({ status: "todo", title: "5" });
    expect(all("task")).toHaveLength(1);
  });
});

it("parses quick entry", () => {
  put("area", "a1", { name: "Home", color: 0 });
  expect(m.parseQuick("Call Sam 15m @2:30pm !! #home every weekday")).toEqual({ title: "Call Sam", est: 15, at: 870, pri: 2, area: "a1", rule: { type: "weekdays" } });
  expect(m.parseQuick("Review every document")).toEqual({ title: "Review every document" });
  expect(today()).toBe(T);
});

describe("every few days", () => {
  it("counts from the day it started, across months", () => {
    m.createTask("2026-02-27", { title: "a", rule: { type: "every", every: 2 } });
    expect(["2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02", "2026-03-03"].map((d) => titles(d).length)).toEqual([0, 1, 0, 1, 0, 1]);
  });
  it("starts counting again when the gap changes, and keeps its count otherwise", () => {
    const id = m.createTask(T, { title: "a", rule: { type: "every", every: 2 } });
    m.editSeries(m.tasksOn(add(T, 2))[0], { title: "b" }, { type: "every", every: 2 });
    expect(titles(add(T, 4))).toEqual(["b"]);
    m.editSeries(m.tasksOn(add(T, 2))[0], { title: "b" }, { type: "every", every: 3 });
    expect([4, 5].map((n) => titles(add(T, n)).length)).toEqual([0, 1]);
    expect(m.taskById(id)).toBeDefined();
  });
  it("survives a sync, with a sensible gap", () => {
    const s = (every: unknown) => ({ id: "s", k: "series", u: 9e15, title: "x", rules: [{ from: T, type: "every", every }] });
    merge([s(3)]);
    expect(m.tasksOn(add(T, 3))).toHaveLength(1);
    reset(); merge([s(0)]);
    expect(m.tasksOn(add(T, 1))).toHaveLength(0);
    expect(m.tasksOn(add(T, 2))).toHaveLength(1);
  });
  it("can be typed in quick add", () => {
    expect(m.parseQuick("Water plants every 3 days")).toEqual({ title: "Water plants", rule: { type: "every", every: 3 } });
    expect(m.parseQuick("Stretch every other day")).toEqual({ title: "Stretch", rule: { type: "every", every: 2 } });
  });
});
