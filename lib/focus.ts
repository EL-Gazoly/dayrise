import { today } from "./dates";
import { pushFocus } from "./push";
import { dayOf, setDay, taskById } from "./model";
import { settings } from "./store";
import { act, close, open, toast } from "./ui";

/** Pomodoro timer. It stores its end time, so it survives reloads and sleeping tabs. */
export interface Focus { task?: string; mode: "work" | "break"; minutes: number; endsAt?: number; left: number; round: number }
const KEY = "dayrise-focus";
let state: Focus | null = null;
const listeners = new Set<() => void>();
export const getFocus = () => state;
export const subscribeFocus = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
function set(s: Focus | null) {
  state = s;
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* blocked */ }
  listeners.forEach((f) => f());
  sync();
}
/** Keeps the server's copy of "when does this end" in step, for the alert while the app is closed. */
function sync() {
  const s = state;
  if (!s?.endsAt) pushFocus(null);
  else if (s.endsAt > Date.now()) pushFocus({ endsAt: s.endsAt, ...ending(s) });
}
if (typeof window !== "undefined") addEventListener("online", sync);
/** The words for the end of a round or a break. */
function ending(f: Focus) {
  if (f.mode === "break") return { title: "Break’s over", body: taskById(f.task ?? "")?.title ?? "Ready for another round?" };
  return { title: "Time for a break", body: `${f.minutes} minutes of focus done. Take ${(f.round + 1) % 4 ? settings().short : settings().long} to rest.` };
}
export function restoreFocus() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Focus | null;
    if (s && typeof s.left === "number" && typeof s.minutes === "number") set(s);
  } catch { /* ignore */ }
}
export const remaining = (f: Focus) => (f.endsAt ? Math.max(0, f.endsAt - Date.now()) : f.left);
const fresh = (mode: Focus["mode"], minutes: number, round: number, task?: string): Focus => ({ mode, minutes, round, task, left: minutes * 60000 });

function log(f: Focus, minutes: number) {
  if (f.mode !== "work" || minutes < 1) return;
  const d = today(), focus = { ...(dayOf(d).focus ?? {}) }, k = f.task ?? "free";
  focus[k] = (focus[k] ?? 0) + Math.round(minutes);
  setDay(d, { focus });
}
const spent = (f: Focus) => f.minutes - remaining(f) / 60000;

export function startFocus(task?: string) {
  if (state && state.mode === "work" && state.task !== task) act(() => log(state!, spent(state!)));
  if (!state || state.mode !== "work" || state.task !== task) set(fresh("work", settings().work, state?.round ?? 0, task));
  resume();
  open({ type: "focus" });
}
export function resume() { if (state) { unlock(); set({ ...state, endsAt: Date.now() + remaining(state) }); } }
export function pause() { if (state) set({ ...state, left: remaining(state), endsAt: undefined }); }
export function setMinutes(n: number) { if (state) set(fresh(state.mode, n, state.round, state.task)); }
export function setFocusTask(task?: string) { if (state) set({ ...state, task }); }
export function stopFocus() {
  if (state) { const f = state; act(() => log(f, spent(f))); }
  set(null); close();
}
export function ensureFocus() { if (!state) set(fresh("work", settings().work, 0)); }
export function finishFocus() {
  if (!state) return;
  const f = state, c = settings(), note = ending(f);
  if (f.mode === "work") {
    act(() => log(f, f.minutes));
    const round = f.round + 1;
    set(fresh("break", round % 4 ? c.short : c.long, round, f.task));
    toast(note.body, { win: true });
  } else {
    set(fresh("work", c.work, f.round, f.task));
    toast("Break’s over. Ready for another round?");
  }
  notify(note.title, note.body, `focus:${f.endsAt}`);
  if (c.sound) chime();
}

let audio: AudioContext | null = null;
function unlock() { try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no audio */ } }
function chime() {
  if (!audio) return;
  void audio.resume(); // iOS suspends audio while the app is in the background.
  [523, 659, 784].forEach((hz, i) => {
    const o = audio!.createOscillator(), g = audio!.createGain(), t = audio!.currentTime + i * 0.18;
    o.frequency.value = hz; o.connect(g).connect(audio!.destination);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.start(t); o.stop(t + 1);
  });
}
export async function notify(title: string, body: string, tag = title) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const o = { body, icon: "/icon-192.png", badge: "/icon-192.png", tag };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, o); else new Notification(title, o);
  } catch { /* not allowed here */ }
}
