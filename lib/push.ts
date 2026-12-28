/* This device's side of push alerts. Every call is safe to make when push isn't set up. */
import { settings } from "./store";

const ON = "dayrise-push", SUB = "dayrise-pushed", FOCUS = "dayrise-focus-push";
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* blocked */ } };
const api = async (path: string, method: string, body?: unknown) => {
  const res = await fetch(path, { method, credentials: "same-origin", cache: "no-store", keepalive: method !== "GET", signal: AbortSignal.timeout(15000), ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

/** "Notify me" is per device, and never on without the browser's permission. Until it is chosen here, the old shared setting stands. */
export const remindOn = () => {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;
  const v = read(ON);
  return v === null ? !!settings().remind : v === "1";
};
export const setRemind = (on: boolean) => write(ON, on ? "1" : "0");

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const registration = async () => ("serviceWorker" in navigator && "PushManager" in window ? navigator.serviceWorker.getRegistration() : undefined);

/** Asks the server to reach this device when the app is closed. False when it can't. */
export async function enablePush(): Promise<boolean> {
  try {
    const reg = await registration();
    if (!reg || Notification.permission !== "granted") return false;
    const { key } = await api("/api/push", "GET") as { key: string | null };
    if (!key) return false;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
    await api("/api/push", "POST", { subscription: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
    write(SUB, "1");
    return true;
  } catch { return false; }
}
export async function disablePush() {
  write(SUB, null); write(FOCUS, null);
  try {
    const sub = await (await registration())?.pushManager.getSubscription();
    if (!sub) return;
    await api("/api/push", "DELETE", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  } catch { /* nothing to remove */ }
}
export async function testPush() {
  if (!(await enablePush())) return false;
  try { return ((await api("/api/push/test", "POST")) as { sent: number }).sent > 0; } catch { return false; }
}

let chain: Promise<void> = Promise.resolve();
/** Tells the server when the running round ends, or that it no longer will. A failed call is retried next time. */
export function pushFocus(next: { endsAt: number; title: string; body: string } | null) {
  chain = chain.then(async () => {
    if (read(SUB) !== "1") return;
    const last = Number(read(FOCUS)) || 0;
    // A round that has already ended keeps its alert: other devices still need it.
    if (last && last > Date.now() && last !== next?.endsAt) { await api("/api/push/focus", "POST", { cancel: last }); write(FOCUS, null); }
    if (next && next.endsAt !== last) { await api("/api/push/focus", "POST", next); write(FOCUS, String(next.endsAt)); }
  }).catch(() => {});
}
