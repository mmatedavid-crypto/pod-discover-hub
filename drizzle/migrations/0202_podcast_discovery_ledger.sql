-- Private new-show discovery ledger. Service-role only.

CREATE TABLE public.podcast_discovery_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_key text NOT NULL UNIQUE,
  lane text NOT NULL CHECK (lane IN ('podcast_index','youtube_search','source_page','announcement')),
  title text NOT NULL,
  title_norm text NOT NULL DEFAULT '',
  publisher text,
  rss_url text,
  rss_url_norm text,
  pi_id bigint,
  apple_id bigint,
  spotify_id text,
  youtube_channel_id text,
  youtube_playlist_id text,
  youtube_video_ids text[] NOT NULL DEFAULT '{}',
  website_url text,
  source_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  language_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  launch_at timestamptz,
  first_episode_at timestamptz,
  latest_episode_at timestamptz,
  episode_count integer,
  is_new_launch boolean NOT NULL DEFAULT false,
  decision text NOT NULL CHECK (decision IN ('new','known','needs_review','ready_for_existing_ingest','staged','imported','rejected_by_pipeline','rejected_language','rejected_not_show','duplicate_lead')),
  decision_reason text,
  known_podcast_id uuid REFERENCES public.podcasts(id) ON DELETE SET NULL,
  staging_id uuid,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_error text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX podcast_discovery_leads_decision_idx ON public.podcast_discovery_leads (decision, is_new_launch DESC, first_episode_at DESC NULLS LAST);
CREATE INDEX podcast_discovery_leads_rss_norm_idx ON public.podcast_discovery_leads (rss_url_norm) WHERE rss_url_norm IS NOT NULL;
CREATE INDEX podcast_discovery_leads_known_podcast_idx ON public.podcast_discovery_leads (known_podcast_id) WHERE known_podcast_id IS NOT NULL;
CREATE INDEX podcast_discovery_leads_lane_idx ON public.podcast_discovery_leads (lane, decision, next_attempt_at);
REVOKE ALL ON public.podcast_discovery_leads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_discovery_leads TO service_role;
ALTER TABLE public.podcast_discovery_leads ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.podcast_discovery_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lane text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  outcome text NOT NULL DEFAULT 'running' CHECK (outcome IN ('running','ok','skipped','error')),
  scanned integer NOT NULL DEFAULT 0,
  truly_new integer NOT NULL DEFAULT 0,
  duplicates integer NOT NULL DEFAULT 0,
  language_rejects integer NOT NULL DEFAULT 0,
  eligible_imports integer NOT NULL DEFAULT 0,
  leads_saved integer NOT NULL DEFAULT 0,
  errors integer NOT NULL DEFAULT 0,
  youtube_searches integer NOT NULL DEFAULT 0,
  youtube_other_units integer NOT NULL DEFAULT 0,
  pages_fetched integer NOT NULL DEFAULT 0,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text
);
CREATE INDEX podcast_discovery_runs_lane_idx ON public.podcast_discovery_runs (lane, started_at DESC);
REVOKE ALL ON public.podcast_discovery_runs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_discovery_runs TO service_role;
ALTER TABLE public.podcast_discovery_runs ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.podcast_discovery_youtube_reservations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quota_day text NOT NULL,
  owner text NOT NULL,
  searches integer NOT NULL DEFAULT 0,
  other_units integer NOT NULL DEFAULT 0,
  reserved_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX podcast_discovery_youtube_reservations_day_idx ON public.podcast_discovery_youtube_reservations (quota_day);
