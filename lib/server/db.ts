import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

export interface Db { query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }> }

let pool: Pool | undefined;
/** Created on first use, so building the app never needs a database. */
export function db(): Db {
  if (!pool) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 });
    pool.on("error", (e) => console.error("Idle database connection failed:", e.message));
    attachDatabasePool(pool); // lets Vercel close idle connections before it pauses the function
  }
  const p = pool;
  return { query: <T>(text: string, params?: unknown[]) => p.query(text, params) as unknown as Promise<{ rows: T[] }> };
}
