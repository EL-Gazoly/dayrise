import "server-only";
import { db } from "./db";
import { guard, json } from "./http";
import { currentUser, plannerUser } from "./identity";

/** The signed-in planner, or the response that turns the request away. */
export async function signedIn(req: Request): Promise<{ user: string } | { stop: Response }> {
  const stop = guard(req);
  if (stop) return { stop };
  const session = await currentUser(req);
  if (!session) return { stop: json({ error: "locked" }, 401) };
  return { user: session.google ? await plannerUser(db(), session.user) : session.user };
}
