import { MAX_BODY, MAX_CHANGES, MAX_RECORD, type SessionInfo, type SyncRequest, type SyncResponse } from "./protocol";
import { disablePush } from "./push";
import { all, applySync, pending, restartSync, saveNow, subscribe, syncPoint, wipeDevice } from "./store";
import type { Rec } from "./types";

/**
 * Changes are always saved in the browser first. This sends them on, fetches other devices' changes,
 * and retries until it works. The app opens from the browser copy without waiting for any of it.
 */
export type Phase = "loading" | "locked" | "connecting" | "unreachable" | "open";
export interface SyncState {
  phase: Phase;
  /** off: no database is set up, so this browser is the only copy. */
  status: "off" | "syncing" | "synced" | "offline" | "error";
  /** Last success, ms */
  at?: number;
  missing?: string[];
  google?: boolean;
  problem?: "no_tables" | "database";
  /** Records the server refused, by the version refused. */
  refused: Record<string, number>;
}
let state: SyncState = { phase: "loading", status: "syncing", refused: {} };
const listeners = new Set<() => void>();
export const getSync = () => state;
export const subscribeSync = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const set = (p: Partial<SyncState>) => { state = { ...state, ...p }; listeners.forEach((f) => f()); };

/** Remembers that this browser may open straight from its own copy. */
const DEVICE = "dayrise-device";
let remembered = "";
const device = () => { try { return localStorage.getItem(DEVICE) ?? remembered; } catch { return remembered; } };
const remember = (v: "" | "local" | "unlocked") => { remembered = v; try { if (v) localStorage.setItem(DEVICE, v); else localStorage.removeItem(DEVICE); } catch { /* blocked */ } };

const waiting = () => pending().filter((r) => state.refused[r.id] !== r.u);
export const pendingCount = () => waiting().length;

/** As many changes as fit in one request. */
function batch(): Rec[] {
  const out: Rec[] = [];
  let size = 0;
  for (const r of waiting()) {
    const n = new TextEncoder().encode(JSON.stringify(r)).length + 1;
    if (n > MAX_RECORD) { state.refused[r.id] = r.u; continue; }
    if (out.length === MAX_CHANGES || size + n > MAX_BODY) break;
    out.push(r); size += n;
  }
  return out;
}
class Failure extends Error { constructor(readonly status: number, readonly code: string, readonly missing?: string[]) { super(code); } }
async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000), headers: init.body ? { "Content-Type": "application/json" } : undefined });
  const body = await res.json().catch(() => ({})) as T & { error?: string; missing?: string[] };
  if (!res.ok) throw new Failure(res.status, body.error ?? "error", body.missing);
  return body;
}
/** Push and pull until both sides match. */
async function exchange() {
  for (let i = 0; i < 1000; i++) {
    const sent = batch(), req: SyncRequest = { ...syncPoint(), changes: sent }, body = JSON.stringify(req);
    // keepalive lets a small request finish even if the app is closed right away.
    const res = await call<SyncResponse>("/api/sync", { method: "POST", body, keepalive: body.length < 20000 });
    if (res.reset) { restartSync(res.epoch); continue; }
    const no = new Set(res.rejected);
    if (no.size) set({ refused: { ...state.refused, ...Object.fromEntries(sent.filter((r) => no.has(r.id)).map((r) => [r.id, r.u])) } });
    applySync({ epoch: res.epoch, cursor: res.cursor, records: res.records, sent: sent.filter((r) => !no.has(r.id)) });
    if (!res.more && !waiting().length) return;
  }
}

let running: Promise<boolean> | null = null, timer: ReturnType<typeof setTimeout> | undefined, fails = 0, stopped = false;
/** One at a time; changes made meanwhile are picked up by the same run. Resolves to whether everything is in step. */
export function syncNow(): Promise<boolean> {
  if (stopped) return Promise.resolve(false);
  clearTimeout(timer);
  return (running ??= (async () => {
    set({ status: "syncing" });
    try {
      await exchange();
      fails = 0; remember("unlocked");
      set({ status: "synced", at: Date.now(), problem: undefined, missing: undefined });
      return true;
    } catch (e) {
      if (e instanceof Failure && e.status === 401) set({ phase: "locked", status: "error" });
      else if (e instanceof Failure && e.code === "not_configured") set({ status: "off", missing: e.missing });
      else {
        const server = e instanceof Failure;
        set({ status: server ? "error" : "offline", problem: server && e.code === "no_tables" ? "no_tables" : server ? "database" : undefined });
        schedule(Math.min(300000, 2000 * 2 ** fails++));
      }
      return false;
    } finally { running = null; }
  })());
}
function schedule(ms: number) { clearTimeout(timer); timer = setTimeout(() => void syncNow(), ms); }

