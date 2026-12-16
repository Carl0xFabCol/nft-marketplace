-- S0 (SEC-03): optimistic listings can no longer fake ownership or the floor.
--
-- Before: sec01_save_listing_batch stored an active, 'pending' listing for any
-- token whose nfts row exists, whatever wallet owned it, and the floor-price
-- functions counted pending rows. A logged-in wallet could list a token it
-- does not own at 1 wei and move the collection floor until the indexer
-- reconciled.
--
-- This migration:
--   * replaces sec01_save_listing_batch with an exact copy of the
--     20261028091100 (M-7) version plus one check: when the token's nfts row
--     exists on that chain, its owner_wallet must be the seller (42501
--     "Forbidden: ..." otherwise, which the web already surfaces);
--   * makes the floor ignore optimistic rows (status = 'pending') in
--     update_collection_floor_price(integer, text), trigger_update_floor_price()
--     and update_floor_price(). The indexer writes status 'confirmed', so a
--     listing counts for the floor once it is seen on-chain.
-- Known trade-off: a seller who lists within the indexer lag after buying the
--   token gets an error from the optimistic save; the on-chain listing is
--   unaffected and appears once indexed.
-- Unchanged: signatures, SECURITY DEFINER/INVOKER modes, search_path pins and
--   privileges (service_role only).
-- Re-runnable: CREATE OR REPLACE and idempotent REVOKE/GRANT.

begin;

set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('public.sec01_save_listing_batch(text, text, integer, jsonb)') is null
     or to_regprocedure('public.update_collection_floor_price(integer, text)') is null
     or to_regprocedure('public.trigger_update_floor_price()') is null
     or to_regprocedure('public.update_floor_price()') is null then
    raise exception 'S0 preflight failed: apply 20261028091100 and 20261028091300 first. No change made.';
  end if;
end
$$;

create or replace function public.sec01_save_listing_batch(
  p_seller text,
  p_tx_hash text,
  p_chain_id integer,
  p_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller text := lower(p_seller);
  v_tx text := lower(p_tx_hash);
  v_row jsonb;
  v_collection text;
  v_token text;
  v_price_text text;
  v_price numeric;
  v_expires_text text;
  v_expires timestamptz;
  v_listing_id text;
  v_lock text;
  v_affected integer;
  v_total integer := 0;
begin
  if v_seller is null or v_seller !~ '^0x[0-9a-f]{40}$' then
    raise exception 'Invalid seller address' using errcode = '22023';
  end if;

  if v_tx is null or v_tx !~ '^0x[0-9a-f]{64}$' then
    raise exception 'Invalid transaction hash' using errcode = '22023';
  end if;

  if p_chain_id is null or p_chain_id <= 0 then
    raise exception 'Invalid chain id' using errcode = '22023';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid listing rows' using errcode = '22023';
  end if;

  if jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows) > 100 then
    raise exception 'Invalid batch size' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) e
    group by lower(e->>'collection_address'), e->>'token_id'
    having count(*) > 1
  ) then
    raise exception 'Duplicate listing in batch' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sec01:listings:tx:' || p_chain_id::text || ':' || v_tx, 0));

  if exists (
    select 1
    from public.listings l
    where l.chain_id = p_chain_id
      and l.tx_hash is not null
      and lower(l.tx_hash) = v_tx
      and l.seller_wallet is not null
      and lower(l.seller_wallet) <> v_seller
  ) then
    raise exception 'Forbidden: Transaction belongs to another wallet'
      using errcode = '42501';
  end if;

  for v_lock in
    select distinct lower(e->>'collection_address') || '-' || (e->>'token_id')
    from jsonb_array_elements(p_rows) e
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('sec01:listings:id:' || p_chain_id::text || ':' || v_lock, 0));
  end loop;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Invalid listing row' using errcode = '22023';
    end if;

    v_collection := lower(v_row->>'collection_address');
    v_token := v_row->>'token_id';
    v_price_text := v_row->>'price';
    v_expires_text := nullif(v_row->>'expires_at', '');
    v_expires := null;

    if v_collection is null or v_collection !~ '^0x[0-9a-f]{40}$' then
      raise exception 'Invalid collection address' using errcode = '22023';
    end if;

    if v_token is null or v_token !~ '^(0|[1-9][0-9]{0,77})$' then
      raise exception 'Invalid token id' using errcode = '22023';
    end if;

    if v_price_text is null or v_price_text !~ '^\d{1,78}$' then
      raise exception 'Invalid price' using errcode = '22023';
    end if;

    v_price := v_price_text::numeric;
    if v_price <= 0 then
      raise exception 'Invalid price' using errcode = '22023';
    end if;

    if v_expires_text is not null then
      begin
        v_expires := v_expires_text::timestamptz;
      exception when others then
        raise exception 'Invalid expiration' using errcode = '22007';
      end;
    end if;

    -- S0 (SEC-03): an optimistic listing must come from the token's
    -- indexed owner. A missing nfts row still fails on listings_nft_fk
    -- (the web reports "not_indexed" and the indexer adds the listing later).
    if exists (
      select 1
      from public.nfts n
      where n.chain_id = p_chain_id
        and n.collection_address = v_collection
        and n.token_id = v_token
        and lower(n.owner_wallet) <> v_seller
    ) then
      raise exception 'Forbidden: Wallet does not own this token'
        using errcode = '42501';
    end if;

    v_listing_id := p_chain_id::text || ':' || v_collection || '-' || v_token;

    insert into public.listings (
      listing_id,
      tx_hash,
      collection_address,
      token_id,
      seller_wallet,
      price,
      chain_id,
      is_active,
      status,
      source,
      expires_at,
      created_at
    )
    values (
      v_listing_id,
      v_tx,
      v_collection,
      v_token,
      v_seller,
      v_price,
      p_chain_id,
      true,
      'pending',
      'optimistic',
      v_expires,
      now()
    )
    on conflict (chain_id, collection_address, token_id) do update
      set listing_id = excluded.listing_id,
          tx_hash = excluded.tx_hash,
          seller_wallet = excluded.seller_wallet,
          price = excluded.price,
          is_active = excluded.is_active,
          status = excluded.status,
          source = excluded.source,
          expires_at = excluded.expires_at,
          buyer_wallet = null,
          updated_at = now()
      where lower(public.listings.seller_wallet) = excluded.seller_wallet
         or public.listings.is_active is false;

    get diagnostics v_affected = row_count;
    if v_affected <> 1 then
      raise exception 'Forbidden: Listing belongs to another wallet'
        using errcode = '42501';
    end if;

    v_total := v_total + 1;
  end loop;

  return v_total;
