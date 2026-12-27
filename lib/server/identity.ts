import "server-only";
import { googleAuthReady } from "@/lib/auth/ready";
import { OWNER, readSession } from "./auth";
import type { Db } from "./db";

export type SignedIn = { user: string; renew: boolean; google: boolean };

/** Passcode sessions stay on the original owner. Google sessions use the Neon Auth user id. */
export async function currentUser(req: Request): Promise<SignedIn | null> {
  const pass = readSession(req);
  if (pass) return { ...pass, google: false };
  if (!googleAuthReady()) return null;
  const { getNeonAuth } = await import("@/lib/auth/server");
  const auth = getNeonAuth();
  if (!auth) return null;
  const { data } = await auth.getSession();
  const id = data?.user?.id;
  if (typeof id !== "string" || !id) return null;
  return { user: id, renew: false, google: true };
}

/**
 * The first Google account to sync inherits the passcode planner, so existing data is not stranded
 * under `owner`. Later accounts get their own empty planner.
 */
export async function plannerUser(db: Db, user: string) {
  if (user === OWNER) return OWNER;
  const mine = await db.query("select 1 from sync_state where user_id = $1", [user]);
  if (mine.rows.length) return user;
  const claimed = await db.query("select 1 from sync_state where user_id <> $1 limit 1", [OWNER]);
  if (claimed.rows.length) return user;
  const owner = await db.query("select 1 from sync_state where user_id = $1", [OWNER]);
  if (!owner.rows.length) return user;
  await db.query("update records set user_id = $1 where user_id = $2", [user, OWNER]);
  await db.query("update sync_state set user_id = $1 where user_id = $2", [user, OWNER]);
  return user;
}

export async function signOutGoogle() {
  if (!googleAuthReady()) return;
  const { getNeonAuth } = await import("@/lib/auth/server");
  const auth = getNeonAuth();
  if (!auth) return;
  await auth.signOut().catch(() => {});
}
