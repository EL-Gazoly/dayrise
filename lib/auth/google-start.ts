/** Top-level Google OAuth start. A same-origin fetch stores Neon’s state cookie on the app host; Safari then fails the callback on neon.tech. */

export function neonSocialSignInUrl(baseUrl: string) {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL("sign-in/social", base).href;
}

/** Only same-origin URLs may be sent to Neon as OAuth callback / error targets. */
export function safeCallbackURL(candidate: string | null | undefined, origin: string) {
  if (!candidate) return origin;
  try {
    const url = new URL(candidate);
    if (url.origin !== origin) return origin;
    return url.href;
  } catch {
    return origin;
  }
}

function escapeAttr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Auto-submitting POST so the browser treats Neon Auth as a first-party document and keeps its OAuth cookies. */
export function googleStartHtml(action: string, callbackURL: string, errorCallbackURL = callbackURL) {
  const a = escapeAttr(action), c = escapeAttr(callbackURL), e = escapeAttr(errorCallbackURL);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="referrer" content="strict-origin-when-cross-origin"/>
<title>Continue with Google</title>
</head>
<body>
<form id="google-start" method="post" action="${a}">
<input type="hidden" name="provider" value="google"/>
<input type="hidden" name="callbackURL" value="${c}"/>
<input type="hidden" name="errorCallbackURL" value="${e}"/>
<button type="submit">Continue with Google</button>
</form>
<script>document.getElementById("google-start").submit()</script>
</body>
</html>`;
}

/**
 * Better Auth often returns 200 JSON `{ url, redirect: true }` with a Location header.
 * Document requests need a 302 so the browser follows it instead of showing JSON.
 */
export async function asBrowserRedirect(request: Request, response: Response) {
  const accept = request.headers.get("accept") ?? "";
  if (!accept.includes("text/html")) return response;
  if (response.status >= 300 && response.status < 400 && response.headers.get("location")) return response;
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) return response;
  let data: unknown;
  try { data = await response.clone().json(); } catch { return response; }
  if (!data || typeof data !== "object") return response;
  const body = data as { url?: unknown; redirect?: unknown };
  if (typeof body.url !== "string" || body.redirect !== true) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-type");
  headers.set("location", body.url);
  return new Response(null, { status: 302, headers });
}
