"use client";
import { useEffect } from "react";
import { alertsBetween } from "@/lib/alerts";
import { today } from "@/lib/dates";
import { notify } from "@/lib/focus";
import { tasksOn } from "@/lib/model";
import { enablePush, remindOn, setRemind } from "@/lib/push";
import { all, get, records, saveNow, subscribe } from "@/lib/store";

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

/** An installed app has no reload button and can sit on an old version for days. Saved first, so nothing is lost;
    the page itself is always fetched from the network when there is one. */
export async function reloadApp() {
  saveNow();
  try { await Promise.race([(await navigator.serviceWorker?.getRegistration())?.update(), new Promise((r) => setTimeout(r, 3000))]); } catch { /* offline */ }
  location.reload();
}

/** The number on the Home Screen icon: today's unfinished tasks. It needs the same permission as reminders. */
function badge() {
  const n = remindOn() ? tasksOn(today()).filter((t) => t.status !== "done").length : 0;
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
/** While the app is open it alerts by itself. Each fires once, within ten minutes of its time; a push
    for the same thing carries the same tag, so the two show as one. */
function remind() {
  badge();
  if (!remindOn()) return;
  const now = Date.now(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone, own = get("settings", "settings");
  let seen: Record<string, number> = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN) ?? "{}").at ?? {}; } catch { /* start over */ }
  const due = alertsBetween([...records("task"), ...all("series"), ...all("day"), ...(own ? [own] : [])], tz, now - 10 * 60000, now).filter((a) => seen[a.id] !== a.at);
  if (!due.length) return;
  for (const a of due) { seen[a.id] = a.at; void notify(a.title, a.body, a.id); }
  const recent = Object.fromEntries(Object.entries(seen).filter(([, at]) => at > now - 86400000));
  try { localStorage.setItem(SEEN, JSON.stringify({ at: recent })); } catch { /* blocked */ }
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
    if (remindOn()) { setRemind(true); void enablePush(); } // keeps the choice on this device, and tells the server its time zone
    remind();
    const i = setInterval(remind, 20000), off = subscribe(badge);
    return () => { clearInterval(i); off(); };
  }, [ready]);
}
