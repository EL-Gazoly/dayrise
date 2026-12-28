import { EVENING, MORNING } from "./alerts";
import { today } from "./dates";
import { clean } from "./records";
import type { Kind, KindMap, Rec, Settings } from "./types";

/**
 * State is a flat map of records merged newest-wins. It lives in localStorage with an
 * IndexedDB mirror, and falls back to memory when the browser blocks both.
 */
const KEY = "dayrise-v1";
const DEFAULTS = {
  theme: "auto" as "auto" | "light" | "dark", weekStart: 1, top3: true, dayFrom: 7, dayTo: 22, work: 25, short: 5, long: 15,
  sound: true, remind: false, morning: MORNING, evening: EVENING,
};

let recs: Record<string, Rec> = {};
let version = 0;
let cache = new Map<string, unknown>();
let idb: IDBDatabase | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let persisted = true;
const listeners = new Set<() => void>();

export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
const live = (r?: Rec) => !!r && !r.void && !r.del;

/* ---------- reading ---------- */
export const raw = (id: string): Rec | undefined => recs[id];
export function get<K extends Kind>(kind: K, id?: string): KindMap[K] | undefined {
  const r = id === undefined ? undefined : recs[id];
  return r && live(r) && r.k === kind ? (r as KindMap[K]) : undefined;
}
/** Cached until the next change. Also keyed by day, because streaks and leftovers depend on today. */
export function memo<T>(name: string, f: () => T): T {
  const k = today() + name;
  if (!cache.has(k)) cache.set(k, f());
  return cache.get(k) as T;
}
export const all = <K extends Kind>(kind: K): KindMap[K][] =>
  memo("all:" + kind, () => Object.values(recs).filter((r) => r.k === kind && live(r)) as KindMap[K][]);
/** Every record of a kind, deleted ones included. */
export const records = <K extends Kind>(kind: K): KindMap[K][] => Object.values(recs).filter((r) => r.k === kind) as KindMap[K][];
export const settings = () => ({ ...DEFAULTS, ...(get("settings", "settings") as Partial<Settings> | undefined) });
export const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const getVersion = () => version;
export const isPersisted = () => persisted;
function changed() { version++; cache = new Map(); listeners.forEach((f) => f()); }

/* ---------- writing ---------- */
type Step = [string, Rec | undefined][];
let trail: Step | null = null;
const undoStack: Step[] = [];

export function put<K extends Kind>(kind: K, id: string, patch: Partial<Omit<KindMap[K], "id" | "k" | "u">>) {
  const prev = recs[id];
  const next = { ...(live(prev) ? prev : {}), ...patch, id, k: kind, u: Math.max(Date.now(), (prev?.u ?? 0) + 1) } as Record<string, unknown>;
  for (const f of Object.keys(next)) if (next[f] === undefined) delete next[f];
  recs[id] = next as unknown as Rec;
  trail?.push([id, prev]);
  // Inside a transaction readers need fresh caches, but the UI is told once at the end.
  if (trail) { version++; cache = new Map(); } else changed();
  saveSoon();
  return recs[id] as KindMap[K];
}
export function remove(id: string) {
  const r = recs[id];
  if (r) put(r.k, id, { ...r, del: 1 });
}
/** Groups writes into one undo step. Returns whether anything changed. */
export function transact(fn: () => void) {
  if (trail) { fn(); return true; }
  const t: Step = (trail = []);
  try { fn(); } finally { trail = null; }
  if (t.length) { undoStack.push(t); if (undoStack.length > 50) undoStack.shift(); }
  changed();
  return t.length > 0;
}
export function undo() {
  const t = undoStack.pop();
  if (!t) return false;
  const seen = new Set<string>();
  for (const [id, prev] of t) {
    if (seen.has(id)) continue;
    seen.add(id);
    const u = Math.max(Date.now(), recs[id].u + 1);
    recs[id] = prev ? { ...prev, u } : ({ id, k: recs[id].k, date: (recs[id] as { date?: string }).date, void: 1, u } as Rec);
  }
  changed(); saveSoon();
  return true;
}

/* ---------- merge, import ---------- */
export function merge(list: unknown[]) {
  let n = 0;
  for (const x of list) {
    const r = clean(x);
    if (r && (!recs[r.id] || r.u > recs[r.id].u)) { recs[r.id] = r; n++; }
  }
  if (n) changed();
  return n;
}
export const serialize = () => JSON.stringify({ app: "dayrise", v: 1, savedAt: Date.now(), recs: Object.values(recs) });

/** "merge" keeps the newest version of each item; "replace" makes the app match the file exactly. */
export function importJSON(text: string, mode: "merge" | "replace") {
  const data = JSON.parse(text) as { app?: string; recs?: unknown };
  if (data?.app !== "dayrise" || !Array.isArray(data.recs)) throw new Error("not a Dayrise backup");
  const list = data.recs.map(clean).filter((r): r is Rec => !!r);
  if (mode === "merge") {
    const n = merge(list); saveNow();
    return n;
  }
  const u = Date.now(), keep = new Set(list.map((r) => r.id));
  for (const id of Object.keys(recs)) if (!keep.has(id)) recs[id] = { id, k: recs[id].k, del: 1, u: Math.max(u, recs[id].u + 1) } as Rec;
  for (const r of list) recs[r.id] = { ...r, u: Math.max(u, (recs[r.id]?.u ?? 0) + 1) };
  undoStack.length = 0; changed(); saveNow();
  return list.length;
}
export const eraseAll = () => importJSON(JSON.stringify({ app: "dayrise", recs: [] }), "replace");

