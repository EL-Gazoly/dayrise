import { add, between, dow, key, today, weekStartOf, type DateKey } from "./dates";
import { occId, occurs, ruleAt } from "./repeat";
import { all, get, memo, put, raw, remove, settings, uid } from "./store";
import type { Area, Content, Day, Goal, Habit, Mark, Milestone, Rule, RuleInput, Series, Status, Task, TaskRec } from "./types";

export { occId, occurs, ruleAt };

const CONTENT = ["title", "notes", "pri", "est", "area", "tag", "subs", "urgent", "imp", "at", "times", "bell", "goal", "ms", "ord"] as const;
const EDITABLE = CONTENT.filter((f) => f !== "ord");
const content = (o: Partial<Content>) =>
  Object.fromEntries(CONTENT.filter((f) => o[f] !== undefined).map((f) => [f, o[f]])) as unknown as Content;

/* ---------- boards: one-off tasks plus repeats expanded on read ---------- */
const parseOcc = (id: string) => {
  const m = /^o_(.+)_(\d{4}-\d\d-\d\d)$/.exec(id);
  return m ? { series: m[1], date: m[2] } : null;
};
function hydrate(r: TaskRec): Task {
  const s = r.series ? get("series", r.series) : undefined;
  const t = { title: "Untitled", ...(s ? content(s) : {}), ...r, ...(s ? { repeat: ruleAt(s, r.date) } : {}) } as Task;
  if (t.at !== undefined && t.at < 0) delete t.at; if (t.bell !== undefined && t.bell < 0) delete t.bell; // "no time on this day" for a repeat that normally has one
  return t;
}
const byDate = () => memo("byDate", () => {
  const m: Record<DateKey, TaskRec[]> = {};
  for (const r of all("task")) (m[r.date] ||= []).push(r);
  return m;
});
export function tasksOn(date: DateKey): Task[] {
  return memo("on:" + date, () => {
    const out = (byDate()[date] ?? []).map(hydrate);
    for (const s of all("series")) {
      if (!occurs(s, date)) continue;
      const id = occId(s.id, date), stored = raw(id);
      if (stored && !stored.void) continue; // already listed, moved to another day, or deleted for this day
      out.push({ id, k: "task", series: s.id, date, status: "todo", ...content(s), repeat: ruleAt(s, date) });
    }
    return out.sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0) || (a.id < b.id ? -1 : 1));
  });
}
export function taskById(id: string): Task | undefined {
  const r = get("task", id);
  if (r) return hydrate(r);
  const o = parseOcc(id);
  return o ? tasksOn(o.date).find((t) => t.id === id) : undefined;
}
export function setTask(id: string, patch: Partial<TaskRec>) {
  if (patch.date && !("remindAt" in patch)) { // a reminder for the day itself moves along
    const t = taskById(id), at = t?.remindAt ? new Date(t.remindAt) : undefined;
    if (t && at && key(at) === t.date) { at.setDate(at.getDate() + between(t.date, patch.date)); patch = { ...patch, remindAt: at.getTime() }; }
  }
  // Ticks belong to the day they were made on.
  const was = patch.date ? taskById(id) : undefined;
  if (was?.times?.length && was.date !== patch.date) patch = { ...patch, ticks: undefined, ...(was.status === "done" || was.ticks?.length ? { status: "todo" as const, doneAt: undefined } : {}) };
  if (get("task", id)) { put("task", id, patch); return; }
  const o = parseOcc(id);
  if (o) put("task", id, { series: o.series, date: o.date, status: "todo", ...patch });
}
export function setStatus(id: string, status: Status) {
  const t = taskById(id);
  if (!t) return;
  // The task's own checkbox stands for every time of the day.
  const ticks = !t.times?.length ? {} : status === "done" ? { ticks: t.times } : t.status === "done" ? { ticks: undefined } : {};
  setTask(id, { status, doneAt: status === "done" ? (t.doneAt ?? Date.now()) : undefined, ...ticks });
}
/** Brings ticks and status in line after a task's times change. `before` is the task as it was. */
export function retime(id: string, before: Pick<Task, "times" | "ticks" | "status">) {
  const t = taskById(id), old = before.times ?? [], now = t?.times ?? [];
  if (!t || !old.length || String(old) === String(now)) return;
  const had = before.status === "done" ? old : (before.ticks ?? []);
  // Same number of times: they were corrected in place, so each keeps its tick.
  const ticks = old.length === now.length ? now.filter((_, i) => had.includes(old[i])) : now.filter((x) => had.includes(x));
  const done = now.length > 0 && ticks.length === now.length;
  setTask(id, { ticks: ticks.length ? ticks : undefined, ...(done ? { status: "done", doneAt: t.doneAt ?? Date.now() } : now.length && t.status === "done" ? { status: ticks.length ? "doing" : "todo", doneAt: undefined } : {}) });
}
/** Ticks or unticks one step, on this day only. */
export function tickSub(id: string, sub: string) {
  const t = taskById(id);
  if (t?.subs) setTask(id, { subs: t.subs.map((s) => (s.id === sub ? { ...s, d: s.d ? undefined : true } : s)) });
}
/** Ticks or unticks one time of the day. The first puts the task in progress, the last finishes it. */
export function tick(id: string, time: number) {
  const t = taskById(id);
  if (!t?.times?.length) return;
  const had = t.ticks ?? [], ticks = had.includes(time) ? had.filter((x) => x !== time) : [...had, time].sort((a, b) => a - b);
  const done = t.times.every((x) => ticks.includes(x)), status = done ? "done" : ticks.length ? "doing" : "todo";
  setTask(id, { ticks: ticks.length ? ticks : undefined, status, doneAt: done ? (t.doneAt ?? Date.now()) : undefined });
}
export function deleteForDay(t: Task) {
  if (!get("task", t.id)) setTask(t.id, {});
  remove(t.id);
}
export const newOrd = () => Date.now() / 1000;
export function tally(date: DateKey) {
  const t = tasksOn(date);
  return { done: t.filter((x) => x.status === "done").length, all: t.length };
}
/** Places a task before `beforeId` (or last) among `siblings`, which must be sorted. */
export function reorder(id: string, siblings: Task[], beforeId?: string) {
  const l = siblings.filter((t) => t.id !== id);
  const at = beforeId ? l.findIndex((t) => t.id === beforeId) : l.length;
  const i = at < 0 ? l.length : at;
  const lo = l[i - 1]?.ord ?? (l[i]?.ord ?? newOrd()) - 2, hi = l[i]?.ord ?? lo + 2;
  if (hi - lo > 1e-6) { setTask(id, { ord: (lo + hi) / 2 }); return; }
  const base = l[0]?.ord ?? newOrd();
  [...l.slice(0, i).map((t) => t.id), id, ...l.slice(i).map((t) => t.id)].forEach((x, n) => setTask(x, { ord: base + n }));
}

