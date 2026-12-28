import { send } from "@/lib/server/alerts";
import { db } from "@/lib/server/db";
import { failed, json } from "@/lib/server/http";
import { signedIn } from "@/lib/server/signed";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const who = await signedIn(req);
    if ("stop" in who) return who.stop;
    return json({ sent: await send(db(), who.user, { title: "Dayrise", body: "Notifications work.", tag: "test" }) });
  } catch (e) { return failed(e); }
}