/* ---------- what the server has ---------- */
/**
 * Saved in the same write as the records, so the cursor never claims changes this copy doesn't hold.
 * `acked` is the newest version of each record known to be on the server; anything newer here is pending.
 */
interface SyncMeta { epoch: string | null; cursor: number; acked: Record<string, number>; v?: number }
/** Raise when records gain something an older app would drop: each device then fetches everything once more. */
const DATA = 3;
const noMeta = (): SyncMeta => ({ epoch: null, cursor: 0, acked: {}, v: DATA });
let meta = noMeta();
export const syncPoint = () => ({ epoch: meta.epoch, cursor: meta.cursor });
export const pending = () => Object.values(recs).filter((r) => !(meta.acked[r.id] >= r.u));
const ack = (id: string, u: number) => { meta.acked[id] = Math.max(meta.acked[id] ?? 0, u); };
/** The server's copy was replaced: send and fetch everything again. */
export function restartSync(epoch: string) { meta = { ...noMeta(), epoch }; saveNow(); }
export function applySync(o: { epoch: string; cursor: number; records: unknown[]; sent: Rec[] }) {
  const news = new Set<string>();
  for (const x of o.records) {
    const r = clean(x);
    if (!r) continue;
    const mine = recs[r.id];
    if (!mine || r.u > mine.u) news.add(r.id);
    if (!mine || r.u >= mine.u) recs[r.id] = r; // on a tie the server's copy wins, so every device settles on the same one
    ack(r.id, r.u);
  }
  o.sent.forEach((r) => ack(r.id, r.u));
  meta.epoch = o.epoch; meta.cursor = o.cursor;
  if (news.size) {
    // Undo must not bring back a version that another device has since replaced.
    undoStack.forEach((step, i) => { undoStack[i] = step.filter(([id]) => !news.has(id)); });
    changed();
  }
  saveNow();
  return news.size;
}
/** Combines the bookkeeping of two saved copies whose records have been merged. */
export function adoptMeta(x: unknown) {
  const m = x as SyncMeta | undefined;
  if (typeof m?.epoch !== "string" || !Number.isSafeInteger(m.cursor) || !m.acked) return;
  if (meta.epoch && meta.epoch !== m.epoch) { meta = noMeta(); return; }
  meta.epoch = m.epoch; meta.cursor = Math.max(meta.cursor, m.v === DATA ? m.cursor : 0);
  for (const id in m.acked) ack(id, Number(m.acked[id]) || 0);
}
let wiped = false;
/** Removes the copy in this browser. The page must reload afterwards. */
export async function wipeDevice() {
  wiped = true; clearTimeout(saveTimer);
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("dayrise")) localStorage.removeItem(k); } catch { /* blocked */ }
  if (idb) await new Promise<void>((res) => { const t = idb!.transaction("kv", "readwrite"); t.objectStore("kv").clear(); t.oncomplete = t.onerror = t.onabort = () => res(); });
}

/* ---------- persistence ---------- */
export function saveNow() {
  clearTimeout(saveTimer);
  if (wiped || typeof window === "undefined") return;
  const s = JSON.stringify({ app: "dayrise", v: 1, savedAt: Date.now(), recs: Object.values(recs), sync: meta });
  let kept = false;
  try { localStorage.setItem(KEY, s); kept = true; } catch { /* full or blocked */ }
  if (idb) try { idb.transaction("kv", "readwrite").objectStore("kv").put(s, KEY); kept = true; } catch { /* closed */ }
  if (kept !== persisted) { persisted = kept; version++; listeners.forEach((f) => f()); }
}
function saveSoon() {
  if (typeof window === "undefined") return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 120);
}
function openDB(): Promise<IDBDatabase | null> {
  return Promise.race([
    new Promise<IDBDatabase | null>((res) => {
      const q = indexedDB.open(KEY, 1);
      q.onupgradeneeded = () => q.result.createObjectStore("kv");
      q.onsuccess = () => res(q.result);
      q.onerror = q.onblocked = () => res(null);
    }),
    new Promise<null>((r) => setTimeout(() => r(null), 1500)),
  ]);
}
export async function load() {
  const read = (s: unknown) => { try { if (typeof s === "string") { const d = JSON.parse(s); merge(d.recs); adoptMeta(d.sync); } } catch { /* unreadable copy: the other one may be fine */ } };
  try { read(localStorage.getItem(KEY)); } catch { /* blocked */ }
  try {
    idb = await openDB();
    if (idb) read(await new Promise((res) => {
      const q = idb!.transaction("kv").objectStore("kv").get(KEY);
      q.onsuccess = () => res(q.result);
      q.onerror = () => res(null);
    }));
  } catch { idb = null; }
  navigator.storage?.persist?.().catch(() => {});
}
/** Keeps other open tabs current and flushes before the page goes away. */
export function connect() {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    if (!e.newValue) { wiped = true; location.reload(); return; } // locked from another tab
    try {
      const d = JSON.parse(e.newValue) as { recs: unknown[]; sync?: SyncMeta };
      merge(d.recs);
      // Only what the server holds, not the cursor: this tab still fetches for itself.
      if (d.sync?.epoch && d.sync.epoch === meta.epoch) for (const id in d.sync.acked) ack(id, d.sync.acked[id]);
    } catch { /* ignore */ }
  };
  const flush = () => saveNow();
  const onHide = () => { if (document.hidden) flush(); };
  addEventListener("storage", onStorage); addEventListener("pagehide", flush); document.addEventListener("visibilitychange", onHide);
  return () => { removeEventListener("storage", onStorage); removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onHide); };
}
/** Tests only. */
export const reset = () => { recs = {}; meta = noMeta(); undoStack.length = 0; changed(); };