/** Unfinished tasks from the last two weeks. A repeat that shows up today anyway stays behind. */
export function leftovers(): Task[] {
  return memo("left", () => {
    const T = today(), seen = new Set<string>(), out: Task[] = [];
    for (let i = 1; i <= 14; i++) {
      for (const t of tasksOn(add(T, -i))) {
        if (t.series) {
          if (seen.has(t.series)) continue;
          seen.add(t.series);
        }
        if (t.status === "done") continue;
        if (t.series) {
          const s = get("series", t.series);
          if (s && occurs(s, T)) continue;
          if (s?.end !== undefined && s.end < T && !get("task", t.id)) continue;
          if ((byDate()[T] ?? []).some((x) => x.series === t.series)) continue;
        }
        out.push(t);
      }
    }
    return out;
  });
}
export const rollOver = (list: Task[]) =>
  list.forEach((t) => setTask(t.id, { date: today(), rolled: (t.rolled ?? 0) + 1, top: undefined, ticks: undefined, ...(t.series ? {} : { at: undefined }) }));

export type NewTask = Content & { rule?: RuleInput; status?: Status; top?: boolean; remindAt?: number; end?: DateKey };
export function createTask(date: DateKey, o: NewTask): string {
  const { rule, status = "todo", top, remindAt, end, ...c } = o;
  if (!rule) {
    const id = uid();
    put("task", id, { date, status, ord: newOrd(), top: top || undefined, remindAt, ...c, doneAt: status === "done" ? Date.now() : undefined });
    return id;
  }
  const sid = uid();
  put("series", sid, { ord: newOrd(), ...c, rules: [{ from: date, ...rule }], end, until: end });
  const id = occId(sid, date);
  if (taskById(id)) {
    if (top) setTask(id, { top: true });
    if (status !== "todo") setStatus(id, status);
  }
  if (remindAt) { // on this day, or the first day the repeat falls on
    const first = [0, 1, 2, 3, 4, 5, 6].map((i) => occId(sid, add(date, i))).find((x) => taskById(x));
    if (first) setTask(first, { remindAt });
  }
  return id;
}
/** Edits this and later repeats. Earlier days keep the schedule they had. `end` null means no end; left out, it stays. */
export function editSeries(t: Task, c: Content, rule?: RuleInput, end?: DateKey | null) {
  const s = get("series", t.series);
  if (!s) return;
  const blank = Object.fromEntries(EDITABLE.map((f) => [f, undefined]));
  const later = () => all("task").filter((x) => x.series === s.id && x.date > t.date);
  if (!rule) { // stop repeating; keep this day's copy as a normal entry
    setTask(t.id, { ...blank, ...c, ord: c.ord ?? t.ord, series: undefined }); // its own task now, so nothing of the series shows through
    put("series", s.id, { end: add(t.date, -1) });
    later().filter((x) => x.status !== "done").forEach((x) => remove(x.id));
    return;
  }
  const now = ruleAt(s, t.date);
  const same = now && now.type === rule.type && String(now.days ?? "") === String(rule.days ?? "") && now.every === rule.every;
  const cut = end !== undefined && (end ?? undefined) !== s.end ? end : null;
  put("series", s.id, {
    ...blank, ...content({ ...c, ord: undefined }), subs: c.subs?.map(({ id, t }) => ({ id, t })),
    ...(end === undefined ? {} : { end: end ?? undefined, until: end ?? undefined }),
    ...(same ? {} : { rules: [...s.rules.filter((r) => r.from < t.date), { from: t.date, ...rule }] }),
  });
  const ticked = c.subs?.some((x) => x.d);
  if (get("task", t.id) || ticked) setTask(t.id, { ...blank, subs: ticked ? c.subs : undefined });
  // Past a new end: as if never touched, so they return if the end is moved again.
  if (cut) later().filter((x) => x.date > cut && x.status !== "done").forEach((x) => put("task", x.id, { void: 1 }));
  if (!same) {
    const next = get("series", s.id)!;
    later().filter((x) => x.status === "todo" && !occurs(next, x.date)).forEach((x) => remove(x.id));
  }
}
/** Counts a repeat from a new day after the occurrence on `was` has moved to `to`. */
export function restart(series: string, was: DateKey, to: DateKey) {
  const s = get("series", series), r = s && ruleAt(s, was);
  if (!s || !r || was === to) return;
  for (let d = add(was, 1); d < to; d = add(d, 1)) {
    const t = tasksOn(d).find((x) => x.id === occId(series, d));
    if (t && t.status !== "done") deleteForDay(t);
  }
  put("series", series, { rules: [...s.rules.filter((x) => x.from < to), { ...r, from: to }] });
  // The moved one stands in for the first day of the new count.
  const first = tasksOn(to).find((x) => x.id === occId(series, to));
  if (first && first.status !== "done" && tasksOn(to).some((x) => x.series === series && x.id !== first.id)) deleteForDay(first);
}
export function stopSeries(t: Task) {
  if (!t.series) return;
  put("series", t.series, { end: add(t.date, -1) });
  all("task").filter((x) => x.series === t.series && x.date >= t.date && (x.status !== "done" || x.id === t.id)).forEach((x) => remove(x.id));
}

