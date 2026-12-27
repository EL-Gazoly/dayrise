/** True when this server can talk to Neon Auth. */
export function googleAuthReady(env: NodeJS.ProcessEnv = process.env) {
  return !!env.NEON_AUTH_BASE_URL && (env.NEON_AUTH_COOKIE_SECRET?.length ?? 0) >= 32;
}
