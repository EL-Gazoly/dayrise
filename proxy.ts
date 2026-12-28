import { getNeonAuth } from "@/lib/auth/server";
import { NextResponse, type NextRequest } from "next/server";

/** Dayrise is one page with its own lock screen. APIs check the session themselves so the passcode still works. */
export default function proxy(req: NextRequest) {
  const auth = getNeonAuth();
  if (!auth) return NextResponse.next();
  return auth.middleware({
    loginUrl: "/",
    publicRoutes: ["/", "/api/session", "/api/sync", "/api/push", "/api/push/test", "/api/push/focus", "/api/push/daily"],
  })(req);
}

export const config = {
  matcher: ["/((?!api/queue|_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:png|svg)$).*)"],
};
