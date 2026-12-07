-- A run is one stop the demo operator funds and drives on Aevum. A funded run waiting for a visitor
-- is in the pool (status 'pooled'); the chain stays the source of truth for terms and money.
create table runs (
  id bigint generated always as identity primary key,
  public_id uuid not null unique default gen_random_uuid(),
  scenario text not null check (scenario in ('live', 'paid', 'held', 'revoked', 'zero', 'resolved')),
  agreement_id text not null unique check (agreement_id ~ '^0x[0-9a-f]{64}$'),
  status text not null check (status in ('pooled', 'claimed', 'arrived', 'departed', 'settled', 'held', 'failed')),
  visitor_hash text check (char_length(visitor_hash) = 64),
  created_at timestamptz not null default now(),
  opens_at timestamptz,
  claimed_at timestamptz,
  arrived_at_chain timestamptz,
  departed_at_chain timestamptz,
  finished_at timestamptz,
  payout_micros numeric(78, 0) check (payout_micros >= 0),
  refund_micros numeric(78, 0) check (refund_micros >= 0),
  error text check (char_length(error) <= 500)
);

create index runs_pool on runs (id) where status = 'pooled';
create index runs_claimed_at on runs (claimed_at) where claimed_at is not null;

-- Every confirmed transaction behind a run, with the timings shown on receipts and in the README.
create table run_steps (
  run_id bigint not null references runs (id),
  step text not null check (step in ('fund', 'scope', 'arrival', 'departure', 'candidate', 'settle', 'recycle', 'revoke', 'manual', 'dispute', 'resolve')),
  tx_hash text not null unique check (tx_hash ~ '^0x[0-9a-f]{64}$'),
  block_number bigint not null check (block_number > 0),
  gas_used bigint not null check (gas_used > 0),
  submitted_at timestamptz not null,
  confirmed_at timestamptz not null check (confirmed_at >= submitted_at),
  primary key (run_id, step)
);

