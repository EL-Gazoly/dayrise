import { googleStartHtml, neonSocialSignInUrl, safeCallbackURL } from "@/lib/auth/google-start";
import { googleAuthReady } from "@/lib/auth/ready";

/** HTML bounce that POSTs to Neon Auth as a top-level navigation (Safari / iPhone OAuth cookies). */
export async function GET(request: Request) {
  if (!googleAuthReady()) return Response.json({ error: "not_configured" }, { status: 503 });
  const url = new URL(request.url);
  const origin = url.origin;
  const callbackURL = safeCallbackURL(url.searchParams.get("callbackURL"), origin);
  return new Response(googleStartHtml(neonSocialSignInUrl(process.env.NEON_AUTH_BASE_URL!), callbackURL), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
