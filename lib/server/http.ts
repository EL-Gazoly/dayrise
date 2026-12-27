import "server-only";
import { missingConfig } from "./auth";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Stops requests other sites could send on the person's behalf. */
export function guard(req: Request): Response | null {
  const missing = missingConfig();
  if (missing.length) return json({ error: "not_configured", missing }, 503);
  const origin = req.headers.get("origin");
  if (origin && URL.canParse(origin) && new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) return json({ error: "forbidden" }, 403);
  if (origin && !URL.canParse(origin)) return json({ error: "forbidden" }, 403);
  return null;
}
/** Logs the cause on the server and tells the browser only that it failed. */
export function failed(e: unknown) {
  const { code, message } = e as { code?: string; message?: string };
  console.error("Database request failed:", code ?? "", code === "42P01" ? "tables are missing, run db/schema.sql" : message);
  return json({ error: code === "42P01" ? "no_tables" : "database" }, 500);
}