REVOKE ALL ON public.podcast_discovery_youtube_reservations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_discovery_youtube_reservations TO service_role;
ALTER TABLE public.podcast_discovery_youtube_reservations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.podcast_discovery_lease (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  owner text NOT NULL,
  locked_until timestamptz NOT NULL,
  acquired_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.podcast_discovery_lease FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_discovery_lease TO service_role;
ALTER TABLE public.podcast_discovery_lease ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_settings (key, value, updated_at) VALUES
 ('podcast_discovery_controls', '{
   "enabled": true,
   "new_launch_days": 90,
   "podcast_index": {"enabled": true, "lookback_hours": 168, "overlap_hours": 12, "max_stage_per_run": 15},
   "youtube_search": {"enabled": true, "max_searches_per_day": 3, "max_searches_per_run": 1, "published_within_days": 7, "max_channels_per_run": 5, "min_duration_seconds": 480,
     "terms": ["új podcast első epizód", "podcast első adás", "podcast 1. rész", "új műsor indul podcast", "podcast premier első rész", "elindult az új podcast"]},
   "source_pages": {"enabled": true, "pages_per_run": 1, "max_resolve_per_run": 8}
 }'::jsonb, now()),
 ('podcast_discovery_state', '{}'::jsonb, now())
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.acquire_podcast_discovery_run_v1(p_owner text, p_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_rc int;
BEGIN
  INSERT INTO podcast_discovery_lease AS l (id, owner, locked_until, acquired_at)
  VALUES (true, p_owner, now() + make_interval(secs => LEAST(GREATEST(p_seconds, 30), 600)), now())
  ON CONFLICT (id) DO UPDATE SET owner = EXCLUDED.owner, locked_until = EXCLUDED.locked_until, acquired_at = now()
    WHERE l.locked_until <= now();
  GET DIAGNOSTICS v_rc = ROW_COUNT;
  RETURN v_rc > 0;
END $fn$;

CREATE OR REPLACE FUNCTION public.release_podcast_discovery_run_v1(p_owner text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $fn$
  UPDATE podcast_discovery_lease SET locked_until = now() WHERE id AND owner = p_owner;
$fn$;

-- Lane state is patched key by key so one lane never overwrites another lane's cursor.
CREATE OR REPLACE FUNCTION public.podcast_discovery_patch_state_v1(p_lane text, p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v jsonb;
BEGIN
  INSERT INTO app_settings (key, value, updated_at) VALUES ('podcast_discovery_state', '{}'::jsonb, now()) ON CONFLICT (key) DO NOTHING;
  UPDATE app_settings
     SET value = jsonb_set(COALESCE(value, '{}'::jsonb), ARRAY[p_lane], COALESCE(value -> p_lane, '{}'::jsonb) || COALESCE(p_patch, '{}'::jsonb)),
         updated_at = now()
   WHERE key = 'podcast_discovery_state'
   RETURNING value -> p_lane INTO v;
  RETURN v;
END $fn$;

-- YouTube calls of the discovery worker are counted in the SAME daily counter and against the SAME
-- caps as youtube-channel-scout. The caller must hold the scout's run lease, so the scout (the only
-- other writer of the counter) cannot overwrite the increment; the discovery share is capped at 4.
CREATE OR REPLACE FUNCTION public.reserve_youtube_discovery_units_v1(p_owner text, p_searches integer, p_other integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  v_day text := to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD');
  v_key text := 'youtube_api_usage_' || v_day;
  v_ctrl jsonb; v_dctrl jsonb; v_val jsonb;
  v_scout_cap int; v_other_cap int; v_disc_cap int; v_disc_used int; v_s int; v_o int;
  v_ps int := GREATEST(COALESCE(p_searches, 0), 0); v_po int := GREATEST(COALESCE(p_other, 0), 0);
BEGIN
  IF v_ps + v_po = 0 OR v_ps > 2 OR v_po > 10 THEN RETURN jsonb_build_object('ok', false, 'reason', 'bad_request'); END IF;
  IF NOT EXISTS (SELECT 1 FROM youtube_scout_run_lease WHERE id AND owner = p_owner AND locked_until > now()) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'lease_not_held');
  END IF;
  SELECT value INTO v_ctrl FROM app_settings WHERE key = 'youtube_scout_controls';
  SELECT value -> 'youtube_search' INTO v_dctrl FROM app_settings WHERE key = 'podcast_discovery_controls';
  v_scout_cap := GREATEST(1, LEAST(90, COALESCE((v_ctrl ->> 'max_searches_per_day')::int, 20)));
  v_other_cap := GREATEST(100, LEAST(5000, COALESCE((v_ctrl ->> 'max_other_units_per_day')::int, 2500)));
  v_disc_cap := GREATEST(0, LEAST(4, COALESCE((v_dctrl ->> 'max_searches_per_day')::int, 3)));
  INSERT INTO app_settings (key, value, updated_at) VALUES (v_key, '{}'::jsonb, now()) ON CONFLICT (key) DO NOTHING;
  SELECT value INTO v_val FROM app_settings WHERE key = v_key FOR UPDATE;
  v_s := GREATEST(0, COALESCE((v_val ->> 'searches')::int, 0));
  v_o := CASE WHEN v_val ? 'other_units' THEN GREATEST(0, COALESCE((v_val ->> 'other_units')::int, 0))
              ELSE GREATEST(0, COALESCE((v_val ->> 'units')::int, 0) - 100 * v_s) END;
  IF COALESCE(v_val ->> 'general_blocked_reason', v_val ->> 'blocked_reason', '') <> '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'shared_pool_blocked_today');
  END IF;
  IF v_ps > 0 THEN
    IF COALESCE(v_val ->> 'search_blocked_reason', '') <> '' THEN RETURN jsonb_build_object('ok', false, 'reason', 'search_blocked_today'); END IF;
    SELECT COALESCE(sum(searches), 0) INTO v_disc_used FROM podcast_discovery_youtube_reservations WHERE quota_day = v_day;
    IF v_disc_used + v_ps > v_disc_cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'discovery_daily_cap', 'used', v_disc_used, 'cap', v_disc_cap); END IF;
    IF v_s + v_ps > v_scout_cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'shared_search_cap', 'searches', v_s, 'cap', v_scout_cap); END IF;
  END IF;
  IF v_po > 0 THEN
    SELECT COALESCE(sum(other_units), 0) INTO v_disc_used FROM podcast_discovery_youtube_reservations WHERE quota_day = v_day;
    IF v_disc_used + v_po > 60 THEN RETURN jsonb_build_object('ok', false, 'reason', 'discovery_other_units_cap'); END IF;
    IF v_o + v_po > v_other_cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'shared_other_cap'); END IF;
  END IF;
  UPDATE app_settings
     SET value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(
           'searches', v_s + v_ps, 'other_units', v_o + v_po, 'units', (v_o + v_po) + 100 * (v_s + v_ps),
           'updated_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'quota_day', 'pacific'),
         updated_at = now()
   WHERE key = v_key;
  INSERT INTO podcast_discovery_youtube_reservations (quota_day, owner, searches, other_units) VALUES (v_day, p_owner, v_ps, v_po);
  RETURN jsonb_build_object('ok', true, 'quota_day', v_day, 'searches_today', v_s + v_ps, 'search_cap', v_scout_cap, 'other_units_today', v_o + v_po);
END $fn$;

-- Google refused a search for quota: record it where the scout reads it, under the same lease.
CREATE OR REPLACE FUNCTION public.note_youtube_discovery_search_block_v1(p_owner text, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_key text := 'youtube_api_usage_' || to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM youtube_scout_run_lease WHERE id AND owner = p_owner AND locked_until > now()) THEN RETURN false; END IF;
  UPDATE app_settings SET value = value || jsonb_build_object('search_blocked_reason', left(COALESCE(p_reason, 'quota'), 120)), updated_at = now()
   WHERE key = v_key AND COALESCE(value ->> 'search_blocked_reason', '') = '';
  RETURN FOUND;
END $fn$;

-- Duplicate check against the catalogue, earlier import decisions and the foreign-feed blocklist.
CREATE OR REPLACE FUNCTION public.podcast_discovery_match_known_v1(p_candidates jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  c jsonb; v_out jsonb := '[]'::jsonb;
  v_rss text; v_norm text; v_title text; v_pid uuid; v_how text;
  v_stg_id uuid; v_stg_decision text; v_stg_processed boolean; v_stg_reason text;
  v_blocked boolean; v_ch uuid[]; v_umb uuid; v_umb_n int; v_vids text[];
BEGIN
  IF jsonb_typeof(p_candidates) <> 'array' OR jsonb_array_length(p_candidates) > 400 THEN RAISE EXCEPTION 'bad_candidates'; END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(p_candidates) LOOP
    v_pid := NULL; v_how := NULL; v_stg_id := NULL; v_stg_decision := NULL; v_stg_processed := NULL; v_stg_reason := NULL;
    v_blocked := false; v_ch := NULL; v_umb := NULL; v_umb_n := 0; v_norm := NULL;
    v_rss := NULLIF(btrim(c ->> 'rss_url'), ''); v_title := NULLIF(btrim(c ->> 'title'), '');
    SELECT array_agg(x) INTO v_vids FROM jsonb_array_elements_text(COALESCE(c -> 'youtube_video_ids', '[]'::jsonb)) x;
    IF v_rss IS NOT NULL THEN
      v_norm := normalize_rss_url(v_rss);
      v_pid := find_existing_podcast(v_rss, NULL);
      IF v_pid IS NOT NULL THEN v_how := 'rss'; END IF;
      IF v_pid IS NULL THEN
        SELECT h.podcast_id INTO v_pid FROM rss_url_history h JOIN podcasts p ON p.id = h.podcast_id
         WHERE h.old_url = v_rss OR h.new_url = v_rss OR normalize_rss_url(h.old_url) = v_norm LIMIT 1;
        IF v_pid IS NOT NULL THEN v_how := 'rss_history'; END IF;
      END IF;
      SELECT EXISTS (SELECT 1 FROM podcast_feed_blocklist b
                      WHERE lower(b.rss_url_key) IN (lower(v_rss), lower(v_norm)) OR normalize_rss_url(b.rss_url) = v_norm) INTO v_blocked;
      SELECT s.id, s.decision, s.processed, s.reject_reason INTO v_stg_id, v_stg_decision, v_stg_processed, v_stg_reason
        FROM pi_feed_staging s WHERE s.rss_url = v_rss OR s.rss_url_norm = v_norm ORDER BY s.created_at DESC LIMIT 1;
    END IF;
    IF v_pid IS NULL AND v_vids IS NOT NULL THEN
      SELECT l.podcast_id INTO v_pid FROM episode_youtube_links l WHERE l.youtube_video_id = ANY (v_vids) AND l.status = 'confirmed' LIMIT 1;
      IF v_pid IS NOT NULL THEN v_how := 'video'; END IF;
    END IF;
    IF v_pid IS NULL AND (c ->> 'apple_id') ~ '^\d{5,}$' THEN
      SELECT p.id INTO v_pid FROM podcasts p WHERE p.apple_url ~ ('id' || (c ->> 'apple_id') || '(\D|$)') LIMIT 1;
      IF v_pid IS NOT NULL THEN v_how := 'apple'; END IF;
    END IF;
    IF v_pid IS NULL AND NULLIF(c ->> 'spotify_id', '') IS NOT NULL THEN
      SELECT p.id INTO v_pid FROM podcasts p WHERE p.spotify_id = c ->> 'spotify_id' LIMIT 1;
      IF v_pid IS NOT NULL THEN v_how := 'spotify'; END IF;
    END IF;
    IF v_pid IS NULL AND v_title IS NOT NULL THEN
      v_pid := find_existing_podcast(NULL, v_title);
      IF v_pid IS NOT NULL THEN v_how := 'title'; END IF;
    END IF;
    IF NULLIF(c ->> 'youtube_channel_id', '') IS NOT NULL THEN
      SELECT array_agg(p.id) INTO v_ch FROM podcasts p WHERE p.youtube_channel_id = c ->> 'youtube_channel_id';
    END IF;
    -- A new series published inside a known show's own feed ("ZAJ Podcast - ..." items of an umbrella feed).
    IF v_pid IS NULL AND COALESCE((c ->> 'check_umbrella')::boolean, false) AND v_title IS NOT NULL AND length(v_title) BETWEEN 3 AND 80 THEN
      SELECT e.podcast_id, count(*)::int INTO v_umb, v_umb_n
        FROM episodes e
       WHERE e.published_at > now() - interval '365 days'
         AND e.title ~* ('^\s*' || regexp_replace(v_title, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '(\s+podcast)?\s*[-–—:|#]')
       GROUP BY e.podcast_id HAVING count(*) >= 2 ORDER BY count(*) DESC LIMIT 1;
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'k', c ->> 'k', 'podcast_id', v_pid, 'how', v_how, 'blocked', v_blocked,
      'staging_id', v_stg_id, 'staging_decision', v_stg_decision, 'staging_processed', v_stg_processed, 'staging_reason', v_stg_reason,
      'channel_podcast_ids', COALESCE(to_jsonb(v_ch), '[]'::jsonb), 'umbrella_podcast_id', v_umb, 'umbrella_episodes', COALESCE(v_umb_n, 0)));
  END LOOP;
  RETURN v_out;
END $fn$;

-- Saves leads. Evidence accumulates; a decision already taken by the import pipeline, a known/duplicate
-- result or a rejection is never reopened by a later scan of the same source.
CREATE OR REPLACE FUNCTION public.podcast_discovery_upsert_leads_v1(p_leads jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE l jsonb; v_ins boolean; v_inserted int := 0; v_seen int := 0; v_new_inserted int := 0; v_keys jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(p_leads) <> 'array' OR jsonb_array_length(p_leads) > 400 THEN RAISE EXCEPTION 'bad_leads'; END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(p_leads) LOOP
    INSERT INTO podcast_discovery_leads AS d (
      lead_key, lane, title, title_norm, publisher, rss_url, rss_url_norm, pi_id, apple_id, spotify_id,
      youtube_channel_id, youtube_playlist_id, youtube_video_ids, website_url, source_urls, language_evidence,
      launch_at, first_episode_at, latest_episode_at, episode_count, is_new_launch, decision, decision_reason, known_podcast_id)
    VALUES (
      l ->> 'lead_key', l ->> 'lane', left(l ->> 'title', 300), COALESCE(normalize_podcast_title(l ->> 'title'), ''), NULLIF(left(l ->> 'publisher', 200), ''),
      NULLIF(l ->> 'rss_url', ''), normalize_rss_url(NULLIF(l ->> 'rss_url', '')), (l ->> 'pi_id')::bigint, (l ->> 'apple_id')::bigint, NULLIF(l ->> 'spotify_id', ''),
      NULLIF(l ->> 'youtube_channel_id', ''), NULLIF(l ->> 'youtube_playlist_id', ''),
      COALESCE((SELECT array_agg(DISTINCT x) FROM jsonb_array_elements_text(COALESCE(l -> 'youtube_video_ids', '[]'::jsonb)) x), '{}'),
      NULLIF(l ->> 'website_url', ''), COALESCE(l -> 'source_urls', '[]'::jsonb), COALESCE(l -> 'language_evidence', '{}'::jsonb),
      (l ->> 'launch_at')::timestamptz, (l ->> 'first_episode_at')::timestamptz, (l ->> 'latest_episode_at')::timestamptz, (l ->> 'episode_count')::int,
      COALESCE((l ->> 'is_new_launch')::boolean, false), l ->> 'decision', left(l ->> 'decision_reason', 300), (l ->> 'known_podcast_id')::uuid)
    ON CONFLICT (lead_key) DO UPDATE SET
      last_seen_at = now(), updated_at = now(),
      source_urls = (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM (SELECT DISTINCT x FROM jsonb_array_elements(d.source_urls || EXCLUDED.source_urls) x LIMIT 20) q),
      youtube_video_ids = (SELECT COALESCE(array_agg(DISTINCT x), '{}') FROM unnest(d.youtube_video_ids || EXCLUDED.youtube_video_ids) x),
      publisher = COALESCE(d.publisher, EXCLUDED.publisher),
      rss_url = COALESCE(d.rss_url, EXCLUDED.rss_url), rss_url_norm = COALESCE(d.rss_url_norm, EXCLUDED.rss_url_norm),
      pi_id = COALESCE(d.pi_id, EXCLUDED.pi_id), apple_id = COALESCE(d.apple_id, EXCLUDED.apple_id), spotify_id = COALESCE(d.spotify_id, EXCLUDED.spotify_id),
      youtube_channel_id = COALESCE(d.youtube_channel_id, EXCLUDED.youtube_channel_id), youtube_playlist_id = COALESCE(d.youtube_playlist_id, EXCLUDED.youtube_playlist_id),
      website_url = COALESCE(d.website_url, EXCLUDED.website_url),
      launch_at = COALESCE(d.launch_at, EXCLUDED.launch_at),
      first_episode_at = LEAST(d.first_episode_at, EXCLUDED.first_episode_at),
      latest_episode_at = GREATEST(d.latest_episode_at, EXCLUDED.latest_episode_at),
      episode_count = COALESCE(EXCLUDED.episode_count, d.episode_count),
      decision = CASE WHEN d.decision IN ('new','needs_review','ready_for_existing_ingest') THEN EXCLUDED.decision ELSE d.decision END,
      decision_reason = CASE WHEN d.decision IN ('new','needs_review','ready_for_existing_ingest') AND d.decision <> EXCLUDED.decision THEN EXCLUDED.decision_reason ELSE d.decision_reason END,
      known_podcast_id = CASE WHEN d.decision IN ('new','needs_review','ready_for_existing_ingest') THEN COALESCE(EXCLUDED.known_podcast_id, d.known_podcast_id) ELSE d.known_podcast_id END,
      is_new_launch = CASE WHEN d.decision IN ('new','needs_review','ready_for_existing_ingest') THEN EXCLUDED.is_new_launch ELSE d.is_new_launch END,
      decided_at = CASE WHEN d.decision IN ('new','needs_review','ready_for_existing_ingest') AND d.decision <> EXCLUDED.decision THEN now() ELSE d.decided_at END
    RETURNING (xmax = 0) INTO v_ins;
    v_seen := v_seen + 1;
    IF v_ins THEN
      v_inserted := v_inserted + 1;
      v_keys := v_keys || jsonb_build_array(l ->> 'lead_key');
      IF COALESCE((l ->> 'is_new_launch')::boolean, false) AND (l ->> 'decision') IN ('new','ready_for_existing_ingest') THEN v_new_inserted := v_new_inserted + 1; END IF;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('seen', v_seen, 'inserted', v_inserted, 'new_launch_inserted', v_new_inserted, 'inserted_keys', v_keys);
END $fn$;

-- Reads back what the normal import pipeline decided about staged leads.
CREATE OR REPLACE FUNCTION public.podcast_discovery_sync_staged_v1()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_imp int; v_rej int;
BEGIN
  WITH u AS (
    UPDATE podcast_discovery_leads d
       SET decision = 'imported', known_podcast_id = p.id, decision_reason = 'imported_by_existing_pipeline', decided_at = now(), updated_at = now()
      FROM podcasts p
     WHERE d.decision = 'staged' AND d.rss_url_norm IS NOT NULL AND p.rss_url_norm = d.rss_url_norm
    RETURNING 1)
  SELECT count(*) INTO v_imp FROM u;
  WITH u AS (
    UPDATE podcast_discovery_leads d
       SET decision = 'rejected_by_pipeline', decision_reason = left('pipeline:' || COALESCE(s.decision, '?') || ':' || COALESCE(s.reject_reason, ''), 300),
           decided_at = now(), updated_at = now()
      FROM pi_feed_staging s
     WHERE d.decision = 'staged' AND s.id = d.staging_id AND s.processed AND s.decision IN ('rejected', 'hidden', 'failed')
    RETURNING 1)
  SELECT count(*) INTO v_rej FROM u;
  RETURN jsonb_build_object('imported', v_imp, 'rejected_by_pipeline', v_rej,
    'still_staged', (SELECT count(*) FROM podcast_discovery_leads WHERE decision = 'staged'));
END $fn$;

REVOKE ALL ON FUNCTION public.acquire_podcast_discovery_run_v1(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_podcast_discovery_run_v1(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.podcast_discovery_patch_state_v1(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_youtube_discovery_units_v1(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.note_youtube_discovery_search_block_v1(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.podcast_discovery_match_known_v1(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.podcast_discovery_upsert_leads_v1(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.podcast_discovery_sync_staged_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_podcast_discovery_run_v1(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_podcast_discovery_run_v1(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.podcast_discovery_patch_state_v1(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_youtube_discovery_units_v1(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.note_youtube_discovery_search_block_v1(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.podcast_discovery_match_known_v1(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.podcast_discovery_upsert_leads_v1(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.podcast_discovery_sync_staged_v1() TO service_role;