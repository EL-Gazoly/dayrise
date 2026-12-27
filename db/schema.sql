-- Dayrise tables. Safe to run more than once.

-- One row per user: a stable id for this copy of the data, and a counter that numbers every accepted change.
create table if not exists sync_state (
  user_id    text primary key,
  epoch      uuid not null default gen_random_uuid(),
  seq        bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists records (
  user_id    text not null,
  id         text not null,
  kind       text not null,
  data       jsonb not null,
  updated    bigint not null,          -- when the device changed it, ms. The highest wins.
  seq        bigint not null,          -- position in this user's change list; devices ask for "everything after n"
  saved_at   timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists records_by_seq on records (user_id, seq);

-- Slows down passcode guessing.
create table if not exists login_attempts (
  client      text primary key,
  tries       integer not null,
  window_ends timestamptz not null
);
