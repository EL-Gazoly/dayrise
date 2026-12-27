// Creates the tables: DATABASE_URL="postgresql://…" npm run db:setup
import { readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) { console.error("Set DATABASE_URL first."); process.exit(1); }
const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await client.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  console.log("Tables are ready.");
} catch (e) {
  console.error("Could not set up the database:", e.message);
  process.exitCode = 1;
} finally { await client.end().catch(() => {}); }
