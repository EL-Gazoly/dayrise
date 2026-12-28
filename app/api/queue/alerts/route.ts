import { handleCallback } from "@vercel/queue";
import { deliver, type Msg } from "@/lib/server/alerts";
import { db } from "@/lib/server/db";

/** Called only by the queue: Vercel gives routes with a queue trigger no public address. */
export const POST = handleCallback(async (msg: Msg) => { await deliver(db(), msg); });
