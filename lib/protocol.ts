import type { Rec } from "./types";

/** POST /api/sync, shared by the browser and the server. */
export interface SyncRequest {
  /** Identifies the server's copy of the data. Null on a device that has never synced. */
  epoch: string | null;
  /** The last change number this device has seen. */
  cursor: number;
  changes: Rec[];
}
export type SyncResponse =
  | { reset: true; epoch: string }
  | { reset?: undefined; epoch: string; cursor: number; records: Rec[]; more: boolean; rejected: string[] };
/** GET /api/session */
export type SessionInfo = { configured: true; unlocked: boolean; google?: boolean } | { configured: false; missing: string[] };

export const MAX_CHANGES = 500;
export const MAX_RECORD = 256 * 1024;
/** Vercel accepts request bodies up to 4.5 MB. */
export const MAX_BODY = 3_500_000;
