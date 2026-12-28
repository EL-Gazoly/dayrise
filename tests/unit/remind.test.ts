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
