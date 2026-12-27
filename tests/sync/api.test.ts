import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { empty, openDb, PASSCODE, setEnv, task } from "./helpers";

let db: Awaited<ReturnType<typeof openDb>>;
vi.mock("@/lib/server/db", () => ({ db: () => db }));
import * as session from "@/app/api/session/route";
import { POST as syncPost } from "@/app/api/sync/route";
import { createSession } from "@/lib/server/auth";

beforeAll(async () => { db = await openDb(); });
afterAll(() => db.end());
beforeEach(async () => { setEnv(); await empty(db); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const req = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://dayrise.test/api/" + path, { method: "POST", body: JSON.stringify(body), headers: { host: "dayrise.test", origin: "https://dayrise.test", ...headers } });
const login = (passcode: unknown, headers = {}) => session.POST(req("session", { passcode }, headers));
const cookieOf = (r: Response) => r.headers.get("set-cookie")!.split(";")[0];
const push = (cookie?: string, headers = {}) => syncPost(req("sync", { epoch: null, cursor: 0, changes: [task("a", "x", 1)] }, { ...(cookie ? { cookie } : {}), ...headers }));
const count = async () => (await db.query("select * from records")).rows.length;

describe("passcode", () => {
  it("opens sync only with the right one", async () => {
    expect((await push()).status).toBe(401);
    expect((await login("wrong passcode")).status).toBe(401);
    expect(await count()).toBe(0);
    const ok = await login(PASSCODE);
    expect(ok.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
    expect((await push(cookieOf(ok))).status).toBe(200);
    expect((await db.query("select user_id from records")).rows).toEqual([{ user_id: "owner" }]);
  });
  it("refuses forged, altered and expired sessions, and all of them after the passcode changes", async () => {
    const good = cookieOf(await login(PASSCODE)), [name, token] = good.split("="), [body, sig] = token.split(".");
    const other = Buffer.from(JSON.stringify({ user: "someone", exp: 9e15 })).toString("base64url");
    for (const t of ["", "x", `${body}.`, `${other}.${sig}`, `${body}.${sig}.x`, createSession("owner", Date.now() - 91 * 864e5)]) expect((await push(`${name}=${t}`)).status, t).toBe(401);
    vi.stubEnv("APP_PASSCODE", "a new passcode");
    expect((await push(good)).status).toBe(401);
  });
  it("blocks a visitor after ten tries, parallel ones included, but not others", async () => {
    const from = (ip: string) => ({ "x-real-ip": ip });
    const codes = await Promise.all(Array.from({ length: 15 }, async () => (await login("nope", from("1.1.1.1"))).status));
    expect(codes.filter((c) => c === 401)).toHaveLength(10);
    expect((await login(PASSCODE, from("1.1.1.1"))).status).toBe(429);
    expect((await login(PASSCODE, from("2.2.2.2"))).status).toBe(200);
    await db.query("update login_attempts set window_ends = now() - interval '1 second'");
    expect((await login(PASSCODE, from("1.1.1.1"))).status).toBe(200);
  });
  it("renews a session that has been in use for a while", async () => {
    const r = await push("dayrise_session=" + createSession("owner", Date.now() - 30 * 864e5));
    expect(r.headers.get("set-cookie")).toContain("dayrise_session=");
    expect((await push(cookieOf(r))).headers.get("set-cookie")).toBeNull();
  });
});

describe("requests", () => {
  it("refuses other sites", async () => {
    const c = cookieOf(await login(PASSCODE));
    for (const origin of ["https://evil.test", "null"]) expect((await push(c, { origin })).status).toBe(403);
  });
  it("names missing settings without revealing values, and stays closed", async () => {
    vi.stubEnv("APP_PASSCODE", "short"); vi.stubEnv("DATABASE_URL", "");
    const r = await session.GET(new Request("https://dayrise.test/api/session"));
    expect(await r.json()).toEqual({ configured: false, missing: ["DATABASE_URL", "APP_PASSCODE"] });
    expect((await push()).status).toBe(503);
    expect((await login("short")).status).toBe(503);
  });
  it("answers malformed input with 400 and hides database errors", async () => {
    const c = cookieOf(await login(PASSCODE));
    expect((await syncPost(new Request("https://dayrise.test/api/sync", { method: "POST", body: "{", headers: { cookie: c } }))).status).toBe(400);
    expect((await login(5)).status).toBe(400);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "query").mockRejectedValue(new Error("password=hunter2 host=ep-x.neon.tech"));
    const r = await push(c);
    expect([r.status, await r.json()]).toEqual([500, { error: "database" }]);
    expect(log).toHaveBeenCalled();
  });
});
