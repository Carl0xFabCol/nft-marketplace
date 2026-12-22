-- Performance: indexes that match the queries, and no redundant write work.
--
-- Adds:
--   * idx_activity_chain_event_created: recent sales and their count, 24h ranking.
--   * idx_activity_token_created: history of one token, newest first.
--   * idx_listings_active_price: active listings of a collection, and its floor.
-- Drops, because another index already serves the same lookups:
--   * the identical copies of UNIQUE (collection_address, token_id, chain_id)
--     on nfts. The one listings_nft_fk depends on is kept, whichever it is;
--   * indexes that are the leading columns of a wider one. idx_nfts_collection
--     is one too, but it stays: being smaller, it reads the listed NFTs of a
--     large collection about 10% faster.
-- Drops trg_update_floor_price: auto_update_floor_price already recomputes the
-- same floor on every insert and update, so each listing write did it twice.
--
-- No data changes. Re-running it is a no-op.

begin;

create index if not exists idx_activity_chain_event_created
  on public.activity (chain_id, event, created_at desc);
create index if not exists idx_activity_token_created
  on public.activity (chain_id, collection_address, token_id, created_at desc);
create index if not exists idx_listings_active_price
  on public.listings (chain_id, collection_address, price) where (is_active = true);

drop index if exists public.idx_activity_event;             -- idx_activity_chain_event_created
drop index if exists public.idx_activity_collection;        -- idx_activity_collection_created
drop index if exists public.idx_activity_unique_event;      -- activity_unique_event
drop index if exists public.idx_listings_active_collection; -- idx_listings_active_price
drop index if exists public.idx_listings_collection_active; -- idx_listings_active_price
drop index if exists public.user_wallets_wallet_address_idx; -- user_wallets_wallet_address_key

do $$
declare
  v_keep oid;
  r record;
begin
  select conindid into v_keep
  from pg_constraint
  where conname = 'listings_nft_fk' and conrelid = 'public.listings'::regclass;
  if v_keep is null then
    raise exception 'Perf preflight failed: listings_nft_fk is missing. No change made.';
  end if;

  for r in
    select i.indexrelid::regclass as index_name, c.conname
    from pg_index i
    left join pg_constraint c on c.conindid = i.indexrelid and c.contype = 'u'
    where i.indrelid = 'public.nfts'::regclass
      and i.indexrelid <> v_keep
      and i.indisunique
      and i.indpred is null
      and i.indkey::text = (select indkey::text from pg_index where indexrelid = v_keep)
  loop
    if r.conname is not null then
      execute format('alter table public.nfts drop constraint %I', r.conname);
    else
      execute format('drop index %s', r.index_name);
    end if;
  end loop;
end
$$;

drop trigger if exists trg_update_floor_price on public.listings;

-- Postconditions.
do $$
begin
  if (select count(*) from pg_index
      where indrelid = 'public.nfts'::regclass and indisunique
        and pg_get_indexdef(indexrelid) like '%(collection_address, token_id, chain_id)') <> 1 then
    raise exception 'Perf postcondition failed: nfts must keep exactly one token identity index';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.listings'::regclass and tgname = 'auto_update_floor_price' and tgenabled = 'O'
  ) then
    raise exception 'Perf postcondition failed: auto_update_floor_price is missing or disabled';
  end if;
end
$$;

commit;
