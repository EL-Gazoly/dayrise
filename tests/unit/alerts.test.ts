import { describe, expect, it } from "vitest";
import { alertsBetween, zoned } from "@/lib/alerts";
import type { Rec } from "@/lib/types";

const TZ = "Africa/Cairo", day = "2026-03-11";
const at = (h: number, m = 0, d = day) => zoned(d, h * 60 + m, TZ);
const task = (id: string, more = {}) => ({ id, k: "task", u: 1, date: day, status: "todo", title: id, ...more }) as unknown as Rec;
const ids = (recs: Rec[], from = at(0), to = at(23, 59)) => alertsBetween(recs, TZ, from, to).map((a) => a.id);

describe("zoned", () => {
  it("keeps the wall-clock time on both sides of a clock change", () => {
    expect(new Date(zoned("2026-03-07", 540, "America/New_York")).toISOString()).toBe("2026-03-07T14:00:00.000Z");
    expect(new Date(zoned("2026-03-09", 540, "America/New_York")).toISOString()).toBe("2026-03-09T13:00:00.000Z");
  });
});

describe("alertsBetween", () => {
  it("covers reminders, time blocks and the two daily nudges, in order", () => {
    const a = alertsBetween([task("call", { at: 600, remindAt: at(18) })], TZ, at(0), at(23, 59));
    expect(a.map((x) => [x.id, x.at])).toEqual([[`am:${day}`, at(8)], ["block:call", at(10)], ["remind:call", at(18)], [`pm:${day}`, at(20, 30)]]);
    expect(a[2]).toMatchObject({ title: "call", body: "Reminder" });
  });
  it("uses the chosen morning and evening times", () => {
    const s = { id: "settings", k: "settings", u: 1, morning: "06:15" } as unknown as Rec;
    expect(alertsBetween([s], TZ, at(0), at(23))[0].at).toBe(at(6, 15));
  });
  it("sends nothing for finished or deleted tasks, or a planned and reflected day", () => {
    const d = { id: "d_" + day, k: "day", u: 1, date: day, plan: { intent: "x" }, eve: { win: "y" } } as unknown as Rec;
    expect(ids([d, task("a", { status: "done", at: 600, remindAt: at(11) }), task("b", { del: 1, at: 600 })])).toEqual([]);
  });
  it("includes repeats, with one day's changes respected", () => {
    const s = { id: "s1", k: "series", u: 1, title: "Gym", at: 420, rules: [{ from: day, type: "daily" }] } as unknown as Rec;
    const next = "2026-03-12";
    expect(ids([s], at(7), at(7, 0, next))).toEqual([`block:o_s1_${day}`, `am:${day}`, `pm:${day}`, `block:o_s1_${next}`]);
    const gone = { id: `o_s1_${day}`, k: "task", u: 2, del: 1, series: "s1", date: day } as unknown as Rec;
    expect(ids([s, gone], at(7), at(7, 30))).toEqual([]);
  });
  it("only returns what falls in the window, and a reminder for any date", () => {
    expect(ids([task("later", { date: "2026-01-01", remindAt: at(12) })], at(12), at(12))).toEqual(["remind:later"]);
  });
});