end
$$;

revoke all on function public.sec01_save_listing_batch(text, text, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.sec01_save_listing_batch(text, text, integer, jsonb)
  to service_role;

-- ─── Floor price ignores optimistic (pending) listings ─────────────────────

create or replace function public.update_collection_floor_price(
  p_chain_id integer,
  p_collection_address text
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.collections c
     set floor_price = (
           select min(l.price) from public.listings l
           where l.chain_id = p_chain_id
             and l.collection_address = c.contract_address
             and l.is_active
             and l.status is distinct from 'pending'
         ),
         updated_at = now()
   where c.chain_id = p_chain_id
     and c.contract_address = lower(p_collection_address);
end
$$;

create or replace function public.trigger_update_floor_price()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.collections c
     set floor_price = (
           select min(l.price) from public.listings l
           where l.chain_id = NEW.chain_id
             and l.collection_address = c.contract_address
             and l.is_active
             and l.status is distinct from 'pending'
         ),
         updated_at = now()
   where c.chain_id = NEW.chain_id
     and c.contract_address = NEW.collection_address;
  return NEW;
end
$$;

create or replace function public.update_floor_price()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.collections c
     set floor_price = (
           select min(l.price) from public.listings l
           where l.chain_id = NEW.chain_id
             and l.collection_address = c.contract_address
             and l.is_active
             and l.status is distinct from 'pending'
         ),
         updated_at = now()
   where c.chain_id = NEW.chain_id
     and c.contract_address = NEW.collection_address;
  return NEW;
end
$$;

revoke all on function public.update_collection_floor_price(integer, text) from public, anon, authenticated;
revoke all on function public.trigger_update_floor_price() from public, anon, authenticated;
revoke all on function public.update_floor_price() from public, anon, authenticated;
grant execute on function public.update_collection_floor_price(integer, text) to service_role;
grant execute on function public.trigger_update_floor_price() to service_role;
grant execute on function public.update_floor_price() to service_role;

-- Postconditions.
do $$
declare
  v_fn regprocedure := to_regprocedure('public.sec01_save_listing_batch(text, text, integer, jsonb)');
  v_floor regprocedure;
begin
  if not exists (select 1 from pg_proc where oid = v_fn and prosecdef) then
    raise exception 'S0 postcondition failed: sec01_save_listing_batch is not SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', v_fn, 'EXECUTE')
     or has_function_privilege('authenticated', v_fn, 'EXECUTE') then
    raise exception 'S0 postcondition failed: sec01_save_listing_batch is executable by anon or authenticated';
  end if;
  if (select prosrc from pg_proc where oid = v_fn) !~ 'does not own this token' then
    raise exception 'S0 postcondition failed: ownership check missing';
  end if;
  foreach v_floor in array array[
    'public.update_collection_floor_price(integer, text)'::regprocedure,
    'public.trigger_update_floor_price()'::regprocedure,
    'public.update_floor_price()'::regprocedure
  ] loop
    if (select prosrc from pg_proc where oid = v_floor) !~ 'is distinct from ''pending''' then
      raise exception 'S0 postcondition failed: % still counts pending listings', v_floor;
    end if;
  end loop;
end
$$;

commit;
