-- S2: Seaport order book.
--
-- Seaport orders are signed off-chain and only touch the chain when someone
-- fills or cancels them, so the order book lives here. This migration adds:
--   * marketplace_fee_config: the marketplace fee in force per chain (bps and
--     recipient). Changing it needs no redeploy; orders already signed keep
--     the fee they were signed with.
--   * seaport_orders: one row per signed order (listing, token offer or
--     collection offer) with the full signed components and the signature,
--     so any buyer can fill it.
--   * service-role-only writers: seaport_save_order (the server route, after
--     it has checked signature, owner, approval and balance) and
--     seaport_record_fill / seaport_record_cancel /
--     seaport_record_counter / seaport_expire_orders (the indexer, S3).
--   * seaport_collection_floor: cheapest active, unexpired listing.
-- Everyone may read both tables (the order book is public, like on any
-- Seaport marketplace). Nobody but service_role may write.
-- The legacy listings/token_bids/collection_bids tables are untouched.
-- Re-runnable: IF NOT EXISTS, CREATE OR REPLACE, idempotent REVOKE/GRANT.

begin;

set local lock_timeout = '5s';

create table if not exists public.marketplace_fee_config (
  chain_id integer primary key,
  fee_bps smallint not null check (fee_bps between 0 and 1000),
  fee_recipient text not null check (fee_recipient ~ '^0x[0-9a-f]{40}$'),
  updated_at timestamptz not null default now()
);

create table if not exists public.seaport_orders (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null,
  order_hash text not null check (order_hash ~ '^0x[0-9a-f]{64}$'),
  seaport_address text not null check (seaport_address ~ '^0x[0-9a-f]{40}$'),
  kind text not null check (kind in ('listing', 'token_offer', 'collection_offer')),
  offerer text not null check (offerer ~ '^0x[0-9a-f]{40}$'),
  collection_address text not null check (collection_address ~ '^0x[0-9a-f]{40}$'),
  -- null for collection offers
  token_id text check (token_id ~ '^[0-9]{1,78}$'),
  -- listing: total price paid by the buyer; offers: price per token
  price numeric(78,0) not null check (price > 0),
  currency text not null check (currency ~ '^0x[0-9a-f]{40}$'),
  quantity bigint not null default 1 check (quantity >= 1),
  filled_quantity bigint not null default 0,
  -- per token, in the order currency
  fee_amount numeric(78,0) not null check (fee_amount >= 0),
  royalty_amount numeric(78,0) not null default 0 check (royalty_amount >= 0),
  counter numeric(78,0) not null check (counter >= 0),
  start_time timestamptz not null,
  end_time timestamptz not null,
  components jsonb not null,
  signature text not null check (signature ~ '^0x[0-9a-f]+$'),
  status text not null default 'active'
    check (status in ('active', 'filled', 'cancelled', 'expired', 'invalid')),
  status_reason text,
  last_tx_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seaport_orders_chain_hash_key unique (chain_id, order_hash),
  constraint seaport_orders_times_check check (end_time > start_time),
  constraint seaport_orders_token_check check ((kind = 'collection_offer') = (token_id is null)),
  constraint seaport_orders_single_quantity_check check (kind = 'collection_offer' or quantity = 1),
  constraint seaport_orders_filled_check check (filled_quantity between 0 and quantity)
);

create index if not exists seaport_orders_active_collection_idx
  on public.seaport_orders (chain_id, collection_address, kind, price)
  where status = 'active';
create index if not exists seaport_orders_active_token_idx
  on public.seaport_orders (chain_id, collection_address, token_id)
  where status = 'active';
create index if not exists seaport_orders_offerer_idx
  on public.seaport_orders (chain_id, offerer, status);
create index if not exists seaport_orders_active_end_idx
  on public.seaport_orders (end_time)
  where status = 'active';

alter table public.marketplace_fee_config enable row level security;
alter table public.seaport_orders enable row level security;

drop policy if exists "Public fee config" on public.marketplace_fee_config;
create policy "Public fee config" on public.marketplace_fee_config
  for select to anon, authenticated using (true);
drop policy if exists "Public seaport orders" on public.seaport_orders;
create policy "Public seaport orders" on public.seaport_orders
  for select to anon, authenticated using (true);

revoke all on table public.marketplace_fee_config from public, anon, authenticated;
revoke all on table public.seaport_orders from public, anon, authenticated;
grant select on table public.marketplace_fee_config to anon, authenticated;
grant select on table public.seaport_orders to anon, authenticated;
grant all on table public.marketplace_fee_config to service_role;
grant all on table public.seaport_orders to service_role;