/* ---------- days and habits ---------- */
export const dayOf = (d: DateKey): Partial<Day> => get("day", "d_" + d) ?? {};
export const setDay = (d: DateKey, patch: Partial<Day>) => put("day", "d_" + d, { date: d, ...patch });
/** habit → date → mark */
const marks = () => memo("marks", () => {
  const out: Record<string, Record<DateKey, Mark>> = {};
  for (const r of all("day")) for (const h in r.h) (out[h] ||= {})[r.date] = r.h[h];
  for (const r of all("mark")) { const m = (out[r.habit] ||= {}); if (r.v) m[r.date] = r.v; else delete m[r.date]; }
  return out;
});
const marksOf = (habit: string) => marks()[habit] ?? {};
export const markOf = (habit: string, d: DateKey): Mark | undefined => marksOf(habit)[d];
export const isHit = (m?: Mark) => m === "done" || m === "min";
export const due = (b: Habit, d: DateKey) => d >= b.start && (b.end === undefined || d <= b.end) && b.days.includes(dow(d));
export const activeHabits = () => all("habit").filter((b) => !b.end).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));
export const setMark = (habit: string, date: DateKey, v?: Mark) => put("mark", `k_${habit}_${date}`, { habit, date, v });
/** One missed day keeps the streak ("never miss twice"); two in a row end it. A freeze is neutral. */
export function streak(b: Habit) {
  return memo("st:" + b.id, () => {
    const T = today();
    let from = b.start, run = 0, best = 0, miss = 0;
    for (const d in marksOf(b.id)) if (d < from) from = d;
    if (between(from, T) > 4000) from = add(T, -4000);
    for (let d = from; d <= T; d = add(d, 1)) {
      const m = markOf(b.id, d);
      if (isHit(m)) { run++; miss = 0; best = Math.max(best, run); }
      else if (m === "freeze" || d === T || !due(b, d)) continue;
      else if (++miss >= 2) run = 0;
    }
    return { run, best, grace: miss === 1 && run > 0 };
  });
}
export function rate(b: Habit, from: DateKey, to: DateKey) {
  return memo(`rt:${b.id}:${from}:${to}`, () => {
    let done = 0, total = 0;
    const T = today();
    for (let d = from; d <= to && d <= T; d = add(d, 1)) {
      const m = markOf(b.id, d);
      if (m === "freeze") continue;
      if (isHit(m)) done++;
      if (isHit(m) || (due(b, d) && d !== T)) total++;
    }
    return { done, total, r: total ? done / total : null };
  });
}
export const FREEZES_PER_MONTH = 2;
export const freezesLeft = (habit: string, d: DateKey) =>
  Math.max(0, FREEZES_PER_MONTH - Object.entries(marksOf(habit)).filter(([x, v]) => v === "freeze" && x.slice(0, 7) === d.slice(0, 7)).length);

