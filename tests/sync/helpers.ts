import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { vi } from "vitest";
import type { Db } from "@/lib/server/db";

/**
 * Real Postgres either way: an in-process one by default, or the server at TEST_DATABASE_URL.
 * The tests empty its tables, so never point that at the database you use.
 */
const url = process.env.TEST_DATABASE_URL;
export const realServer = !!url;
const schema = readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8");
export async function openDb(): Promise<Db & { end(): Promise<void> }> {
  if (url) {
    const pool = new Pool({ connectionString: url, max: 10 });
    await pool.query(schema);
    return { query: (t, p) => pool.query(t, p) as never, end: () => pool.end() };
  }
  const lite = new PGlite();
  await lite.exec(schema);
  return { query: (t, p) => lite.query(t, p as unknown[]) as never, end: () => lite.close() };
}
export const empty = async (db: Db) => { for (const t of ["records", "sync_state", "login_attempts", "push_subscriptions", "alerts", "focus_alerts"]) await db.query(`delete from ${t}`); };

export const PASSCODE = "correct horse battery";
export const setEnv = () => { vi.stubEnv("DATABASE_URL", "postgres://unused"); vi.stubEnv("APP_PASSCODE", PASSCODE); vi.stubEnv("SESSION_SECRET", "s".repeat(44)); vi.stubEnv("NEON_AUTH_BASE_URL", ""); vi.stubEnv("NEON_AUTH_COOKIE_SECRET", ""); };

export const task = (id: string, title: string, u: number, more = {}) => ({ id, k: "task", date: "2026-03-11", title, status: "todo", ord: 1, u, ...more });
