import { add, today } from "./dates";
import * as m from "./model";
import { settings } from "./store";
import { act, announce, sparks, toast } from "./ui";
import type { Mark, Status, Task } from "./types";

/** One time of a several-times-a-day task. */
export function tickTime(t: Task, time: number, at?: { x: number; y: number }) {
  act(() => m.tick(t.id, time));
  if (at && m.taskById(t.id)?.status === "done") sparks(at.x, at.y);
}

/** Task and habit actions shared by clicks, drag and drop, and the keyboard. */
export function changeStatus(t: Task, status: Status, at?: { x: number; y: number }) {
  act(() => m.setStatus(t.id, status));
  if (status !== "done" || t.status === "done") return;
  if (at) sparks(at.x, at.y);
  const list = m.tasksOn(t.date), top = list.filter((x) => x.top);
  if (list.every((x) => x.status === "done") && list.length > 1) toast("That’s the whole board. Well done.", { win: true, undo: true });
  else if (t.top && top.length === 3 && top.every((x) => x.status === "done")) toast("All three that mattered are done.", { win: true, undo: true });
  announce(`${t.title}, done`);
}

const MILESTONES: Record<number, string> = {
  3: "Three in a row. It’s starting to stick.", 7: "Seven in a row. A full round.", 21: "Twenty-one in a row.",
  66: "Sixty-six. Around here, habits tend to feel automatic.", 100: "One hundred in a row.", 365: "Three hundred and sixty-five.",
};
export function markHabit(id: string, date: string, v: Mark | undefined, at?: { x: number; y: number }) {
  act(() => m.setMark(id, date, v));
  const b = m.activeHabits().find((x) => x.id === id);
  if (!b || !m.isHit(v)) return;
  if (at) sparks(at.x, at.y);
  const msg = date === today() && MILESTONES[m.streak(b).run];
  if (msg) toast(`${b.name}: ${msg}`, { win: true });
}
export function freezeHabit(id: string) {
  const T = today();
  if (m.markOf(id, T) === "freeze") return act(() => m.setMark(id, T), "Unfrozen");
  if (!m.freezesLeft(id, T)) return toast("Both freezes are used this month. One missed day won’t break the streak anyway.");
  act(() => m.setMark(id, T, "freeze"), "Frozen for today. Your streak is safe.");
}

/** Drop zones: a column, the Top 3 lane, a matrix quadrant, the schedule, or the next day. */
export function dropTask(id: string, zone: string, o: { before?: string; minutes?: number; visible: string[] }) {
  const t = m.taskById(id);
  if (!t) return;
  const day = m.tasksOn(t.date), lane = settings().top3;
  const siblings = () => o.visible.map((x) => m.taskById(x)).filter((x): x is Task => !!x).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));
  const place = () => m.reorder(id, siblings(), o.before);
  if (zone === "top") {
    if (!t.top && day.filter((x) => x.top).length >= 3) return toast("Top 3 is full. Move one out to make room.");
    act(() => { if (!t.top) m.setTask(id, { top: true }); place(); });
    return announce(`${t.title} moved to Top 3`);
  }
  if (zone === "todo" || zone === "doing" || zone === "done") {
    const el = document.querySelector(`[data-drop="${zone}"]`)?.getBoundingClientRect();
    // One undo step for the whole move.
    act(() => {
      if (lane && t.top) m.setTask(id, { top: undefined });
      place();
      if (zone !== t.status) changeStatus(m.taskById(id)!, zone, el && { x: el.x + el.width / 2, y: el.y + 40 });
    });
    return announce(`${t.title} moved to ${{ todo: "To do", doing: "In progress", done: "Done" }[zone]}`);
  }
  if (/^q[01]{2}$/.test(zone)) return act(() => { m.setTask(id, { urgent: zone[1] === "1", imp: zone[2] === "1" }); place(); });
  if (zone === "unsorted") return act(() => { m.setTask(id, { urgent: undefined, imp: undefined }); place(); });
  if ((zone === "time" || zone === "unsched") && t.times?.length) return toast("This one already has its own times.");
  if (zone === "time") return act(() => m.setTask(id, { at: o.minutes }));
  if (zone === "unsched") return act(() => { m.setTask(id, { at: unscheduled(t) }); place(); });
  if (zone === "tomorrow") {
    const next = add(t.date, 1);
    if (t.series && m.tasksOn(next).some((x) => x.series === t.series)) return toast("This one repeats the next day anyway.");
    act(() => m.setTask(id, { date: next, top: undefined }), "Moved to the next day");
  }
}
/** -1 marks "no time today" on a repeat whose series has a time. */
const unscheduled = (t: Task) => (t.series ? -1 : undefined);
