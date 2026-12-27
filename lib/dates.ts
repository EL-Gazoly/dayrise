/** Dates are local "YYYY-MM-DD" keys. Noon avoids daylight-saving edges. */
export type DateKey = string;

export const key = (d: Date): DateKey =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const toDate = (k: DateKey) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export const add = (k: DateKey, n: number) => {
  const d = toDate(k);
  d.setDate(d.getDate() + n);
  return key(d);
};
export const dow = (k: DateKey) => toDate(k).getDay();
export const today = () => key(new Date());
export const between = (a: DateKey, b: DateKey) => Math.round((+toDate(b) - +toDate(a)) / 864e5);
export const fmt = (k: DateKey, o: Intl.DateTimeFormatOptions) => toDate(k).toLocaleDateString(undefined, o);
export const validDate = (s: unknown): s is DateKey =>
  typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && key(toDate(s)) === s;
/** 2023-01-01 was a Sunday. */
export const dayName = (i: number, weekday: "short" | "long" = "short") => fmt(add("2023-01-01", i), { weekday });
export const weekStartOf = (k: DateKey, first: number) => add(k, -((dow(k) - first + 7) % 7));

/* Times are minutes from midnight. */
export const nowMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
export const clock = (m: number) =>
  new Date(2023, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const toHM = (m?: number) =>
  m === undefined ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const fromHM = (s?: string) => {
  const m = /^(\d{1,2}):(\d\d)$/.exec(s ?? "");
  return m ? +m[1] * 60 + +m[2] : undefined;
};
export const duration = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);
