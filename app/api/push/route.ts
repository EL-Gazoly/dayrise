import { plan, publicKey, subscribe, unsubscribe, type Sub } from "@/lib/server/alerts";
import { db } from "@/lib/server/db";
import { failed, json } from "@/lib/server/http";
import { later } from "@/lib/server/later";
import { signedIn } from "@/lib/server/signed";

export const dynamic = "force-dynamic";

/** The key a browser needs to subscribe. Null when push isn't set up. */
export const GET = () => json({ key: publicKey() });

const zone = (tz: unknown): tz is string => {
  try { return typeof tz === "string" && !!new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { return false; }
};
const valid = (s?: Sub) => !!s && typeof s.endpoint === "string" && s.endpoint.startsWith("https://") && s.endpoint.length < 2000
  && typeof s.keys?.p256dh === "string" && typeof s.keys?.auth === "string";

export async function POST(req: Request) {
  try {
    const who = await signedIn(req);
    if ("stop" in who) return who.stop;
    const body = (await req.json().catch(() => null)) as { subscription?: Sub; tz?: unknown } | null;
    if (!valid(body?.subscription) || !zone(body!.tz)) return json({ error: "bad_request" }, 400);
    if (!publicKey()) return json({ error: "not_configured" }, 503);
    await subscribe(db(), who.user, body!.subscription!, body!.tz as string);
    later(plan(db(), who.user));
    return json({ ok: true });
  } catch (e) { return failed(e); }
}

export async function DELETE(req: Request) {
  try {
    const who = await signedIn(req);
    if ("stop" in who) return who.stop;
    const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
    if (typeof body?.endpoint !== "string") return json({ error: "bad_request" }, 400);
    await unsubscribe(db(), who.user, body.endpoint);
    return json({ ok: true });
  } catch (e) { return failed(e); }
}
