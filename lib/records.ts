import { today, validDate } from "./dates";
import type { Kind, Rec } from "./types";

export const KINDS: Kind[] = ["task", "series", "habit", "mark", "day", "area", "goal", "ms", "wish", "review", "settings"];

/** Checks and repairs a record from a file, another device or a request. Null means it can't be used. */
export function clean(x: unknown): Rec | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const r = { ...(x as Record<string, unknown>) };
  if (typeof r.id !== "string" || !/^[\w-]{1,80}$/.test(r.id) || r.id === "__proto__" || !KINDS.includes(r.k as Kind)) return null;
  // Capped at the largest date there is, so adding to it stays exact.
  r.u = Math.min(8.64e15, Math.max(1, Math.trunc(Number(r.u)) || 1));
  if (r.del || r.void) return r as unknown as Rec;
  const text = ["title", "notes", "tag", "name", "cue", "min", "if", "then", "why", "first", "unit", "cat", "note", "good", "adjust"];
  for (const f of text) if (f in r && typeof r[f] !== "string") r[f] = String(r[f] ?? "");
  for (const f of ["est", "at", "ord", "pri", "from", "target", "current", "color", "rolled", "doneAt", "remindAt", "bell"])
    if (f in r) { r[f] = Number(r[f]); if (!Number.isFinite(r[f] as number)) delete r[f]; }
  for (const f of ["deadline", "due", "end", "until"]) if (f in r && !validDate(r[f])) delete r[f];
  for (const f of ["h", "plan", "eve", "skip"]) if (f in r && (typeof r[f] !== "object" || !r[f])) delete r[f];
  if (r.k === "day" && (typeof r.focus !== "object" || !r.focus)) delete r.focus;
  for (const f of ["times", "ticks"]) if (f in r) {
    const list = Array.isArray(r[f]) ? [...new Set((r[f] as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 1440))].sort((a, b) => a - b).slice(0, 12) : null;
    if (list) r[f] = list; else delete r[f];
  }
  if ("subs" in r) {
    if (!Array.isArray(r.subs)) delete r.subs;
    else r.subs = r.subs.filter((s) => s && typeof s === "object").map((s) => ({ id: String(s.id), t: String(s.t ?? ""), ...(s.d ? { d: true } : {}) }));
  }
  const days = (d: unknown) => (Array.isArray(d) ? d.map(Number).filter((n) => n >= 0 && n < 7) : undefined);
  switch (r.k) {
    case "task":
      if (!validDate(r.date)) return null;
      if (!["todo", "doing", "done"].includes(r.status as string)) r.status = "todo";
      break;
    case "mark": if (!validDate(r.date) || typeof r.habit !== "string") return null; if (!["done", "min", "freeze"].includes(r.v as string)) delete r.v; break;
    case "day": if (!validDate(r.date)) return null; break;
    case "series": {
      if (!Array.isArray(r.rules)) return null;
      r.rules = r.rules.filter((q) => q && validDate(q.from) && ["daily", "weekdays", "weekly", "custom", "every", "monthly", "yearly"].includes(q.type)).map((q) => ({ ...q, days: days(q.days), ...(q.type === "every" ? { every: Math.min(365, Math.max(2, Math.trunc(Number(q.every)) || 2)) } : {}) }));
      if (!(r.rules as unknown[]).length || !r.title) return null;
      break;
    }
    case "habit": if (!validDate(r.start) || !r.name) return null; r.days = days(r.days) ?? [0, 1, 2, 3, 4, 5, 6]; break;
    case "goal": if (!r.title) return null; if (!validDate(r.start)) r.start = today(); if ("done" in r && !validDate(r.done)) r.done = today(); break;
    case "ms": case "wish": if (!r.title) return null; if ("done" in r && !validDate(r.done)) r.done = today(); break;
    case "area": if (!r.name) return null; r.color = Math.abs(Math.trunc((r.color as number) ?? 0)) % 8; break;
  }
  return r as unknown as Rec;
}
