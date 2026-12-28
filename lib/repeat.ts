/* Which days a repeating task lands on. No browser state, so the server can use it too. */
import { between, dow, type DateKey } from "./dates";
import type { Rule, Series } from "./types";

/** One fixed id per repeat and date, so a repeat can never appear twice on a day. */
export const occId = (series: string, date: DateKey) => `o_${series}_${date}`;
export function ruleAt(s: Series, date: DateKey) {
  let r: Rule | undefined;
  for (const x of s.rules) if (x.from <= date && (!r || x.from >= r.from)) r = x;
  return r;
}
export function occurs(s: Series, date: DateKey) {
  if (s.end !== undefined && date > s.end) return false;
  const r = ruleAt(s, date);
  if (!r) return false;
  if (r.type === "every") return between(r.from, date) % (r.every ?? 2) === 0;
  const d = dow(date);
  return r.type === "daily" || (r.type === "weekdays" ? d > 0 && d < 6 : (r.days ?? []).includes(d));
}
