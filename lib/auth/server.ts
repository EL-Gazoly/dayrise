import { createNeonAuth, type NeonAuth } from "@neon/auth/next/server";
import { googleAuthReady } from "./ready";

export { googleAuthReady };

let instance: NeonAuth | undefined;

/** Created on first use, so tests and builds without Auth settings still load. */
export function getNeonAuth(): NeonAuth | null {
  if (!googleAuthReady()) return null;
  instance ??= createNeonAuth({
    baseUrl: process.env.NEON_AUTH_BASE_URL!,
    cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET!, sameSite: "lax" },
  });
  return instance;
}
