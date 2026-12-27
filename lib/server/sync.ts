import "server-only";
import { clean } from "../records";
import type { SyncRequest, SyncResponse } from "../protocol";
import { MAX_CHANGES, MAX_RECORD } from "../protocol";
import type { Rec } from "../types";
import type { Db } from "./db";

export class BadRequest extends Error {}

export function parseRequest(x: unknown): SyncRequest {
  const b = x as Partial<SyncRequest> | null;
  if (!b || typeof b !== "object" || !Array.isArray(b.changes) || b.changes.length > MAX_CHANGES || !Number.isSafeInteger(b.cursor) || b.cursor! < 0
    || !(b.epoch === null || typeof b.epoch === "string")) throw new BadRequest("Malformed sync request");
  return b as SyncRequest;
}

/** Postgres can't store NUL or half an emoji (a length limit can cut one in two) in JSON; one would block the whole batch. */
function storable(x: unknown): unknown {
  if (typeof x === "string") return x.replaceAll("\0", "").toWellFormed();
  if (Array.isArray(x)) return x.map(storable);
  return x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [storable(k), storable(v)])) : x;
}

const PAGE = 1000, PAGE_BYTES = 3_000_000;

/** Saves the device's changes, then returns everything other devices changed since its cursor. */
export async function sync(db: Db, user: string, req: SyncRequest): Promise<SyncResponse> {
  const find = () => db.query<{ epoch: string; seq: string }>("select epoch::text, seq from sync_state where user_id = $1", [user]);
  let state = (await find()).rows[0];
  if (!state) {
    await db.query("insert into sync_state (user_id) values ($1) on conflict do nothing", [user]);
    state = (await find()).rows[0];
  }
  // A different epoch or a cursor from the future means the database was replaced or restored: the device starts over.
  if ((req.epoch !== null && req.epoch !== state.epoch) || req.cursor > Number(state.seq)) return { reset: true, epoch: state.epoch };

  const rejected: string[] = [], changes = new Map<string, Rec>();
  for (const x of req.changes) {
    const r = clean(x), id = (x as { id?: unknown } | null)?.id;
    if (!r || Buffer.byteLength(JSON.stringify(r)) > MAX_RECORD) { if (typeof id === "string") rejected.push(id); continue; }
    const seen = changes.get(r.id);
    if (!seen || r.u > seen.u) changes.set(r.id, storable(r) as Rec);
  }

  // By change number, not id: if another device replaces one of these before the read below, its version must be sent back.
  let saved: string[] = [];
  if (changes.size) {
    // One statement. Raising the counter locks this user's row until commit, so change numbers become visible
    // strictly in order and a device can never skip one that was still being written.
    const { rows } = await db.query<{ seq: string }>(
      `with input as (
         select r->>'id' as id, r->>'k' as kind, r as data, (r->>'u')::bigint as updated, row_number() over (order by r->>'id') as n
         from jsonb_array_elements($2::jsonb) as r
       ), bump as (
         update sync_state set seq = seq + (select count(*) from input), updated_at = now() where user_id = $1 returning seq
       )
       insert into records as old (user_id, id, kind, data, updated, seq)
       select $1, input.id, input.kind, input.data, input.updated, bump.seq - (select count(*) from input) + input.n from bump, input
       on conflict (user_id, id) do update
         set kind = excluded.kind, data = excluded.data, updated = excluded.updated, seq = excluded.seq, saved_at = now()
         where excluded.updated > old.updated
       returning seq`, [user, JSON.stringify([...changes.values()])]);
    saved = rows.map((r) => r.seq);
  }

  // The counter and the records come from one snapshot, so the cursor covers exactly what was read.
  const { rows } = await db.query<{ top: string; data: Rec | null; seq: string | null; more: boolean | null }>(
    `with page as (
       select data, seq, sum(octet_length(data::text)) over (order by seq) as bytes, row_number() over (order by seq) as n
       from (select data, seq from records where user_id = $1 and seq > $2 and not (seq = any($3::bigint[])) order by seq limit ${PAGE + 1}) as x
     ), fits as (select * from page where n = 1 or (n <= ${PAGE} and bytes <= ${PAGE_BYTES}))
     select s.seq as top, fits.data, fits.seq, (select count(*) from page) > (select count(*) from fits) as more
     from sync_state s left join fits on true where s.user_id = $1 order by fits.seq`, [user, req.cursor, saved]);
  const more = !!rows[0].more;
  return { epoch: state.epoch, records: rows.flatMap((r) => (r.data ? [r.data] : [])), cursor: Number(more ? rows.at(-1)!.seq : rows[0].top), more, rejected };
}
