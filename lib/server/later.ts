import "server-only";
import { waitUntil } from "@vercel/functions";

/** Finishes after the response has gone. A failure is logged and never breaks the request. */
export const later = (work: Promise<unknown>) => waitUntil(work.catch((e) => console.error("Alerts:", (e as Error).message)));
