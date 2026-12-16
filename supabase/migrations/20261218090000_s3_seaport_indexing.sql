-- S3: indexer writers for the Seaport order book.
--
-- Seaport is shared: OpenSea and others fill orders through the same contract
-- on Elysium. The indexer only acts on orders that are in seaport_orders; any
-- other OrderFulfilled is ignored.
--
--   * seaport_record_fulfillment: one OrderFulfilled of one of our orders.
--     Writes the SALE activity and collection stats through
--     indexer_record_sale (idempotent on tx_hash + log_index) and only then
--     adds the filled units, so replaying a block never double-counts.
--   * seaport_record_transfer: an ERC-721 Transfer. Active listings of that
--     token by any other wallet become 'invalid' (reason 'owner'); listings
--     the new owner had made earlier and that were invalid for that reason
--     become active again (Seaport would fill them again).
--   * seaport_record_fill (S2) is dropped: it was not replay-safe and had no
--     caller yet.
-- Re-runnable: CREATE OR REPLACE, DROP IF EXISTS, idempotent REVOKE/GRANT.

begin;

set local lock_timeout = '5s';

drop function if exists public.seaport_record_fill(integer, text, bigint, text);

create or replace function public.seaport_record_fulfillment(
  p_chain_id integer,
  p_order_hash text,
  p_units bigint,
  p_collection_address text,
  p_token_id text,
  p_seller text,
  p_buyer text,
  p_price_wei text,
  p_tx_hash text,
  p_log_index integer,
  p_created_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hash text := lower(p_order_hash);
begin
  if not exists (select 1 from public.seaport_orders where chain_id = p_chain_id and order_hash = v_hash) then
    return false;
  end if;

  if not public.indexer_record_sale(
    p_chain_id, p_collection_address, p_token_id, p_seller, p_buyer, p_price_wei,
    p_tx_hash, p_log_index, p_created_at, 'seaport'
  ) then
    -- Replay of an already recorded fill.
    return true;
  end if;

  update public.seaport_orders
     set filled_quantity = least(quantity, filled_quantity + greatest(p_units, 0)),
         status = case when filled_quantity + greatest(p_units, 0) >= quantity then 'filled' else status end,
         status_reason = case when filled_quantity + greatest(p_units, 0) >= quantity then 'fulfilled' else status_reason end,
         last_tx_hash = lower(p_tx_hash),
         updated_at = now()
   where chain_id = p_chain_id and order_hash = v_hash;
  return true;
end;
$$;

create or replace function public.seaport_record_transfer(
  p_chain_id integer,
  p_collection_address text,
  p_token_id text,
  p_new_owner text
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_collection text := lower(p_collection_address);
  v_owner text := lower(p_new_owner);
  v_invalidated integer;
  v_revived integer;
begin
  update public.seaport_orders
     set status = 'invalid', status_reason = 'owner', updated_at = now()
   where chain_id = p_chain_id and collection_address = v_collection and token_id = p_token_id
     and kind = 'listing' and status = 'active' and offerer <> v_owner;
  get diagnostics v_invalidated = row_count;

  update public.seaport_orders
     set status = 'active', status_reason = null, updated_at = now()
   where chain_id = p_chain_id and collection_address = v_collection and token_id = p_token_id
     and kind = 'listing' and status = 'invalid' and status_reason = 'owner'
     and offerer = v_owner and end_time > now();
  get diagnostics v_revived = row_count;

  return v_invalidated + v_revived;
end;
$$;

revoke execute on function public.seaport_record_fulfillment(integer, text, bigint, text, text, text, text, text, text, integer, timestamptz) from public, anon, authenticated;
revoke execute on function public.seaport_record_transfer(integer, text, text, text) from public, anon, authenticated;
grant execute on function public.seaport_record_fulfillment(integer, text, bigint, text, text, text, text, text, text, integer, timestamptz) to service_role;
grant execute on function public.seaport_record_transfer(integer, text, text, text) to service_role;

commit;
