-- ==========================================================================
-- WEEPERS: lock down the Supabase tables the app uses
-- Run this once in the Supabase SQL editor (Project > SQL Editor > New query).
-- It is safe to run again.
--
-- What it does
--   * Turns on Row Level Security, so the public anon key can no longer
--     update or delete rows.
--   * Lets the public read only the non-secret item columns. The ownership
--     answer, stash location and payment handles stay hidden.
--   * Adds claim_item(), which checks an answer inside the database and only
--     then returns the private return details.
--   * Lets the app create users but not read or change them.
--
-- Until the app uses real Supabase Auth, nobody can edit or delete posts from
-- the browser. Do that from the dashboard (or with the service role key).
-- ==========================================================================

-- ---------- weepers_items -------------------------------------------------
ALTER TABLE public.weepers_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS weepers_items_public_read ON public.weepers_items;
CREATE POLICY weepers_items_public_read ON public.weepers_items
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS weepers_items_public_insert ON public.weepers_items;
CREATE POLICY weepers_items_public_insert ON public.weepers_items
  FOR INSERT TO anon, authenticated WITH CHECK (status = 'active');
-- No UPDATE or DELETE policies: with RLS on, those are refused.

-- Column-level read access: everything except the secrets.
REVOKE SELECT ON public.weepers_items FROM anon, authenticated;
GRANT SELECT (
  id, user_id, type, title, category, image, lat, lng, time_ago,
  finder_name, finder_aura, description, return_method, verification_q,
  stash_expires, bounty, safe_zone_name, status, created_at
) ON public.weepers_items TO anon, authenticated;
GRANT INSERT ON public.weepers_items TO anon, authenticated;
REVOKE UPDATE, DELETE ON public.weepers_items FROM anon, authenticated;

-- ---------- claim check ---------------------------------------------------
-- Answers are compared after lower-casing and stripping punctuation and
-- extra spaces. The app normalizes the same way before it sends them.
CREATE OR REPLACE FUNCTION public.weepers_normalize(t TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT trim(regexp_replace(lower(coalesce(t, '')), '[^a-z0-9]+', ' ', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.claim_item(p_item_id TEXT, p_answer TEXT)
RETURNS TABLE (
  matched BOOLEAN,
  return_method TEXT,
  stash_photo TEXT,
  stash_micro_desc TEXT,
  stash_expires TEXT,
  safe_zone_name TEXT,
  safe_zone_address TEXT,
  venmo TEXT,
  cashapp TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec public.weepers_items%ROWTYPE;
BEGIN
  SELECT * INTO rec FROM public.weepers_items WHERE id::text = p_item_id AND status = 'active';
  IF NOT FOUND
     OR public.weepers_normalize(rec.verification_a) = ''
     OR public.weepers_normalize(rec.verification_a) <> public.weepers_normalize(p_answer) THEN
    RETURN QUERY SELECT false, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  RETURN QUERY SELECT true, rec.return_method::text, rec.stash_photo::text, rec.stash_micro_desc::text,
    rec.stash_expires::text, rec.safe_zone_name::text, rec.safe_zone_address::text, rec.venmo::text, rec.cashapp::text;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_item(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_item(TEXT, TEXT) TO anon, authenticated;

-- ---------- weepers_users -------------------------------------------------
ALTER TABLE public.weepers_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS weepers_users_signup ON public.weepers_users;
CREATE POLICY weepers_users_signup ON public.weepers_users
  FOR INSERT TO anon, authenticated WITH CHECK (true);
-- No SELECT, UPDATE or DELETE policies: emails and payment handles can't be
-- read or overwritten through the public key.
REVOKE SELECT, UPDATE, DELETE ON public.weepers_users FROM anon, authenticated;
GRANT INSERT ON public.weepers_users TO anon, authenticated;
