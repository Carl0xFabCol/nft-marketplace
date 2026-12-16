-- S2 Seaport order book: privileges, save checks and state transitions.
-- Runs inside a transaction that is rolled back; do not point it at production.

begin;

select no_plan();

insert into public.marketplace_fee_config (chain_id, fee_bps, fee_recipient)
values (99901, 100, '0x00000000000000000000000000000000000000fe');
insert into public.collections (contract_address, chain_id)
values ('0x0000000000000000000000000000000000000a01', 99901);
insert into public.nfts (collection_address, token_id, owner_wallet, chain_id)
values ('0x0000000000000000000000000000000000000a01', '7', '0x0000000000000000000000000000000000000b01', 99901);

create temporary table s2_order(base jsonb) on commit drop;
insert into s2_order values (jsonb_build_object(
  'chain_id', 99901,
  'order_hash', '0x' || repeat('11', 32),
  'seaport_address', '0x0000000000000068F116a894984e2DB1123eB395',
  'kind', 'listing',
  'offerer', '0x0000000000000000000000000000000000000B01',
  'collection_address', '0x0000000000000000000000000000000000000A01',
  'token_id', '7',
  'price', '1000000000000000000',
  'currency', '0x0000000000000000000000000000000000000000',
  'quantity', 1,
  'fee_amount', '10000000000000000',
  'royalty_amount', '0',
  'counter', '0',
  'start_time', extract(epoch from now() - interval '1 minute')::bigint,
  'end_time', extract(epoch from now() + interval '7 days')::bigint,
  'components', '{"offerer":"0x0000000000000000000000000000000000000b01"}'::jsonb,
  'signature', '0x' || repeat('ab', 65)
));
grant select on s2_order to anon, authenticated;

-- Privileges
select ok(not has_table_privilege('anon', 'public.seaport_orders', 'insert'), 'S2 anon cannot insert orders');
select ok(not has_table_privilege('authenticated', 'public.seaport_orders', 'insert'), 'S2 authenticated cannot insert orders');
select ok(not has_table_privilege('authenticated', 'public.seaport_orders', 'update'), 'S2 authenticated cannot update orders');
select ok(not has_table_privilege('authenticated', 'public.marketplace_fee_config', 'update'), 'S2 authenticated cannot change the fee');
select ok(has_table_privilege('anon', 'public.seaport_orders', 'select'), 'S2 anyone can read the order book');
select ok(not has_function_privilege('authenticated', 'public.seaport_save_order(jsonb)', 'execute'), 'S2 only service_role saves orders');
select ok(not has_function_privilege('anon', 'public.seaport_record_fill(integer, text, bigint, text)', 'execute'), 'S2 only service_role records fills');
select ok(not has_function_privilege('anon', 'public.seaport_record_counter(integer, text, numeric)', 'execute'), 'S2 only service_role records counters');
select ok(has_function_privilege('anon', 'public.seaport_collection_floor(integer, text)', 'execute'), 'S2 anyone can read the floor');

-- Save checks
select throws_ok(
  $$ select public.seaport_save_order((select base from s2_order) || '{"chain_id": 1}') $$,
  '22023', null, 'S2 a chain without fee config is rejected'
);
select throws_ok(
  $$ select public.seaport_save_order((select base from s2_order) || '{"fee_amount": "9999999999999999"}') $$,
  '22023', null, 'S2 a fee below the configured bps is rejected'
);
select throws_ok(
  $$ select public.seaport_save_order((select base from s2_order) || jsonb_build_object('end_time', extract(epoch from now() - interval '1 second')::bigint)) $$,
  '22023', null, 'S2 an expired order is rejected'
);
select throws_ok(
  $$ select public.seaport_save_order((select base from s2_order) || '{"offerer": "0x0000000000000000000000000000000000000b02"}') $$,
  '42501', null, 'S2 a listing by a wallet that does not own the token is rejected'
);
select throws_ok(
  $$ select public.seaport_save_order((select base from s2_order) || '{"kind": "collection_offer"}') $$,
  '23514', null, 'S2 a collection offer must not carry a token id'
);