/** Decides what this browser may show. Call once the local copy is loaded. */
export async function openApp() {
  if (device()) { set({ phase: "open" }); void syncNow(); return; }
  set({ phase: "connecting" });
  try {
    const s = await call<SessionInfo>("/api/session");
    if (!s.configured) { remember("local"); set({ phase: "open", status: "off", missing: s.missing, google: false }); }
    else if (!s.unlocked) set({ phase: "locked", google: !!s.google });
    else await firstSync();
  } catch {
    // Planner data from before sync existed is already here, so there is nothing to protect by waiting.
    if (all("series").length || all("task").length) { set({ phase: "open", status: "offline" }); schedule(5000); }
    else set({ phase: "unreachable" });
  }
}
/** A new device waits for its data, so it doesn't offer to set up a planner that already exists. */
async function firstSync() {
  set({ phase: "connecting" });
  const done = await syncNow();
  if (done || state.status === "off") set({ phase: "open" });
  else if (state.phase !== "locked") set({ phase: "unreachable" });
}
export async function unlock(passcode: string): Promise<"ok" | "wrong" | "too_many" | "failed"> {
  try { await call("/api/session", { method: "POST", body: JSON.stringify({ passcode }) }); } catch (e) {
    if (!(e instanceof Failure)) return "failed";
    if (e.code === "no_tables") set({ problem: "no_tables" });
    return e.status === 401 ? "wrong" : e.status === 429 ? "too_many" : "failed";
  }
  if (device() === "unlocked") { set({ phase: "open" }); void syncNow(); } else await firstSync();
  return "ok";
}
/** After Google returns, the Neon Auth cookie is enough to open the planner. */
export async function unlockGoogle(): Promise<"ok" | "failed"> {
  try {
    const s = await call<SessionInfo>("/api/session");
    if (!s.configured || !s.unlocked) return "failed";
  } catch { return "failed"; }
  if (device() === "unlocked") { set({ phase: "open" }); void syncNow(); } else await firstSync();
  return "ok";
}
/** Signs this browser out and removes its copy, but only once the server has everything. */
export async function lockDevice(): Promise<boolean> {
  if (!(await syncNow()) || pending().length) return false;
  await disablePush();
  try {
    const { authClient } = await import("@/lib/auth/client");
    await authClient.signOut().catch(() => {});
  } catch { /* Google sign-in is optional */ }
  try { await call("/api/session", { method: "DELETE" }); } catch { return false; }
  stopped = true; clearTimeout(timer); remember("");
  await wipeDevice();
  location.reload();
  return true;
}

/** Syncs shortly after a change, on return to the app, on reconnect, and each minute while in use. */
export function watch() {
  let used = Date.now(), changes: ReturnType<typeof setTimeout> | undefined;
  const live = () => state.phase === "open" && state.status !== "off";
  const onChange = () => {
    if (!live() || !waiting().length) return;
    clearTimeout(changes);
    // While offline or failing, the retry timer is already set.
    changes = setTimeout(() => { if (live() && waiting().length && (state.status === "synced" || state.status === "syncing")) void syncNow(); }, 800);
  };
  const back = () => { if (live()) { fails = 0; void syncNow(); } };
  const seen = () => { if (document.hidden) { saveNow(); if (live() && waiting().length) void syncNow(); } else { used = Date.now(); back(); } };
  // Going quiet after five idle minutes lets the database sleep.
  const touch = () => { const idle = Date.now() - used > 300000; used = Date.now(); if (idle) back(); };
  const every = setInterval(() => { if (!document.hidden && Date.now() - used < 300000 && live() && state.status === "synced") void syncNow(); }, 60000);
  const off = subscribe(onChange);
  addEventListener("online", back); document.addEventListener("visibilitychange", seen); addEventListener("pointerdown", touch, true); addEventListener("keydown", touch, true);
  return () => {
    off(); clearInterval(every); clearTimeout(changes); clearTimeout(timer);
    removeEventListener("online", back); document.removeEventListener("visibilitychange", seen); removeEventListener("pointerdown", touch, true); removeEventListener("keydown", touch, true);
  };
}
