import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { put, remove, reset } from "@/lib/store";
import * as m from "@/lib/model";

// Wednesday; the week starts on Monday the 9th.
const W = "2026-03-09", T = "2026-03-11";
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 2, 11, 10)); reset(); put("area", "w", { name: "Work", color: 0, ord: 1 }); put("area", "s", { name: "Study", color: 1, ord: 2 }); });
afterEach(() => vi.useRealTimers());
const focus = (date: string, f: Record<string, number>) => put("day", "d_" + date, { date, focus: f });
const got = () => m.whatIDid(W).map((g) => [g.area?.name ?? "None", g.done, g.minutes, g.items.map((i) => `${i.date.slice(8)} ${i.title}${i.done ? "" : " (worked on)"} ${i.minutes}`)]);

describe("what you did in a week", () => {
  it("counts finished tasks and focus time per profile, in profile order", () => {
    const a = m.createTask(W, { title: "report", area: "w", status: "done" });
    m.createTask(T, { title: "read", area: "s", status: "done" });
    m.createTask(T, { title: "errand", status: "done" });
    m.createTask(T, { title: "untouched", area: "w" });
    m.createTask("2026-03-16", { title: "next week", area: "w", status: "done" });
    focus(W, { [a]: 50 });
    expect(got()).toEqual([["Work", 1, 50, ["09 report 50"]], ["Study", 1, 0, ["11 read 0"]], ["None", 1, 0, ["11 errand 0"]]]);
  });
  it("lists time on an unfinished task, and on an earlier day of a moved one, as worked on", () => {
    const a = m.createTask(T, { title: "essay", area: "s", status: "done" });
    const b = m.createTask(T, { title: "bug", area: "w" });
    focus(W, { [a]: 25 }); focus(T, { [b]: 10 });
    expect(got()).toEqual([["Work", 0, 10, ["11 bug (worked on) 10"]], ["Study", 1, 25, ["09 essay (worked on) 25", "11 essay 0"]]]);
  });
  it("puts free rounds, deleted tasks and deleted profiles under None, and follows a task that changes profile", () => {
    const a = m.createTask(T, { title: "a", area: "w", status: "done" }), b = m.createTask(T, { title: "b", area: "s" });
    focus(T, { free: 5, [b]: 15 });
    remove(b); remove("w"); 
    expect(got()).toEqual([["None", 1, 20, ["11 a 0", "11 Focus without a task (worked on) 5", "11 Deleted task (worked on) 15"]]]);
    m.setTask(a, { area: "s" });
    expect(got().map((g) => [g[0], g[1]])).toEqual([["Study", 1], ["None", 0]]);
  });
  it("covers each day's copy of a repeat", () => {
    const id = m.createTask(W, { title: "gym", area: "w", rule: { type: "daily" }, status: "done" });
    m.setStatus(m.tasksOn(T)[0].id, "done");
    focus(W, { [id]: 30 });
    expect(got()).toEqual([["Work", 2, 30, ["09 gym 30", "11 gym 0"]]]);
  });
});

describe("a task that becomes a repeat", () => {
  it("keeps the time already logged on it", () => {
    const a = m.createTask(T, { title: "gym", area: "w" });
    focus(W, { [a]: 20, free: 5 }); focus(T, { [a]: 25 });
    m.moveFocus(a, "new");
    expect([m.dayOf(W).focus, m.dayOf(T).focus]).toEqual([{ new: 20, free: 5 }, { new: 25 }]);
  });
});
