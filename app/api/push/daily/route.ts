import { plan } from "@/lib/server/alerts";
import { db } from "@/lib/server/db";
import { failed, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Once a day, so alerts keep coming when the app isn't opened. Vercel sends the secret. */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return json({ error: "locked" }, 401);
  try {
    const { rows } = await db().query<{ user_id: string }>("select distinct user_id from push_subscriptions");
    for (const r of rows) await plan(db(), r.user_id);
    return json({ ok: true });
  } catch (e) { return failed(e); }
}