/* ---------- goals: progress is derived, never stored ---------- */
export const linksOf = (field: "goal" | "ms", id: string) => memo(`lk:${field}:${id}`, () => ({
  tasks: all("task").filter((t) => !t.series && t[field] === id).map(hydrate),
  repeats: all("series").filter((s) => s[field] === id),
  habits: field === "goal" ? all("habit").filter((b) => b.goal === id) : [],
}));
export const milestonesOf = (goal: string) => all("ms").filter((m) => m.goal === goal).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const share = (l: { status: Status }[]) => l.filter((t) => t.status === "done").length / l.length;
export function milestoneProgress(m: Milestone) {
  if (m.done) return 1;
  if (m.target && m.target > 0) return clamp((m.current ?? 0) / m.target);
  const { tasks } = linksOf("ms", m.id);
  return tasks.length ? share(tasks) : 0;
}
/** Routines count toward the deadline, or 66 repetitions without one (the median in Lally et al., 2010). */
function routine(g: Goal, done: number, isDue: (d: DateKey) => boolean, start: DateKey, until?: DateKey, usual = 66) {
  const from = start > g.start ? start : g.start;
  const last = until && (!g.deadline || until < g.deadline) ? until : g.deadline;
  let need = usual;
  if (last && (last > from || last === until)) {
    need = 0;
    for (let i = 0, n = Math.min(between(from, last), 3000); i <= n; i++) if (isDue(add(from, i))) need++;
  }
  return need ? clamp(done / need) : 0;
}
export function goalProgress(g: Goal) {
  return memo("gp:" + g.id, () => {
    const parts: [string, number][] = [], l = linksOf("goal", g.id), ms = milestonesOf(g.id), from = g.from ?? 0;
    if (g.target !== undefined && g.target !== from) parts.push(["measure", clamp(((g.current ?? from) - from) / (g.target - from))]);
    if (ms.length) parts.push([g.format === "okr" ? "key results" : "milestones", mean(ms.map(milestoneProgress))]);
    const direct = l.tasks.filter((t) => !get("ms", t.ms));
    if (direct.length) parts.push(["tasks", share(direct)]);
    const routines = [
      ...l.habits.map((b) => routine(g, Object.entries(marksOf(b.id)).filter(([d, v]) => d >= g.start && isHit(v)).length, (d) => due(b, d), b.start)),
      ...l.repeats.map((s) => routine(g, all("task").filter((t) => t.series === s.id && t.date >= g.start && t.status === "done").length, (d) => occurs(s, d), s.rules[0].from, s.until === s.end ? s.until : undefined, { monthly: 12, yearly: 3 }[s.rules.at(-1)!.type as string])),
    ];
    if (routines.length) parts.push(["routines", mean(routines)]);
    return { p: g.done ? 1 : parts.length ? mean(parts.map((x) => x[1])) : 0, parts };
  });
}
export const AREA_COLORS = ["#2a78d6", "#eb6834", "#12915f", "#d99a00", "#c2459b", "#7a5bd0", "#d23c3c", "#0f96a8"];
export const areas = () => [...all("area")].sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));