-- Stores an order the server has already validated. Repeats the checks that
-- only need the database (fee in force, known owner, expiry) so a bug in the
-- route cannot lower the fee or list someone else's token. Returns the row id;
-- saving the same order twice returns the existing id.
create or replace function public.seaport_save_order(p_order jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_chain integer := (p_order->>'chain_id')::integer;
  v_hash text := lower(p_order->>'order_hash');
  v_kind text := p_order->>'kind';
  v_offerer text := lower(p_order->>'offerer');
  v_collection text := lower(p_order->>'collection_address');
  v_token text := p_order->>'token_id';
  v_price numeric := (p_order->>'price')::numeric;
  v_quantity bigint := coalesce((p_order->>'quantity')::bigint, 1);
  v_fee numeric := (p_order->>'fee_amount')::numeric;
  v_end timestamptz := to_timestamp((p_order->>'end_time')::numeric);
  v_cfg public.marketplace_fee_config;
  v_owner text;
  v_id uuid;
begin
  if v_chain is null or v_hash is null or v_kind is null or v_price is null or v_fee is null then
    raise exception 'Invalid order: missing fields' using errcode = '22023';
  end if;

  select * into v_cfg from public.marketplace_fee_config where chain_id = v_chain;
  if not found then
    raise exception 'Chain % is not open for trading', v_chain using errcode = '22023';
  end if;
  if v_fee < floor(v_price * v_cfg.fee_bps / 10000) then
    raise exception 'Invalid order: fee below % bps', v_cfg.fee_bps using errcode = '22023';
  end if;
  if v_end <= now() then
    raise exception 'Invalid order: expired' using errcode = '22023';
  end if;

  if v_kind = 'listing' then
    select lower(owner_wallet) into v_owner
      from public.nfts
     where chain_id = v_chain and lower(collection_address) = v_collection and token_id = v_token
     limit 1;
    if v_owner is not null and v_owner <> v_offerer then
      raise exception 'Forbidden: Wallet does not own this token' using errcode = '42501';
    end if;
  end if;

  insert into public.seaport_orders (
    chain_id, order_hash, seaport_address, kind, offerer, collection_address, token_id,
    price, currency, quantity, fee_amount, royalty_amount, counter,
    start_time, end_time, components, signature
  ) values (
    v_chain, v_hash, lower(p_order->>'seaport_address'), v_kind, v_offerer, v_collection, v_token,
    v_price, lower(p_order->>'currency'), v_quantity, v_fee,
    coalesce((p_order->>'royalty_amount')::numeric, 0), (p_order->>'counter')::numeric,
    to_timestamp((p_order->>'start_time')::numeric), v_end,
    p_order->'components', lower(p_order->>'signature')
  )
  on conflict (chain_id, order_hash) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.seaport_orders where chain_id = v_chain and order_hash = v_hash;
  end if;
  return v_id;
end;
$$;

-- OrderFulfilled: adds filled units; the order is 'filled' once complete.
create or replace function public.seaport_record_fill(
  p_chain_id integer,
  p_order_hash text,
  p_units bigint,
  p_tx_hash text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.seaport_orders
     set filled_quantity = least(quantity, filled_quantity + greatest(p_units, 0)),
         status = case when filled_quantity + greatest(p_units, 0) >= quantity then 'filled' else status end,
         status_reason = case when filled_quantity + greatest(p_units, 0) >= quantity then 'fulfilled' else status_reason end,
         last_tx_hash = lower(p_tx_hash),
         updated_at = now()
   where chain_id = p_chain_id and order_hash = lower(p_order_hash);
  return found;
end;
$$;

-- OrderCancelled.
create or replace function public.seaport_record_cancel(
  p_chain_id integer,
  p_order_hash text,
  p_tx_hash text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.seaport_orders
     set status = 'cancelled', status_reason = 'cancelled', last_tx_hash = lower(p_tx_hash), updated_at = now()
   where chain_id = p_chain_id and order_hash = lower(p_order_hash) and status in ('active', 'invalid');
  return found;
end;
$$;

-- CounterIncremented: every order signed with an older counter is dead.
create or replace function public.seaport_record_counter(
  p_chain_id integer,
  p_offerer text,
  p_new_counter numeric
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  update public.seaport_orders
     set status = 'cancelled', status_reason = 'counter', updated_at = now()
   where chain_id = p_chain_id and offerer = lower(p_offerer)
     and counter < p_new_counter and status in ('active', 'invalid');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Marks orders past their end time as expired. Safe to run on a schedule.
create or replace function public.seaport_expire_orders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  update public.seaport_orders
     set status = 'expired', status_reason = 'expired', updated_at = now()
   where status = 'active' and end_time <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Cheapest active, started and unexpired listing of a collection, or null.
create or replace function public.seaport_collection_floor(p_chain_id integer, p_collection text)
returns numeric
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select min(price)
    from public.seaport_orders
   where chain_id = p_chain_id
     and collection_address = lower(p_collection)
     and kind = 'listing'
     and status = 'active'
     and start_time <= now()
     and end_time > now();
$$;

revoke execute on function public.seaport_save_order(jsonb) from public, anon, authenticated;
revoke execute on function public.seaport_record_fill(integer, text, bigint, text) from public, anon, authenticated;
revoke execute on function public.seaport_record_cancel(integer, text, text) from public, anon, authenticated;
revoke execute on function public.seaport_record_counter(integer, text, numeric) from public, anon, authenticated;
revoke execute on function public.seaport_expire_orders() from public, anon, authenticated;
grant execute on function public.seaport_save_order(jsonb) to service_role;
grant execute on function public.seaport_record_fill(integer, text, bigint, text) to service_role;
grant execute on function public.seaport_record_cancel(integer, text, text) to service_role;
grant execute on function public.seaport_record_counter(integer, text, numeric) to service_role;
grant execute on function public.seaport_expire_orders() to service_role;
revoke execute on function public.seaport_collection_floor(integer, text) from public;
grant execute on function public.seaport_collection_floor(integer, text) to anon, authenticated, service_role;

commit;
