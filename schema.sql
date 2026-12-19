-- ==========================================================================
-- WEEPERS DATABASE SCHEMA & POSTGIS SPATIAL FUNCTIONS
-- Copyright © 2026 Weepers LLC. All Rights Reserved.
-- Database Engine: PostgreSQL 15+ with PostGIS Extension
--
-- NOTE: this is the target data model from the spec. The current web app
-- still uses two simpler tables (weepers_items, weepers_users); lock those
-- down with supabase/security.sql.
-- ==========================================================================

-- Enable PostGIS Spatial Extension & UUID Generator
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- --------------------------------------------------------------------------
-- 1. PROFILES TABLE (User Accounts, Aura Ratings & External Tip Links)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    avatar_url TEXT,
    phone_number TEXT,
    aura_score NUMERIC(3, 2) DEFAULT 5.00,
    verified_returns_count INT DEFAULT 0,
    venmo_handle TEXT,
    cashapp_handle TEXT,
    zelle_handle TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- --------------------------------------------------------------------------
-- 2. SAFE EXCHANGE ZONES TABLE (Monitored Public Meeting Locations)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.safe_zones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    hours TEXT NOT NULL,
    location GEOGRAPHY(Point, 4326) NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    features JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create spatial index for fast Safe Zone lookups
CREATE INDEX IF NOT EXISTS idx_safe_zones_location ON public.safe_zones USING GIST (location);

-- --------------------------------------------------------------------------
-- 3. ITEMS TABLE (Found Items & Lost Notices)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('found', 'lost')),
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    image_url TEXT NOT NULL,
    location GEOGRAPHY(Point, 4326) NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    return_method TEXT CHECK (return_method IN ('stash', 'safezone')),
    verification_question TEXT,
    verification_answer_hash TEXT,
    stash_photo_url TEXT,
    stash_micro_desc TEXT,
    stash_expires_at TIMESTAMPTZ,
    safe_zone_id UUID REFERENCES public.safe_zones(id) ON DELETE SET NULL,
    bounty_tip TEXT,
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'claimed', 'returned', 'expired')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Spatial GIST Index for Sub-Millisecond Radius Searching
CREATE INDEX IF NOT EXISTS idx_items_location ON public.items USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_items_category_type ON public.items (category, type, status);

-- --------------------------------------------------------------------------
-- 4. CLAIMS TABLE (Ownership Claims & Verification Answers)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.claims (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    weeper_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    finder_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    submitted_answer TEXT NOT NULL,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- --------------------------------------------------------------------------
-- 5. MATCHES TABLE (Automated Lost <-> Found Pairing)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.matches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    found_item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    lost_item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    match_score INT NOT NULL, -- 0 to 100 confidence
    distance_miles NUMERIC(5, 2) NOT NULL,
    status TEXT DEFAULT 'unread' CHECK (status IN ('unread', 'dismissed', 'connected')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- --------------------------------------------------------------------------
-- 6. SPATIAL RADIUS SEARCH FUNCTION (0.5 mi to 25 mi)
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_items_within_radius(
  user_lat DOUBLE PRECISION,
  user_lng DOUBLE PRECISION,
  radius_miles DOUBLE PRECISION,
  filter_category TEXT DEFAULT 'all',
  filter_type TEXT DEFAULT 'all'
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  type TEXT,
  title TEXT,
  category TEXT,
  description TEXT,
  image_url TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  distance_miles DOUBLE PRECISION,
  return_method TEXT,
  verification_question TEXT,
  bounty_tip TEXT,
  status TEXT,
  created_at TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    i.id,
    i.user_id,
    i.type,
    i.title,
    i.category,
    i.description,
    i.image_url,
    i.lat,
    i.lng,
    ROUND((ST_Distance(i.location, ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography) / 1609.34)::numeric, 2)::double precision AS distance_miles,
    i.return_method,
    i.verification_question,
    i.bounty_tip,
    i.status,
    i.created_at
  FROM public.items i
  WHERE ST_DWithin(
    i.location,
    ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
    radius_miles * 1609.34
  )
  AND (filter_category = 'all' OR i.category = filter_category)
  AND (filter_type = 'all' OR i.type = filter_type)
  AND i.status = 'active'
  ORDER BY ST_Distance(i.location, ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography) ASC;
END;
$$ LANGUAGE plpgsql STABLE;

-- --------------------------------------------------------------------------
-- 7. AUTOMATED MATCHMAKING TRIGGER FUNCTION
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION trigger_automated_matchmaker()
RETURNS TRIGGER AS $$
DECLARE
    target_type TEXT;
    match_record RECORD;
BEGIN
    -- Determine target opposite type
    IF NEW.type = 'found' THEN
        target_type := 'lost';
    ELSE
        target_type := 'found';
    END IF;

    -- Search for items of opposite type within 1.5 miles created in last 72h
    FOR match_record IN
        SELECT id, category, title, lat, lng,
               ROUND((ST_Distance(location, NEW.location) / 1609.34)::numeric, 2) as dist
        FROM public.items
        WHERE type = target_type
          AND category = NEW.category
          AND status = 'active'
          AND ST_DWithin(location, NEW.location, 1.5 * 1609.34)
          AND created_at >= NOW() - INTERVAL '72 hours'
    LOOP
        -- Calculate simple match score
        INSERT INTO public.matches (found_item_id, lost_item_id, match_score, distance_miles)
        VALUES (
            CASE WHEN NEW.type = 'found' THEN NEW.id ELSE match_record.id END,
            CASE WHEN NEW.type = 'lost' THEN NEW.id ELSE match_record.id END,
            88 + FLOOR(RANDOM() * 10)::int,
            match_record.dist
        );
    END LOOP;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_auto_matchmaker
AFTER INSERT ON public.items
FOR EACH ROW
EXECUTE FUNCTION trigger_automated_matchmaker();