/* ---------- weeks ---------- */
export type Did = { date: DateKey; id: string; title: string; done: boolean; minutes: number };
export type DidGroup = { area: Area | null; done: number; minutes: number; items: Did[] };
/** Time logged on a task follows it when it is saved under a new id. */
export function moveFocus(from: string, to: string) {
  for (const d of all("day")) {
    if (!d.focus?.[from]) continue;
    const { [from]: minutes, ...rest } = d.focus;
    put("day", d.id, { focus: { ...rest, [to]: (rest[to] ?? 0) + minutes } });
  }
}
/** Finished tasks and focus time for a week, by profile. A task's current profile covers its past too. */
export function whatIDid(week: DateKey): DidGroup[] {
  const groups = new Map<string, DidGroup>();
  const add_ = (area: string | undefined, item: Did) => {
    const a = get("area", area) ?? null, key = a?.id ?? "";
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { area: a, done: 0, minutes: 0, items: [] }));
    g.items.push(item); g.minutes += item.minutes; if (item.done) g.done++;
  };
  for (let i = 0; i < 7; i++) {
    const date = add(week, i), focus = { ...(dayOf(date).focus ?? {}) };
    for (const t of tasksOn(date)) {
      const done = t.status === "done", minutes = focus[t.id] ?? 0;
      delete focus[t.id];
      if (done || minutes) add_(t.area, { date, id: t.id, title: t.title, done, minutes });
    }
    // What is left was timed on a task that now sits on another day, is gone, or was never chosen.
    for (const [id, minutes] of Object.entries(focus)) {
      const t = id === "free" ? undefined : taskById(id);
      add_(t?.area, { date, id, title: t?.title ?? (id === "free" ? "Focus without a task" : "Deleted task"), done: false, minutes });
    }
  }
  return [...areas(), null].flatMap((a) => groups.get(a?.id ?? "") ?? []);
}
export const weekOf = (d: DateKey) => weekStartOf(d, settings().weekStart);
export const reviewOf = (week: DateKey) => get("review", "w_" + week);
/** A review is offered on the last day of a week and the first two days after it. */
export function dueReview(): DateKey | null {
  const T = today(), W = weekOf(T), i = between(W, T), since = settings().since;
  const w = i === 6 ? W : i <= 1 ? add(W, -7) : null;
  return w && since && since <= add(w, 4) && !reviewOf(w)?.done ? w : null;
}
export const focusMinutes = (d: DateKey) => Object.values(dayOf(d).focus ?? {}).reduce((a, b) => a + b, 0);
export function weekFacts(w: DateKey) {
  const f = { done: 0, all: 0, focus: 0, habits: 0, habitsDue: 0 };
  for (let i = 0; i < 7 && add(w, i) <= today(); i++) {
    const t = tally(add(w, i));
    f.done += t.done; f.all += t.all; f.focus += focusMinutes(add(w, i));
  }
  for (const b of all("habit")) { const r = rate(b, w, add(w, 6)); f.habits += r.done; f.habitsDue += r.total; }
  return f;
}

