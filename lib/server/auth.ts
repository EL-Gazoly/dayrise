import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Db } from "./db";

export const COOKIE = "dayrise_session";
/** The only account for now. When accounts arrive, signing in puts that person's id in the session instead. */
export const OWNER = "owner";
const DAYS = 90, DAY = 864e5, MAX_TRIES = 10;

/** Names of settings that are missing or too weak. Sync stays off until this is empty. */
export function missingConfig(env: NodeJS.ProcessEnv = process.env) {
  const out: string[] = [];
  if (!env.DATABASE_URL) out.push("DATABASE_URL");
  if ((env.APP_PASSCODE?.length ?? 0) < 8) out.push("APP_PASSCODE");
  if ((env.SESSION_SECRET?.length ?? 0) < 32) out.push("SESSION_SECRET");
  return out;
}
const mac = (key: string | Buffer, s: string) => createHmac("sha256", key).update(s).digest();
/** Depends on the passcode too, so changing the passcode signs every device out. */
const signingKey = () => mac(process.env.SESSION_SECRET!, "session:" + process.env.APP_PASSCODE!);
export const checkPasscode = (s: string) => timingSafeEqual(mac(process.env.SESSION_SECRET!, s), mac(process.env.SESSION_SECRET!, process.env.APP_PASSCODE!));

export function createSession(user: string, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ user, exp: now + DAYS * DAY })).toString("base64url");
  return `${body}.${mac(signingKey(), body).toString("base64url")}`;
}
export function readSession(req: Request, now = Date.now()): { user: string; renew: boolean } | null {
  const token = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  const [body, sig, extra] = token?.split(".") ?? [];
  if (!body || !sig || extra !== undefined) return null;
  const given = Buffer.from(sig, "base64url"), want = mac(signingKey(), body);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const { user, exp } = JSON.parse(Buffer.from(body, "base64url").toString()) as { user?: unknown; exp?: unknown };
    if (typeof user !== "string" || !user || typeof exp !== "number" || exp <= now) return null;
    return { user, renew: exp - now < (DAYS - 7) * DAY };
  } catch { return null; }
}
export function cookie(req: Request, value: string) {
  const https = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol).startsWith("https");
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${value ? DAYS * 86400 : 0}${https ? "; Secure" : ""}`;
}

/** Vercel sets x-real-ip itself, so a visitor can't fake it. Stored only as a hash. */
export function clientKey(req: Request) {
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  // One home or phone gets a whole IPv6 /64, so count that as one visitor.
  return mac(process.env.SESSION_SECRET!, ip.includes(":") && !ip.includes(".") ? ip.split(":").slice(0, 4).join(":") : ip).toString("hex");
}
/** Counts the attempt before the passcode is checked, so parallel guesses can't slip through. */
export async function allowAttempt(db: Db, client: string) {
  const { rows } = await db.query<{ tries: number }>(
    `insert into login_attempts as a (client, tries, window_ends) values ($1, 1, now() + interval '15 minutes')
     on conflict (client) do update set
       tries = case when a.window_ends < now() then 1 else a.tries + 1 end,
       window_ends = case when a.window_ends < now() then excluded.window_ends else a.window_ends end
     returning tries`, [client]);
  return rows[0].tries <= MAX_TRIES;
}
export const clearAttempts = (db: Db, client: string) => db.query("delete from login_attempts where client = $1 or window_ends < now()", [client]);