select lives_ok($$ select public.seaport_save_order((select base from s2_order)) $$, 'S2 a valid listing is saved');
select is(
  (select offerer || ' ' || collection_address || ' ' || seaport_address from public.seaport_orders where order_hash = '0x' || repeat('11', 32)),
  '0x0000000000000000000000000000000000000b01 0x0000000000000000000000000000000000000a01 0x0000000000000068f116a894984e2db1123eb395',
  'S2 addresses are stored lowercase'
);
select is(
  public.seaport_save_order((select base from s2_order)),
  (select id from public.seaport_orders where order_hash = '0x' || repeat('11', 32)),
  'S2 saving the same order twice returns the existing row'
);
select is(public.seaport_collection_floor(99901, '0x0000000000000000000000000000000000000A01'), 1000000000000000000::numeric, 'S2 the listing sets the floor');

-- A cheaper listing that starts in the future does not count yet.
select lives_ok(
  $$ select public.seaport_save_order((select base from s2_order) || jsonb_build_object(
       'order_hash', '0x' || repeat('22', 32), 'price', '500000000000000000', 'fee_amount', '5000000000000000',
       'start_time', extract(epoch from now() + interval '1 day')::bigint)) $$,
  'S2 a future listing is saved'
);
select is(public.seaport_collection_floor(99901, '0x0000000000000000000000000000000000000a01'), 1000000000000000000::numeric, 'S2 a listing that has not started is not the floor');

-- Collection offer for 3 tokens, filled twice then once more.
select lives_ok(
  $$ select public.seaport_save_order((select base from s2_order) || jsonb_build_object(
       'order_hash', '0x' || repeat('33', 32), 'kind', 'collection_offer', 'token_id', null, 'quantity', 3,
       'offerer', '0x0000000000000000000000000000000000000b09',
       'currency', '0xbA876237B0F021A6c6D852d6c26E107997cC5E81')) $$,
  'S2 a collection offer is saved'
);
select ok(public.seaport_record_fill(99901, '0x' || repeat('33', 32), 2, '0x' || repeat('cd', 32)), 'S2 fill recorded');
select is(
  (select status || ' ' || filled_quantity from public.seaport_orders where order_hash = '0x' || repeat('33', 32)),
  'active 2', 'S2 a partly filled collection offer stays active'
);
select ok(public.seaport_record_fill(99901, '0x' || repeat('33', 32), 5, '0x' || repeat('ce', 32)), 'S2 last fill recorded');
select is(
  (select status || ' ' || filled_quantity from public.seaport_orders where order_hash = '0x' || repeat('33', 32)),
  'filled 3', 'S2 a fully filled offer is filled and never over-counted'
);

-- Fill of the listing removes it from the floor.
select ok(public.seaport_record_fill(99901, '0x' || repeat('11', 32), 1, '0x' || repeat('cf', 32)), 'S2 listing fill recorded');
select is(public.seaport_collection_floor(99901, '0x0000000000000000000000000000000000000a01'), null::numeric, 'S2 a filled listing is not the floor');

-- Counter bump cancels older orders of that offerer only.
select lives_ok(
  $$ select public.seaport_save_order((select base from s2_order) || jsonb_build_object(
       'order_hash', '0x' || repeat('44', 32), 'kind', 'token_offer', 'offerer', '0x0000000000000000000000000000000000000b05',
       'currency', '0xba876237b0f021a6c6d852d6c26e107997cc5e81')) $$,
  'S2 a token offer is saved'
);
select is(public.seaport_record_counter(99901, '0x0000000000000000000000000000000000000B05', 1), 1, 'S2 counter bump cancels the old order');
select is(
  (select status || ' ' || status_reason from public.seaport_orders where order_hash = '0x' || repeat('44', 32)),
  'cancelled counter', 'S2 the order is cancelled by counter'
);
select is(
  (select status from public.seaport_orders where order_hash = '0x' || repeat('22', 32)),
  'active', 'S2 other offerers are not affected by a counter bump'
);

-- Explicit cancel and expiry.
select ok(public.seaport_record_cancel(99901, '0x' || repeat('22', 32), '0x' || repeat('d0', 32)), 'S2 cancel recorded');
select is((select status from public.seaport_orders where order_hash = '0x' || repeat('22', 32)), 'cancelled', 'S2 cancelled order');
select ok(not public.seaport_record_cancel(99901, '0x' || repeat('99', 32), '0x' || repeat('d0', 32)), 'S2 cancel of an unknown order returns false');

update public.seaport_orders set status = 'active', start_time = now() - interval '2 days', end_time = now() - interval '1 day'
 where order_hash = '0x' || repeat('22', 32);
select is(public.seaport_expire_orders(), 1, 'S2 expire marks past orders');
select is((select status from public.seaport_orders where order_hash = '0x' || repeat('22', 32)), 'expired', 'S2 expired order');

select * from finish();

rollback;