/** "Call Sam 15m @14:30 !! #home every weekday" */
export function parseQuick(text: string): NewTask {
  const o: NewTask = { title: "" };
  let s = text;
  const cut = (re: RegExp, f: (m: string[]) => boolean | void) => { s = s.replace(re, (...m) => (f(m as string[]) === false ? m[0] : " ")); };
  cut(/(^|\s)#([\p{L}\p{N}_-]+)/u, (m) => {
    const a = areas().find((x) => x.name.toLowerCase() === m[2].toLowerCase());
    if (a) o.area = a.id; else o.tag = m[2];
  });
  const ats = new Set<number>();
  cut(/(^|\s)@(\d{1,2})(?::(\d\d))?(am|pm)?(?=\s|$)/gi, (m) => {
    let H = +m[2]; const M = +(m[3] ?? 0);
    if (m[4]) H = (H % 12) + (/pm/i.test(m[4]) ? 12 : 0);
    if (H > 23 || M > 59) return false;
    ats.add(H * 60 + M);
  });
  if (ats.size > 1) o.times = [...ats].sort((a, b) => a - b).slice(0, 12); else if (ats.size) [o.at] = ats;
  cut(/(^|\s)(\d+(?:\.\d+)?)\s?(m|mins?|h|hrs?)(?=\s|$)/i, (m) => { o.est = Math.min(1440, Math.round(+m[2] * (/^h/i.test(m[3]) ? 60 : 1))); });
  cut(/(^|\s)(!{1,3})(?=\s|$)/, (m) => { o.pri = m[2].length; });
  cut(/(^|\s)every\s+(other|\d{1,3})\s+days?\s*$/i, (m) => {
    const n = m[2].toLowerCase() === "other" ? 2 : +m[2];
    if (n < 1 || n > 365) return false;
    o.rule = n === 1 ? { type: "daily" } : { type: "every", every: n };
  });
  cut(/(^|\s)every\s+(week|month|year|(?:other|\d{1,2})\s+weeks?)\s*$/i, (m) => {
    const w = m[2].toLowerCase(), n = w === "week" ? 1 : w.startsWith("other") ? 2 : parseInt(w);
    if (w !== "month" && w !== "year" && (n < 1 || n > 52)) return false;
    o.rule = w === "month" ? { type: "monthly" } : w === "year" ? { type: "yearly" } : { type: "every", every: n * 7 };
  });
  cut(/(^|\s)every other day\s*$/i, () => { o.rule = { type: "every", every: 2 }; });
  cut(/(^|\s)every\s+(day|weekday|sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\s*$/i, (m) => {
    const w = m[2].toLowerCase();
    o.rule = w === "day" ? { type: "daily" } : w === "weekday" ? { type: "weekdays" } : { type: "weekly", days: [["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(w.slice(0, 3))] };
  });
  o.title = s.replace(/\s+/g, " ").trim() || text.trim();
  return o;
}
