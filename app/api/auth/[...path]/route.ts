import { asBrowserRedirect } from "@/lib/auth/google-start";
import { getNeonAuth } from "@/lib/auth/server";

type Ctx = { params: Promise<{ path: string[] }> };
const unavailable = async () => Response.json({ error: "not_configured" }, { status: 503 });

async function handle(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", req: Request, ctx: Ctx) {
  const auth = getNeonAuth();
  if (!auth) return unavailable();
  return asBrowserRedirect(req, await auth.handler()[method](req, ctx));
}

export const GET = (req: Request, ctx: Ctx) => handle("GET", req, ctx);
export const POST = (req: Request, ctx: Ctx) => handle("POST", req, ctx);
export const PUT = (req: Request, ctx: Ctx) => handle("PUT", req, ctx);
export const PATCH = (req: Request, ctx: Ctx) => handle("PATCH", req, ctx);
export const DELETE = (req: Request, ctx: Ctx) => handle("DELETE", req, ctx);
