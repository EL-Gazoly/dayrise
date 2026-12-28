import { beforeEach, describe, expect, it, vi } from "vitest";
import { pushFocus, remindOn, setRemind } from "@/lib/push";
import { put, reset } from "@/lib/store";

const mem = new Map<string, string>(), calls: { endsAt?: number; cancel?: number }[] = [];
beforeEach(() => {
  reset(); mem.clear(); calls.length = 0;
  vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("fetch", async (_: string, o: { body: string }) => { calls.push(JSON.parse(o.body)); return Response.json({ ok: true }); });
});
const done = () => new Promise((r) => setTimeout(r, 20));

describe("focus push", () => {
  const round = (endsAt: number) => ({ endsAt, title: "t", body: "b" });
  it("cancels a paused round, but not one that has just finished", async () => {
    mem.set("dayrise-pushed", "1");
    const later = Date.now() + 60000;
    pushFocus(round(later)); pushFocus(null); await done();
    expect(calls).toEqual([round(later), { cancel: later }]);
    calls.length = 0;
    const past = Date.now() - 100;
    mem.set("dayrise-focus-push", String(past));
    pushFocus(null); await done();
    expect(calls).toEqual([]);
  });
});

describe("Notify me", () => {
  it("is off where the browser has not allowed it, whatever other devices chose", () => {
    put("settings", "settings", { remind: true });
    expect(remindOn()).toBe(true);
    vi.stubGlobal("Notification", { permission: "default" });
    expect(remindOn()).toBe(false);
    setRemind(true);
    expect(remindOn()).toBe(false);
  });
});
