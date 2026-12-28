import { focus, type FocusInput } from "@/lib/server/alerts";
import { db } from "@/lib/server/db";
import { failed, json } from "@/lib/server/http";
import { signedIn } from "@/lib/server/signed";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const who = await signedIn(req);
    if ("stop" in who) return who.stop;
    const b = (await req.json().catch(() => null)) as { endsAt?: unknown; title?: unknown; body?: unknown; cancel?: unknown } | null;
    const input: FocusInput | null = Number.isSafeInteger(b?.cancel) ? { cancel: b!.cancel as number }
      : Number.isSafeInteger(b?.endsAt) && typeof b!.title === "string" && typeof b!.body === "string" ? { endsAt: b!.endsAt as number, title: b!.title.slice(0, 200), body: b!.body.slice(0, 300) } : null;
    if (!input) return json({ error: "bad_request" }, 400);
    await focus(db(), who.user, input);
    return json({ ok: true });
  } catch (e) { return failed(e); }
}
