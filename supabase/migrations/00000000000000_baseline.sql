-- Baseline schema (schema only: no data, no roles, no secrets).
--
-- pg_dump --schema-only --no-owner of the public schema as it stood before
-- the first tracked migration (20261028090000), sanitized for the Supabase CLI:
--   * removed the psql-only \restrict / \unrestrict lines (random pg_dump token);
--   * removed CREATE SCHEMA public (every Supabase database already has it);
--   * removed the 12 ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin lines
--     (the platform sets them; the postgres role cannot run them on a hosted project).
-- Nothing else changed, byte for byte. Function bodies keep their original CRLF
-- line endings because the catalog fingerprint hashes prosrc; .gitattributes
-- marks this file -text so git never converts it.
-- Proof: catalog_fingerprint.sql after all migrations ==
-- packages/database/scripts/rehearsal/catalog_fingerprint.after_phase3b.txt.

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6
-- Dumped by pg_dump version 18.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: cleanup_expired_collection_bids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cleanup_expired_collection_bids() RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE collection_bids
  SET is_active = FALSE
  WHERE 
    is_active = TRUE 
    AND expires_at IS NOT NULL 
    AND expires_at < NOW();
  
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


--
-- Name: cleanup_expired_listings(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cleanup_expired_listings() RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE listings
  SET is_active = FALSE
  WHERE 
    is_active = TRUE 
    AND expires_at IS NOT NULL 
    AND expires_at < NOW();
  
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


--
-- Name: cleanup_expired_token_bids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cleanup_expired_token_bids() RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE token_bids
  SET is_active = FALSE
  WHERE 
    is_active = TRUE 
    AND expires_at IS NOT NULL 
    AND expires_at < NOW();
  
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


--
-- Name: expire_stale_records(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.expire_stale_records() RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE public.listings
    SET is_active = false, updated_at = now()
    WHERE is_active = true
      AND expires_at IS NOT NULL
      AND expires_at < now();
 
  UPDATE public.token_bids
    SET is_active = false, updated_at = now()
    WHERE is_active = true
      AND expires_at IS NOT NULL
      AND expires_at < now();
 
  UPDATE public.collection_bids
    SET is_active = false, updated_at = now()
    WHERE is_active = true
      AND expires_at IS NOT NULL
      AND expires_at < now();
END;
$$;


--
-- Name: get_activity_by_source(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_activity_by_source() RETURNS TABLE(source_contract text, count bigint)
    LANGUAGE plpgsql
    AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COALESCE(a.source_contract, 'nft_transfer') as source_contract,
    COUNT(*) as count
  FROM activity a
  GROUP BY COALESCE(a.source_contract, 'nft_transfer')
  ORDER BY count DESC;
END;
$$;


--
-- Name: get_collection_nft_stats(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_collection_nft_stats(p_collection_address text, p_chain_id integer DEFAULT 11155111) RETURNS json
    LANGUAGE sql STABLE
    AS $$
  SELECT json_build_object(
    'nft_count',   COUNT(*),
    'owner_count', COUNT(DISTINCT owner_wallet)
  )
  FROM public.nfts
  WHERE collection_address = p_collection_address
    AND chain_id            = p_chain_id
    AND owner_wallet       != '0x0000000000000000000000000000000000000000';
$$;


--
-- Name: get_collection_stats(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_collection_stats(p_collection_address text) RETURNS TABLE(total_volume numeric, total_sales integer, floor_price text, listed_count bigint, owners_count bigint, items_count bigint)
    LANGUAGE plpgsql
    AS $$
BEGIN
  RETURN QUERY
  SELECT 
    c.total_volume,
    c.total_sales,
    c.floor_price,
    (SELECT COUNT(*) FROM listings 
     WHERE collection_address = p_collection_address AND is_active = TRUE) as listed_count,
    (SELECT COUNT(DISTINCT owner_wallet) FROM nfts 
     WHERE collection_address = p_collection_address) as owners_count,
    (SELECT COUNT(*) FROM nfts 
     WHERE collection_address = p_collection_address) as items_count
  FROM collections c
  WHERE c.contract_address = p_collection_address;
END;
$$;


--
-- Name: get_collections_by_holders(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_collections_by_holders(p_chain_id integer DEFAULT 11155111, p_limit integer DEFAULT 10) RETURNS TABLE(contract_address text, owner_count bigint)
    LANGUAGE sql STABLE
    AS $$
  SELECT
    n.collection_address AS contract_address,
    COUNT(DISTINCT n.owner_wallet) AS owner_count
  FROM public.nfts n
  WHERE n.chain_id     = p_chain_id
    AND n.owner_wallet != '0x0000000000000000000000000000000000000000'
  GROUP BY n.collection_address
  ORDER BY owner_count DESC
  LIMIT p_limit;
$$;


--
-- Name: get_top_collections(integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_top_collections(p_limit integer DEFAULT 10, p_order_by text DEFAULT 'volume'::text) RETURNS TABLE(contract_address text, name text, symbol text, total_volume numeric, total_sales integer, floor_price text, is_verified boolean)
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF p_order_by = 'sales' THEN
    RETURN QUERY
    SELECT 
      c.contract_address,
      c.name,
      c.symbol,
      c.total_volume,
      c.total_sales,
      c.floor_price,
      c.is_verified
    FROM collections c
    ORDER BY c.total_sales DESC NULLS LAST
    LIMIT p_limit;
  ELSE
    RETURN QUERY
    SELECT 
      c.contract_address,
      c.name,
      c.symbol,
      c.total_volume,
      c.total_sales,
      c.floor_price,
      c.is_verified
    FROM collections c
    ORDER BY c.total_volume DESC NULLS LAST
    LIMIT p_limit;
  END IF;
END;
$$;


--
-- Name: get_top_collections_volume_24h(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_top_collections_volume_24h() RETURNS TABLE(collection_address text, total_volume numeric, total_sales bigint)
    LANGUAGE sql
    AS $$
  SELECT 
    collection_address,
    SUM(price::numeric) as total_volume,
    COUNT(*) as total_sales
  FROM public.activity
  WHERE 
    event IN ('SALE', 'TOKEN BID ACCEPTED', 'COLLECTION BID ACCEPTED')
    AND created_at >= NOW() - INTERVAL '24 hours'
    AND price IS NOT NULL 
    AND price != ''
  GROUP BY collection_address
  ORDER BY total_volume DESC
  LIMIT 5;
$$;


--
-- Name: get_user_activity(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_user_activity(p_user_address text, p_limit integer DEFAULT 50) RETURNS TABLE(event text, collection_address text, token_id text, price text, tx_hash text, created_at timestamp without time zone, collection_name text)
    LANGUAGE plpgsql
    AS $$
BEGIN
  RETURN QUERY
  SELECT 
    a.event,
    a.collection_address,
    a.token_id,
    a.price,
    a.tx_hash,
    a.created_at,
    c.name as collection_name
  FROM activity a
  LEFT JOIN collections c ON c.contract_address = a.collection_address
  WHERE a.from = p_user_address OR a.to = p_user_address
  ORDER BY a.created_at DESC
  LIMIT p_limit;
END;
$$;


--
-- Name: increment_collection_stats(text, numeric, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.increment_collection_stats(p_collection_address text, p_volume numeric, p_sales integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE public.collections
    SET total_volume = COALESCE(total_volume, 0) + p_volume,
        total_sales  = COALESCE(total_sales, 0) + p_sales,
        updated_at   = now()
    WHERE contract_address = p_collection_address;
END;
$$;


--
-- Name: trigger_update_floor_price(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_update_floor_price() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Update floor price when listing is created, updated, or cancelled
  PERFORM update_collection_floor_price(NEW.collection_address);
  RETURN NEW;
END;
$$;


--
-- Name: update_collection_floor_price(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_collection_floor_price(p_collection_address text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_floor_price numeric;
BEGIN
  SELECT MIN(price) INTO v_floor_price
    FROM public.listings
    WHERE collection_address = p_collection_address
      AND is_active = true;

  UPDATE collections
    SET
      floor_price = v_floor_price,
      updated_at = NOW()
    WHERE contract_address = p_collection_address;
END;
$$;


--
-- Name: update_floor_price(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_floor_price() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_floor numeric;
BEGIN
  SELECT MIN(price) INTO v_floor
    FROM public.listings
    WHERE collection_address = NEW.collection_address
      AND is_active = true;
 
  UPDATE public.collections
    SET floor_price = v_floor,
        updated_at  = now()
    WHERE contract_address = NEW.collection_address;
 
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone,
    event text,
    collection_address text,
    token_id text,
    "to" text,
    "from" text,
    tx_hash text NOT NULL,
    price text,
    owner_wallet text,
    quantity bigint,
    log_index numeric,
    source_contract text,
    chain_id text DEFAULT '11155111'::text
);


--
-- Name: COLUMN activity.event; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity.event IS 'Event types: LISTING_CREATED, LISTING_UPDATED, LISTING_CANCELLED, SALE, 
COLLECTION_REGISTERED, COLLECTION_VERIFIED, COLLECTION_BID_PLACED, 
COLLECTION_BID_ACCEPTED, COLLECTION_BID_CANCELLED, TOKEN_BID_PLACED, 
TOKEN_BID_ACCEPTED, TOKEN_BID_CANCELLED, TRANSFER, MARKETPLACE_FEE_UPDATED, 
FEE_RECEIVER_UPDATED, BALANCE_WITHDRAWN';


--
-- Name: collection_bids; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collection_bids (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone NOT NULL,
    bidder_wallet text NOT NULL,
    seller_wallet text,
    price numeric(78,0),
    quantity bigint,
    collection_address text,
    is_active boolean,
    updated_at timestamp with time zone,
    expires_at timestamp with time zone
);


--
-- Name: collections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    contract_address text NOT NULL,
    chain_id integer NOT NULL,
    description text,
    image_url text,
    creator_wallet text,
    created_at timestamp with time zone,
    deployed_at bigint,
    indexer_block bigint,
    name text,
    symbol text,
    total_volume numeric,
    total_sales numeric,
    floor_price numeric(78,0),
    updated_at timestamp without time zone,
    is_verified boolean,
    royalty_fee smallint,
    banner_url text
);


--
-- Name: contract_indexer_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contract_indexer_state (
    contract_address text NOT NULL,
    contract_name text,
    last_block integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now(),
    chain_id integer
);


--
-- Name: indexer_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.indexer_state (
    id bigint NOT NULL,
    chain_id numeric NOT NULL,
    last_block integer
);


--
-- Name: indexer_state_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.indexer_state ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.indexer_state_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: listings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    price numeric(78,0) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    tx_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    collection_address text NOT NULL,
    seller_wallet text,
    token_id text NOT NULL,
    buyer_wallet text,
    listing_id text,
    updated_at timestamp with time zone,
    chain_id integer,
    expires_at timestamp with time zone,
    listed_at timestamp with time zone,
    status text,
    source text
);


--
-- Name: nfts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nfts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    collection_address text NOT NULL,
    token_id text NOT NULL,
    owner_wallet text NOT NULL,
    token_uri text,
    name text,
    description text,
    image_url text,
    metadata jsonb,
    minted_at timestamp with time zone,
    last_synced timestamp with time zone DEFAULT now(),
    chain_id integer NOT NULL,
    symbol text
);


--
-- Name: token_bids; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.token_bids (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone NOT NULL,
    collection_address text,
    token_id text,
    price numeric(78,0),
    bidder_wallet text,
    seller_wallet text,
    is_active boolean DEFAULT true,
    updated_at timestamp with time zone,
    expires_at timestamp with time zone
);


--
-- Name: nfts_market_view; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.nfts_market_view AS
 SELECT n.id,
    n.collection_address,
    n.token_id,
    n.owner_wallet,
    n.name,
    n.image_url,
    n.metadata,
    n.chain_id,
    l.price AS listing_price,
    l.seller_wallet AS listing_seller,
    l.expires_at AS listing_expires_at,
    l.listing_id,
    tb.price AS best_token_bid,
    tb.bidder_wallet AS best_token_bidder,
    cb.price AS best_collection_bid
   FROM (((public.nfts n
     LEFT JOIN public.listings l ON (((l.collection_address = n.collection_address) AND (l.token_id = n.token_id) AND (l.is_active = true))))
     LEFT JOIN LATERAL ( SELECT token_bids.price,
            token_bids.bidder_wallet
           FROM public.token_bids
          WHERE ((token_bids.collection_address = n.collection_address) AND (token_bids.token_id = n.token_id) AND (token_bids.is_active = true))
          ORDER BY token_bids.price DESC
         LIMIT 1) tb ON (true))
     LEFT JOIN LATERAL ( SELECT collection_bids.price
           FROM public.collection_bids
          WHERE ((collection_bids.collection_address = n.collection_address) AND (collection_bids.is_active = true))
          ORDER BY collection_bids.price DESC
         LIMIT 1) cb ON (true));


--
-- Name: nonces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nonces (
    nonce text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    used boolean DEFAULT false NOT NULL
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    wallet text NOT NULL,
    username text,
    bio text,
    avatar_url text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_wallets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_wallets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    wallet_address text NOT NULL,
    supabase_user_id uuid NOT NULL,
    email text NOT NULL,
    supabase_password text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: activity actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity
    ADD CONSTRAINT actions_pkey PRIMARY KEY (id);


--
-- Name: collection_bids collection_bids_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_bids
    ADD CONSTRAINT collection_bids_pkey PRIMARY KEY (id);


--
-- Name: collections collections_contract_address_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collections
    ADD CONSTRAINT collections_contract_address_unique UNIQUE (contract_address);


--
-- Name: collections collections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collections
    ADD CONSTRAINT collections_pkey PRIMARY KEY (id);


--
-- Name: contract_indexer_state contract_indexer_state_contract_chain_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contract_indexer_state
    ADD CONSTRAINT contract_indexer_state_contract_chain_unique UNIQUE (contract_address, chain_id);


--
-- Name: contract_indexer_state contract_indexer_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contract_indexer_state
    ADD CONSTRAINT contract_indexer_state_pkey PRIMARY KEY (contract_address);


--
-- Name: indexer_state indexer_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indexer_state
    ADD CONSTRAINT indexer_state_pkey PRIMARY KEY (id);


--
-- Name: listings listings_collection_address_token_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT listings_collection_address_token_id_key UNIQUE (collection_address, token_id);


--
-- Name: listings listings_listing_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT listings_listing_id_unique UNIQUE (listing_id);


--
-- Name: listings listings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT listings_pkey PRIMARY KEY (id);


--
-- Name: nfts nfts_collection_token_chain_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nfts
    ADD CONSTRAINT nfts_collection_token_chain_unique UNIQUE (collection_address, token_id, chain_id);


--
-- Name: nfts nfts_collection_token_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nfts
    ADD CONSTRAINT nfts_collection_token_unique UNIQUE (collection_address, token_id, chain_id);


--
-- Name: nfts nfts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nfts
    ADD CONSTRAINT nfts_pkey PRIMARY KEY (id);


--
-- Name: nonces nonces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nonces
    ADD CONSTRAINT nonces_pkey PRIMARY KEY (nonce);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_username_key UNIQUE (username);


--
-- Name: profiles profiles_wallet_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_wallet_key UNIQUE (wallet);


--
-- Name: token_bids token_bids_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_bids
    ADD CONSTRAINT token_bids_pkey PRIMARY KEY (id);


--
-- Name: listings unique_tx_token; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT unique_tx_token UNIQUE (tx_hash, collection_address, token_id);


--
-- Name: user_wallets user_wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_wallets
    ADD CONSTRAINT user_wallets_pkey PRIMARY KEY (id);


--
-- Name: user_wallets user_wallets_wallet_address_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_wallets
    ADD CONSTRAINT user_wallets_wallet_address_key UNIQUE (wallet_address);


--
-- Name: activity_unique_event; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX activity_unique_event ON public.activity USING btree (tx_hash, log_index);


--
-- Name: collections_contract_address_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX collections_contract_address_idx ON public.collections USING btree (contract_address);


--
-- Name: idx_activity_collection; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_collection ON public.activity USING btree (collection_address);


--
-- Name: idx_activity_collection_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_collection_created ON public.activity USING btree (collection_address, created_at DESC);


--
-- Name: idx_activity_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_created_at ON public.activity USING btree (created_at DESC);


--
-- Name: idx_activity_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_event ON public.activity USING btree (event);


--
-- Name: idx_activity_from; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_from ON public.activity USING btree ("from");


--
-- Name: idx_activity_source_contract; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_source_contract ON public.activity USING btree (source_contract);


--
-- Name: idx_activity_to; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_to ON public.activity USING btree ("to");


--
-- Name: idx_activity_unique_event; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_activity_unique_event ON public.activity USING btree (tx_hash, log_index, event);


--
-- Name: idx_collection_bids_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collection_bids_active ON public.collection_bids USING btree (collection_address) WHERE (is_active = true);


--
-- Name: idx_collection_bids_bidder; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collection_bids_bidder ON public.collection_bids USING btree (bidder_wallet, is_active);


--
-- Name: idx_collection_bids_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collection_bids_expires_at ON public.collection_bids USING btree (expires_at) WHERE (expires_at IS NOT NULL);


--
-- Name: idx_collection_bids_unique_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_collection_bids_unique_active ON public.collection_bids USING btree (collection_address, bidder_wallet) WHERE (is_active = true);


--
-- Name: idx_collections_floor_price; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collections_floor_price ON public.collections USING btree (floor_price) WHERE (floor_price IS NOT NULL);


--
-- Name: idx_collections_sales; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collections_sales ON public.collections USING btree (total_sales DESC NULLS LAST);


--
-- Name: idx_collections_verified; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collections_verified ON public.collections USING btree (is_verified) WHERE (is_verified = true);


--
-- Name: idx_collections_volume; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collections_volume ON public.collections USING btree (total_volume DESC NULLS LAST);


--
-- Name: idx_listings_active_collection; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_active_collection ON public.listings USING btree (collection_address, is_active) WHERE (is_active = true);


--
-- Name: idx_listings_collection_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_collection_active ON public.listings USING btree (collection_address) WHERE (is_active = true);


--
-- Name: idx_listings_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_expires_at ON public.listings USING btree (expires_at) WHERE (expires_at IS NOT NULL);


--
-- Name: idx_listings_price; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_price ON public.listings USING btree (price) WHERE (is_active = true);


--
-- Name: idx_listings_seller; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_seller ON public.listings USING btree (seller_wallet);


--
-- Name: idx_listings_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_token ON public.listings USING btree (collection_address, token_id, is_active);


--
-- Name: idx_nfts_collection; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nfts_collection ON public.nfts USING btree (collection_address);


--
-- Name: idx_nfts_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nfts_owner ON public.nfts USING btree (owner_wallet);


--
-- Name: idx_token_bids_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_token_bids_active ON public.token_bids USING btree (collection_address, token_id) WHERE (is_active = true);


--
-- Name: idx_token_bids_bidder; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_token_bids_bidder ON public.token_bids USING btree (bidder_wallet, is_active);


--
-- Name: idx_token_bids_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_token_bids_expires_at ON public.token_bids USING btree (expires_at) WHERE (expires_at IS NOT NULL);


--
-- Name: idx_token_bids_unique_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_token_bids_unique_active ON public.token_bids USING btree (collection_address, token_id, bidder_wallet) WHERE (is_active = true);


--
-- Name: listings_listing_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX listings_listing_id_idx ON public.listings USING btree (listing_id);


--
-- Name: nfts_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX nfts_unique ON public.nfts USING btree (collection_address, token_id, chain_id);


--
-- Name: user_wallets_wallet_address_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_wallets_wallet_address_idx ON public.user_wallets USING btree (wallet_address);


--
-- Name: listings auto_update_floor_price; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auto_update_floor_price AFTER INSERT OR UPDATE ON public.listings FOR EACH ROW EXECUTE FUNCTION public.trigger_update_floor_price();


--
-- Name: listings trg_update_floor_price; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_update_floor_price AFTER INSERT OR UPDATE OF is_active, price ON public.listings FOR EACH ROW EXECUTE FUNCTION public.update_floor_price();


--
-- Name: collection_bids collection_bids_collection_address_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_bids
    ADD CONSTRAINT collection_bids_collection_address_fkey FOREIGN KEY (collection_address) REFERENCES public.collections(contract_address);


--
-- Name: listings listings_nft_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT listings_nft_fk FOREIGN KEY (collection_address, token_id, chain_id) REFERENCES public.nfts(collection_address, token_id, chain_id) ON DELETE CASCADE;


--
-- Name: nfts nfts_collection_address_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nfts
    ADD CONSTRAINT nfts_collection_address_fkey FOREIGN KEY (collection_address) REFERENCES public.collections(contract_address) ON UPDATE CASCADE ON DELETE SET DEFAULT;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: token_bids token_bids_collection_address_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_bids
    ADD CONSTRAINT token_bids_collection_address_fkey FOREIGN KEY (collection_address) REFERENCES public.collections(contract_address);


--
-- Name: nonces Allow public nonce consumption; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow public nonce consumption" ON public.nonces FOR UPDATE TO anon USING ((used = false)) WITH CHECK ((used = true));


--
-- Name: nonces Allow public nonce insertion; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow public nonce insertion" ON public.nonces FOR INSERT TO anon WITH CHECK (((used = false) AND (created_at >= (now() - '00:01:00'::interval))));


--
-- Name: nonces Allow public nonce lookups; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow public nonce lookups" ON public.nonces FOR SELECT TO anon USING ((used = false));


--
-- Name: collections Public collections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public collections" ON public.collections FOR SELECT USING (true);


--
-- Name: listings Public listings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public listings" ON public.listings FOR SELECT USING (true);


--
-- Name: nfts Public nfts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public nfts" ON public.nfts FOR SELECT USING (true);


--
-- Name: profiles Public profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public profiles" ON public.profiles FOR SELECT USING (true);


--
-- Name: token_bids Public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public read" ON public.token_bids FOR SELECT TO authenticated, anon USING (true);


--
-- Name: profiles User updates own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "User updates own profile" ON public.profiles FOR UPDATE USING ((auth.uid() = id));


--
-- Name: listings Users can only create optimistic listings for their own wallet; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can only create optimistic listings for their own wallet" ON public.listings FOR INSERT TO authenticated WITH CHECK ((seller_wallet = ( SELECT profiles.wallet
   FROM public.profiles
  WHERE (profiles.id = auth.uid()))));


--
-- Name: profiles Users can read own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own profile" ON public.profiles FOR SELECT TO authenticated USING ((auth.uid() = id));


--
-- Name: listings Users can update own listings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own listings" ON public.listings FOR UPDATE TO authenticated USING ((seller_wallet = ( SELECT profiles.wallet
   FROM public.profiles
  WHERE (profiles.id = auth.uid())))) WITH CHECK ((seller_wallet = ( SELECT profiles.wallet
   FROM public.profiles
  WHERE (profiles.id = auth.uid()))));


--
-- Name: activity; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.activity ENABLE ROW LEVEL SECURITY;

--
-- Name: collection_bids; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.collection_bids ENABLE ROW LEVEL SECURITY;

--
-- Name: collections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;

--
-- Name: contract_indexer_state; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contract_indexer_state ENABLE ROW LEVEL SECURITY;

--
-- Name: indexer_state; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.indexer_state ENABLE ROW LEVEL SECURITY;

--
-- Name: listings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;

--
-- Name: nfts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.nfts ENABLE ROW LEVEL SECURITY;

--
-- Name: nonces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.nonces ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: collection_bids public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read" ON public.collection_bids FOR SELECT USING (true);


--
-- Name: activity public read activity; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read activity" ON public.activity FOR SELECT USING (true);


--
-- Name: token_bids; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.token_bids ENABLE ROW LEVEL SECURITY;

--
-- Name: user_wallets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_wallets ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION cleanup_expired_collection_bids(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cleanup_expired_collection_bids() TO anon;
GRANT ALL ON FUNCTION public.cleanup_expired_collection_bids() TO authenticated;
GRANT ALL ON FUNCTION public.cleanup_expired_collection_bids() TO service_role;


--
-- Name: FUNCTION cleanup_expired_listings(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cleanup_expired_listings() TO anon;
GRANT ALL ON FUNCTION public.cleanup_expired_listings() TO authenticated;
GRANT ALL ON FUNCTION public.cleanup_expired_listings() TO service_role;


--
-- Name: FUNCTION cleanup_expired_token_bids(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cleanup_expired_token_bids() TO anon;
GRANT ALL ON FUNCTION public.cleanup_expired_token_bids() TO authenticated;
GRANT ALL ON FUNCTION public.cleanup_expired_token_bids() TO service_role;


--
-- Name: FUNCTION expire_stale_records(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.expire_stale_records() TO anon;
GRANT ALL ON FUNCTION public.expire_stale_records() TO authenticated;
GRANT ALL ON FUNCTION public.expire_stale_records() TO service_role;


--
-- Name: FUNCTION get_activity_by_source(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_activity_by_source() TO anon;
GRANT ALL ON FUNCTION public.get_activity_by_source() TO authenticated;
GRANT ALL ON FUNCTION public.get_activity_by_source() TO service_role;


--
-- Name: FUNCTION get_collection_nft_stats(p_collection_address text, p_chain_id integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_collection_nft_stats(p_collection_address text, p_chain_id integer) TO anon;
GRANT ALL ON FUNCTION public.get_collection_nft_stats(p_collection_address text, p_chain_id integer) TO authenticated;
GRANT ALL ON FUNCTION public.get_collection_nft_stats(p_collection_address text, p_chain_id integer) TO service_role;


--
-- Name: FUNCTION get_collection_stats(p_collection_address text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_collection_stats(p_collection_address text) TO anon;
GRANT ALL ON FUNCTION public.get_collection_stats(p_collection_address text) TO authenticated;
GRANT ALL ON FUNCTION public.get_collection_stats(p_collection_address text) TO service_role;


--
-- Name: FUNCTION get_collections_by_holders(p_chain_id integer, p_limit integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_collections_by_holders(p_chain_id integer, p_limit integer) TO anon;
GRANT ALL ON FUNCTION public.get_collections_by_holders(p_chain_id integer, p_limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.get_collections_by_holders(p_chain_id integer, p_limit integer) TO service_role;


--
-- Name: FUNCTION get_top_collections(p_limit integer, p_order_by text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_top_collections(p_limit integer, p_order_by text) TO anon;
GRANT ALL ON FUNCTION public.get_top_collections(p_limit integer, p_order_by text) TO authenticated;
GRANT ALL ON FUNCTION public.get_top_collections(p_limit integer, p_order_by text) TO service_role;


--
-- Name: FUNCTION get_top_collections_volume_24h(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_top_collections_volume_24h() TO anon;
GRANT ALL ON FUNCTION public.get_top_collections_volume_24h() TO authenticated;
GRANT ALL ON FUNCTION public.get_top_collections_volume_24h() TO service_role;


--
-- Name: FUNCTION get_user_activity(p_user_address text, p_limit integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_user_activity(p_user_address text, p_limit integer) TO anon;
GRANT ALL ON FUNCTION public.get_user_activity(p_user_address text, p_limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.get_user_activity(p_user_address text, p_limit integer) TO service_role;


--
-- Name: FUNCTION increment_collection_stats(p_collection_address text, p_volume numeric, p_sales integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.increment_collection_stats(p_collection_address text, p_volume numeric, p_sales integer) TO anon;
GRANT ALL ON FUNCTION public.increment_collection_stats(p_collection_address text, p_volume numeric, p_sales integer) TO authenticated;
GRANT ALL ON FUNCTION public.increment_collection_stats(p_collection_address text, p_volume numeric, p_sales integer) TO service_role;


--
-- Name: FUNCTION trigger_update_floor_price(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.trigger_update_floor_price() TO anon;
GRANT ALL ON FUNCTION public.trigger_update_floor_price() TO authenticated;
GRANT ALL ON FUNCTION public.trigger_update_floor_price() TO service_role;


--
-- Name: FUNCTION update_collection_floor_price(p_collection_address text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_collection_floor_price(p_collection_address text) TO anon;
GRANT ALL ON FUNCTION public.update_collection_floor_price(p_collection_address text) TO authenticated;
GRANT ALL ON FUNCTION public.update_collection_floor_price(p_collection_address text) TO service_role;


--
-- Name: FUNCTION update_floor_price(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_floor_price() TO anon;
GRANT ALL ON FUNCTION public.update_floor_price() TO authenticated;
GRANT ALL ON FUNCTION public.update_floor_price() TO service_role;


--
-- Name: TABLE activity; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.activity TO anon;
GRANT ALL ON TABLE public.activity TO authenticated;
GRANT ALL ON TABLE public.activity TO service_role;


--
-- Name: TABLE collection_bids; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.collection_bids TO anon;
GRANT ALL ON TABLE public.collection_bids TO authenticated;
GRANT ALL ON TABLE public.collection_bids TO service_role;


--
-- Name: TABLE collections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.collections TO anon;
GRANT ALL ON TABLE public.collections TO authenticated;
GRANT ALL ON TABLE public.collections TO service_role;


--
-- Name: TABLE contract_indexer_state; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.contract_indexer_state TO anon;
GRANT ALL ON TABLE public.contract_indexer_state TO authenticated;
GRANT ALL ON TABLE public.contract_indexer_state TO service_role;


--
-- Name: TABLE indexer_state; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.indexer_state TO anon;
GRANT ALL ON TABLE public.indexer_state TO authenticated;
GRANT ALL ON TABLE public.indexer_state TO service_role;


--
-- Name: SEQUENCE indexer_state_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.indexer_state_id_seq TO anon;
GRANT ALL ON SEQUENCE public.indexer_state_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.indexer_state_id_seq TO service_role;


--
-- Name: TABLE listings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.listings TO anon;
GRANT ALL ON TABLE public.listings TO authenticated;
GRANT ALL ON TABLE public.listings TO service_role;


--
-- Name: TABLE nfts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.nfts TO anon;
GRANT ALL ON TABLE public.nfts TO authenticated;
GRANT ALL ON TABLE public.nfts TO service_role;


--
-- Name: TABLE token_bids; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.token_bids TO anon;
GRANT ALL ON TABLE public.token_bids TO authenticated;
GRANT ALL ON TABLE public.token_bids TO service_role;


--
-- Name: TABLE nfts_market_view; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.nfts_market_view TO anon;
GRANT ALL ON TABLE public.nfts_market_view TO authenticated;
GRANT ALL ON TABLE public.nfts_market_view TO service_role;


--
-- Name: TABLE nonces; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.nonces TO anon;
GRANT ALL ON TABLE public.nonces TO authenticated;
GRANT ALL ON TABLE public.nonces TO service_role;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.profiles TO anon;
GRANT ALL ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;


--
-- Name: TABLE user_wallets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_wallets TO anon;
GRANT ALL ON TABLE public.user_wallets TO authenticated;
GRANT ALL ON TABLE public.user_wallets TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--


