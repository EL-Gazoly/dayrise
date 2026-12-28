/* When to alert, and with what words. Used by the open app and by the server, so both agree. */
import { add, dow, fromHM, type DateKey } from "./dates";
import { shortText } from "./links";
import { occId, occurs } from "./repeat";
import type { Day, Goal, Habit, Milestone, Rec, Series, Settings, TaskRec } from "./types";

export const MORNING = "08:00", EVENING = "20:30";
export type Alert = { id: string; at: number; title: string; body: string };

function wall(ms: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, utc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) };
}
/** The moment a clock in `tz` shows this date and minute. */
export function zoned(date: DateKey, minutes: number, tz: string) {
  const [y, m, d] = date.split("-").map(Number), want = Date.UTC(y, m - 1, d, 0, minutes);
  const guess = want - (wall(want, tz).utc - want);
  return guess - (wall(guess, tz).utc - want);
}

type Full = TaskRec & { title?: string; at?: number };
const name = (s?: string) => shortText(s || "Untitled");

export function alertsBetween(recs: Rec[], tz: string, from: number, to: number): Alert[] {
  const stored = new Map<string, TaskRec>(), series = new Map<string, Series>(), days = new Map<DateKey, Day>(), habits: Habit[] = [], marked = new Set<string>(), goals: Goal[] = [], steps: Milestone[] = [];
  let cfg: Partial<Settings> = {};
  for (const r of recs) {
    if (r.void) continue;
    if (r.k === "task") stored.set(r.id, r); // deleted copies too: they stop a repeat coming back
    else if (r.del) continue;
    else if (r.k === "series") series.set(r.id, r);
    else if (r.k === "day") days.set(r.date, r);
    else if (r.k === "settings") cfg = r;
    else if (r.k === "habit") habits.push(r);
    else if (r.k === "mark") { if (r.v) marked.add(`${r.habit}:${r.date}`); }
    else if (r.k === "goal") goals.push(r);
    else if (r.k === "ms") steps.push(r);
  }
  const full = (t: TaskRec): Full => ({ ...(t.series ? series.get(t.series) : {}), ...t }) as Full;
  const out: Alert[] = [];
  const push = (id: string, at: number, title: string, body: string) => { if (at >= from && at <= to) out.push({ id, at, title, body }); };
  for (const r of stored.values()) {
    if (r.del || r.status === "done" || !r.remindAt) continue;
    push("remind:" + r.id, r.remindAt, name(full(r).title), "Reminder");
  }
  const byDate = new Map<DateKey, Full[]>();
  for (const r of stored.values()) if (!r.del) byDate.set(r.date, [...(byDate.get(r.date) ?? []), full(r)]);
  // A day either side covers every time zone offset.
  for (let date = add(wall(from, tz).date, -1), last = add(wall(to, tz).date, 1); date <= last; date = add(date, 1)) {
    const tasks = [...(byDate.get(date) ?? [])];
    for (const s of series.values()) {
      const id = occId(s.id, date);
      if (occurs(s, date) && !stored.has(id)) tasks.push({ ...s, id, k: "task", series: s.id, date, status: "todo" } as unknown as Full);
    }
    const left = tasks.filter((t) => t.status !== "done"), done = tasks.length - left.length;
    for (const t of left) for (const time of t.times ?? []) if (!t.ticks?.includes(time)) push(`dose:${t.id}:${time}`, zoned(date, time, tz), name(t.title), "It’s time.");
    for (const t of left) if (!t.times?.length && t.at !== undefined && t.at >= 0 && t.at !== t.bell) push("block:" + t.id, zoned(date, t.at, tz), name(t.title), "Your time block starts now.");
    for (const t of left) if (t.bell !== undefined && t.bell >= 0 && !t.times?.includes(t.bell)) push("bell:" + t.id, zoned(date, t.bell, tz), name(t.title), "Reminder");
    for (const b of habits) if (b.bell !== undefined && b.bell >= 0 && date >= b.start && (!b.end || date <= b.end) && b.days.includes(dow(date)) && !marked.has(`${b.id}:${date}`))
      push(`habit:${b.id}:${date}`, zoned(date, b.bell, tz), name(b.name), b.cue || "Time for your habit.");
    const day = days.get(date), am = fromHM(cfg.morning ?? MORNING), pm = fromHM(cfg.evening ?? EVENING);
    if (am !== undefined) {
      for (const g of goals) if (g.deadline === date && !g.done) push("due:" + g.id, zoned(date, am, tz), name(g.title), "Your goal is due today.");
      for (const x of steps) if (x.due === date && !x.done && goals.some((g) => g.id === x.goal && !g.done)) push("due:" + x.id, zoned(date, am, tz), name(x.title), "This step is due today.");
    }
    if (!day?.plan && am !== undefined) push("am:" + date, zoned(date, am, tz), "Plan the day", left.length ? `${left.length} task${left.length === 1 ? "" : "s"} waiting. Which three matter most?` : "What would make today a good day?");
    if (!day?.eve && pm !== undefined) push("pm:" + date, zoned(date, pm, tz), "Evening reflection", done ? `You finished ${done} task${done === 1 ? "" : "s"} today.` : "Two minutes to close the day.");
  }
  return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}
