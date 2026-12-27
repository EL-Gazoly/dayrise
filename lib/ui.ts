import type { AboutKey } from "@/components/About";
import type { DateKey } from "./dates";
import { today } from "./dates";
import { transact, undo } from "./store";
import type { Content } from "./types";

/** View state that is not saved: route, chosen date, open dialog, toasts. */
export type Route = "today" | "habits" | "goals" | "life-list" | "review" | "insights";
export const ROUTES: Route[] = ["today", "habits", "goals", "life-list", "review", "insights"];
export type DialogState =
  | { type: "task"; id?: string; date?: DateKey; preset?: Partial<Content> & { top?: boolean } }
  | { type: "habit"; id?: string; goal?: string }
  | { type: "goal"; id?: string; title?: string }
  | { type: "milestone" | "wish"; id: string }
  | { type: "plan" | "reflect"; date: DateKey }
  | { type: "areas" | "calendar" | "search" | "settings" | "focus" | "help" | "welcome" };
export type Toast = { id: number; text: string; undo?: boolean; win?: boolean };

export interface UI {
  route: Route;
  date: DateKey;
  board: "board" | "time" | "matrix";
  area: string;
  dialog: (DialogState & { key: number }) | null;
  toasts: Toast[];
  review: DateKey | null;
  /** The method being explained, over the page or over another dialog. */
  about: AboutKey | null;
}
let state: UI = { route: "today", date: "", board: "board", area: "", dialog: null, toasts: [], review: null, about: null };
const listeners = new Set<() => void>();
export const getUI = () => state;
export const subscribeUI = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export function setUI(patch: Partial<UI>) { state = { ...state, ...patch }; listeners.forEach((f) => f()); }

let n = 0;
export const open = (d: DialogState) => setUI({ dialog: { ...d, key: ++n }, toasts: [] });
export const close = () => setUI({ dialog: null });
export function go(route: Route) { location.hash = route; }
export const goDate = (date: DateKey) => { setUI({ date }); if (state.route !== "today") go("today"); };

export function toast(text: string, o: Omit<Toast, "id" | "text"> = {}) {
  const id = ++n;
  setUI({ toasts: [...state.toasts.slice(-1), { id, text, ...o }] });
  setTimeout(() => setUI({ toasts: state.toasts.filter((t) => t.id !== id) }), o.undo ? 6500 : 4200);
}
/** Runs a change as one undo step, with an optional message offering Undo. */
export function act(fn: () => void, message?: string) {
  // An older toast's Undo would now undo this change instead, so retire it.
  if (state.toasts.some((t) => t.undo)) setUI({ toasts: state.toasts.filter((t) => !t.undo) });
  const did = transact(fn);
  if (message) toast(message, { undo: did });
}
export const undoLast = () => toast(undo() ? "Undone" : "Nothing to undo");
/** Announces to screen readers. */
export const announce = (s: string) => { const el = document.getElementById("live"); if (el) el.textContent = s; };
export const initDate = () => setUI({ date: today() });

export function sparks(x: number, y: number) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 12; i++) {
    const s = document.createElement("i"), a = (i / 12) * 6.283;
    s.className = "spark";
    s.style.cssText = `left:${x - 4}px;top:${y - 4}px;background:${["#0e7c86", "#ff8a66", "#66b3ba"][i % 3]};--x:${Math.cos(a) * 46}px;--y:${Math.sin(a) * 46}px`;
    document.body.append(s);
    setTimeout(() => s.remove(), 800);
  }
}
