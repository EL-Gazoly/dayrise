import { plan } from "@/lib/server/alerts";
import { cookie, createSession } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { failed, guard, json } from "@/lib/server/http";
import { currentUser, plannerUser } from "@/lib/server/identity";
import { later } from "@/lib/server/later";
import { BadRequest, parseRequest, sync } from "@/lib/server/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const stop = guard(req);
  if (stop) return stop;
  const session = await currentUser(req);
  if (!session) return json({ error: "locked" }, 401);
  try {
    const body = parseRequest(await req.json().catch(() => null));
    const user = session.google ? await plannerUser(db(), session.user) : session.user;
    const result = await sync(db(), user, body);
    if (body.changes.length) later(plan(db(), user));
    return json(result, 200, session.renew ? { "Set-Cookie": cookie(req, createSession(session.user)) } : {});
  } catch (e) {
    return e instanceof BadRequest ? json({ error: "bad_request" }, 400) : failed(e);
  }
}
