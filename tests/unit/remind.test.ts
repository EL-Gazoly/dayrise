import { beforeEach, describe, expect, it } from "vitest";
import { reset } from "@/lib/store";
import * as m from "@/lib/model";

beforeEach(() => reset());
describe("createTask with a reminder", () => {
  it("keeps it on a one-off task", () => {
    const id = m.createTask("2026-03-11", { title: "a", remindAt: 123 });
    expect(m.taskById(id)?.remindAt).toBe(123);
  });
  it("puts it on that day's copy of a repeat only", () => {
    const id = m.createTask("2026-03-11", { title: "a", remindAt: 123, rule: { type: "daily" } });
    expect(m.taskById(id)?.remindAt).toBe(123);
    expect(m.tasksOn("2026-03-12")[0].remindAt).toBeUndefined();
  });
});

describe("a reminder on a repeat that does not fall on the chosen date", () => {
  it("goes to the first day it does", () => {
    // 2026-03-14 is a Saturday.
    m.createTask("2026-03-14", { title: "a", remindAt: 123, rule: { type: "weekdays" } });
    expect(m.tasksOn("2026-03-16")[0].remindAt).toBe(123);
    expect(m.tasksOn("2026-03-17")[0].remindAt).toBeUndefined();
  });
});
