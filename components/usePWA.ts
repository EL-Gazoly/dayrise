"use client";
import { useEffect } from "react";
import { fromHM, nowMin, today } from "@/lib/dates";
import { notify } from "@/lib/focus";
import { dayOf, tasksOn } from "@/lib/model";
import { settings, subscribe } from "@/lib/store";
import { plural } from "./ui";

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
type Install = { state: "manual" | "ready" | "installed"; ios: boolean };
let event: InstallEvent | null = null, inst: Install = { state: "manual", ios: false };
const listeners = new Set<() => void>();
const setInst = (p: Partial<Install>) => { inst = { ...inst, ...p }; listeners.forEach((f) => f()); };
export const getInstall = () => inst;
export const subscribeInstall = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export async function install() {
  await event?.prompt();
  if ((await event?.userChoice)?.outcome === "accepted") setInst({ state: "installed" });
}

/** The number on the Home Screen icon: today's unfinished tasks. It needs the same permission as reminders. */
function badge() {
  const n = settings().remind ? tasksOn(today()).filter((t) => t.status !== "done").length : 0;
  void (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch(() => {});
}
/** iOS draws the keyboard over the page and may also pan the page up. --vvt and --vvh are the top and height of what is still
    in view, so a sheet can fit the space exactly. `data-kb` is set while the keyboard is up. */
function watchKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const root = document.documentElement;
  let home = 0; // where the page was before the keyboard came
  const keep = () => { if (!("kb" in root.dataset)) home = scrollY; };
  const measure = () => {
    if (vv.scale > 1.01) return; // pinch zoom is not a keyboard
    const up = root.clientHeight - vv.height > 150, was = "kb" in root.dataset;
    root.style.setProperty("--vvh", Math.round(vv.height) + "px");
    root.style.setProperty("--vvt", Math.round(vv.offsetTop) + "px");
    if (up) root.dataset.kb = ""; else delete root.dataset.kb;
    // Under a sheet the page has no reason to be panned. Put it back, or iOS keeps reporting a sliver as the view.
    if (up && vv.offsetTop > 0 && document.querySelector("dialog")) scrollTo(scrollX, home);
    // A field low in a sheet would otherwise be left behind the keyboard.
    if (up && !was) requestAnimationFrame(() => (document.activeElement?.closest(".db") ? document.activeElement.scrollIntoView({ block: "nearest" }) : undefined));
  };
  document.addEventListener("focusin", keep);
  vv.addEventListener("resize", measure); vv.addEventListener("scroll", measure);
  return () => { document.removeEventListener("focusin", keep); vv.removeEventListener("resize", measure); vv.removeEventListener("scroll", measure); };
}

const SEEN = "dayrise-reminded";
/** Fires each reminder once a day, within ten minutes of its time. */
function remind() {
  const c = settings();
  badge();
  if (!c.remind) return;
  const T = today(), now = nowMin();
  let seen: string[] = [];
  try { const s = JSON.parse(localStorage.getItem(SEEN) ?? "{}"); if (s.day === T) seen = s.ids; } catch { /* start over */ }
  const fire = (id: string, at: number | undefined, title: string, body: string) => {
    if (at === undefined || now < at || now > at + 10 || seen.includes(id)) return;
    seen.push(id); void notify(title, body);
  };
  const before = seen.length, tasks = tasksOn(T), left = tasks.filter((t) => t.status !== "done");
  if (!dayOf(T).plan) fire("am", fromHM(c.morning), "Plan the day", left.length ? `${plural(left.length, "task")} waiting. Which three matter most?` : "What would make today a good day?");
  if (!dayOf(T).eve) fire("pm", fromHM(c.evening), "Evening reflection", tasks.length > left.length ? `You finished ${plural(tasks.length - left.length, "task")} today.` : "Two minutes to close the day.");
  for (const t of left) fire(`${t.id}@${t.at}`, t.at, t.title, "Your time block starts now.");
  if (seen.length > before) try { localStorage.setItem(SEEN, JSON.stringify({ day: T, ids: seen })); } catch { /* blocked */ }
}

export function usePWA(ready: boolean) {
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    setInst({ ios: /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), ...(standalone ? { state: "installed" } : {}) });
    const before = (e: Event) => { e.preventDefault(); event = e as InstallEvent; setInst({ state: "ready" }); }, done = () => setInst({ state: "installed" });
    addEventListener("beforeinstallprompt", before); addEventListener("appinstalled", done);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    // Safari only shows :active styles on a page that listens for touches.
    const touch = () => {}, unwatch = watchKeyboard();
    document.addEventListener("touchstart", touch, { passive: true });
    return () => { removeEventListener("beforeinstallprompt", before); removeEventListener("appinstalled", done); document.removeEventListener("touchstart", touch); unwatch(); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    remind();
    const i = setInterval(remind, 20000), off = subscribe(badge);
    return () => { clearInterval(i); off(); };
  }, [ready]);
}
