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

-- Devices that asked for push notifications.
create table if not exists push_subscriptions (
  endpoint text primary key,
  user_id  text not null,
  p256dh   text not null,
  auth     text not null,
  tz       text not null,
  seen     timestamptz not null default now()
);

-- One row per queued alert, so it is queued once and sent once.
create table if not exists alerts (
  user_id text not null,
  id      text not null,
  at      bigint not null,
  sent    boolean not null default false,
  primary key (user_id, id, at)
);

-- The end of a running focus round or break. Pausing or stopping removes it.
create table if not exists focus_alerts (
  user_id text not null,
  ends_at bigint not null,
  title   text not null,
  body    text not null,
  primary key (user_id, ends_at)
);
