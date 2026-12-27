import { allowAttempt, checkPasscode, clearAttempts, clientKey, cookie, createSession, missingConfig, OWNER } from "@/lib/server/auth";
import { googleAuthReady } from "@/lib/auth/ready";
import { db } from "@/lib/server/db";
import { failed, guard, json } from "@/lib/server/http";
import { currentUser, signOutGoogle } from "@/lib/server/identity";
import type { SessionInfo } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const missing = missingConfig();
  if (missing.length) return json({ configured: false, missing } satisfies SessionInfo);
  const user = await currentUser(req);
  return json({ configured: true, unlocked: !!user, google: googleAuthReady() } satisfies SessionInfo);
}

/** Unlock with the passcode. */
export async function POST(req: Request) {
  const stop = guard(req);
  if (stop) return stop;
  const body = (await req.json().catch(() => null)) as { passcode?: unknown } | null;
  if (typeof body?.passcode !== "string" || body.passcode.length > 200) return json({ error: "bad_request" }, 400);
  try {
    const client = clientKey(req);
    if (!(await allowAttempt(db(), client))) return json({ error: "too_many" }, 429, { "Retry-After": "900" });
    if (!checkPasscode(body.passcode)) return json({ error: "wrong_passcode" }, 401);
    await clearAttempts(db(), client);
    return json({ ok: true }, 200, { "Set-Cookie": cookie(req, createSession(OWNER)) });
  } catch (e) { return failed(e); }
}

/** Lock this device. */
export async function DELETE(req: Request) {
  const stop = guard(req);
  if (stop) return stop;
  await signOutGoogle();
  return json({ ok: true }, 200, { "Set-Cookie": cookie(req, "") });
}
