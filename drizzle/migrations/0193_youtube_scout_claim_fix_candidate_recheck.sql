-- 1) first-party claim: never-finished rows (released or expired lease) are due again
DROP FUNCTION IF EXISTS public.claim_youtube_first_party_podcasts(int, int);
CREATE OR REPLACE FUNCTION public.claim_youtube_first_party_podcasts(p_limit int, p_lease_minutes int DEFAULT 30, p_skip_open_candidates boolean DEFAULT false)
RETURNS TABLE(id uuid, title text, rss_url text, website_url text, spotify_publisher text, attempts int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT p.id, p.title, p.rss_url, p.website_url, p.spotify_publisher, COALESCE(s.attempts, 0) AS attempts
    FROM podcasts p
    LEFT JOIN podcast_youtube_first_party_state s ON s.podcast_id = p.id
    WHERE p.language_decision = 'accept_hungarian'
      AND p.youtube_channel_id IS NULL
      AND p.youtube_pairing_status IS DISTINCT FROM 'paired'
      AND p.rss_url IS NOT NULL
      AND (s.podcast_id IS NULL OR (
        (s.claimed_until IS NULL OR s.claimed_until <= now())
        AND (s.last_checked_at IS NULL OR (s.next_check_at IS NOT NULL AND s.next_check_at <= now()))))
      -- shows with open suggestions get the same link check inside the candidate re-check lane
      AND (NOT p_skip_open_candidates OR NOT EXISTS (
        SELECT 1 FROM podcast_youtube_candidates c
        LEFT JOIN podcast_youtube_candidate_recheck_state r ON r.podcast_id = c.podcast_id
        WHERE c.podcast_id = p.id AND c.status = 'candidate' AND c.validated_by IS NULL
          AND COALESCE(c.confidence, '') NOT ILIKE 'manual%' AND COALESCE(c.found_by, '') NOT ILIKE 'manual%'
          AND r.last_checked_at IS NULL))
    ORDER BY (s.podcast_id IS NULL OR s.last_checked_at IS NULL) DESC,
      CASE WHEN p.shadow_rank_tier IN ('S','A','B') THEN 0 WHEN p.shadow_rank_tier IS NULL THEN 1 ELSE 2 END,
      (p.youtube_last_scouted_at IS NULL),
      p.shadow_rank_tier NULLS LAST, p.id
    LIMIT LEAST(GREATEST(p_limit, 1), 12)
  ), ins AS (
    INSERT INTO podcast_youtube_first_party_state AS st (podcast_id, claimed_until)
    SELECT picked.id, now() + make_interval(mins => LEAST(GREATEST(p_lease_minutes, 5), 240)) FROM picked
    ON CONFLICT (podcast_id) DO UPDATE SET claimed_until = EXCLUDED.claimed_until
      WHERE st.claimed_until IS NULL OR st.claimed_until <= now()
    RETURNING st.podcast_id
  )
  SELECT picked.id, picked.title, picked.rss_url, picked.website_url, picked.spotify_publisher, picked.attempts
  FROM picked JOIN ins ON ins.podcast_id = picked.id;
END $$;

-- 2) candidate re-check lane: durable coverage + lease
CREATE TABLE IF NOT EXISTS public.podcast_youtube_candidate_recheck_state (
  podcast_id uuid PRIMARY KEY REFERENCES public.podcasts(id) ON DELETE CASCADE,
  claimed_until timestamptz,
  last_checked_at timestamptz,
  next_check_at timestamptz,
  attempts int NOT NULL DEFAULT 0,
  outcome text,
  detail jsonb
);
GRANT ALL ON public.podcast_youtube_candidate_recheck_state TO service_role;
ALTER TABLE public.podcast_youtube_candidate_recheck_state ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS podcast_youtube_candidate_recheck_state_next_idx ON public.podcast_youtube_candidate_recheck_state (next_check_at);

REVOKE ALL ON FUNCTION public.claim_youtube_first_party_podcasts(int, int, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_youtube_first_party_podcasts(int, int, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_youtube_candidate_recheck_podcasts(p_limit int, p_lease_minutes int DEFAULT 30)
RETURNS TABLE(id uuid, title text, rss_url text, website_url text, spotify_publisher text, attempts int, candidates jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH elig AS (
    SELECT c.podcast_id, max(c.match_score) AS best,
      jsonb_agg(jsonb_build_object('youtube_channel_id', c.youtube_channel_id, 'match_score', c.match_score)
        ORDER BY c.match_score DESC NULLS LAST, c.youtube_channel_id) AS cands
    FROM podcast_youtube_candidates c
    WHERE c.status = 'candidate' AND c.validated_by IS NULL
      AND COALESCE(c.confidence, '') NOT ILIKE 'manual%' AND COALESCE(c.found_by, '') NOT ILIKE 'manual%'
      AND c.youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$'
    GROUP BY c.podcast_id
  ), picked AS (
    SELECT p.id, p.title, p.rss_url, p.website_url, p.spotify_publisher, COALESCE(s.attempts, 0) AS attempts, elig.cands
    FROM podcasts p
    JOIN elig ON elig.podcast_id = p.id
    LEFT JOIN podcast_youtube_candidate_recheck_state s ON s.podcast_id = p.id
    WHERE p.language_decision = 'accept_hungarian'
      AND p.youtube_channel_id IS NULL
      AND p.youtube_pairing_status IS DISTINCT FROM 'paired'
      AND p.rss_url IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM podcast_youtube_candidates x WHERE x.podcast_id = p.id AND x.status = 'confirmed')
      AND (s.podcast_id IS NULL OR (
        (s.claimed_until IS NULL OR s.claimed_until <= now())
        AND (s.last_checked_at IS NULL OR (s.next_check_at IS NOT NULL AND s.next_check_at <= now()))))
    ORDER BY (s.podcast_id IS NULL OR s.last_checked_at IS NULL) DESC,
      CASE p.shadow_rank_tier WHEN 'S' THEN 0 WHEN 'A' THEN 1 WHEN 'B' THEN 2 WHEN 'C' THEN 3 WHEN 'D' THEN 5 WHEN 'E' THEN 6 ELSE 4 END,
      elig.best DESC NULLS LAST, p.id
    LIMIT LEAST(GREATEST(p_limit, 1), 12)
  ), ins AS (
    INSERT INTO podcast_youtube_candidate_recheck_state AS st (podcast_id, claimed_until)
    SELECT picked.id, now() + make_interval(mins => LEAST(GREATEST(p_lease_minutes, 5), 240)) FROM picked
    ON CONFLICT (podcast_id) DO UPDATE SET claimed_until = EXCLUDED.claimed_until
      WHERE st.claimed_until IS NULL OR st.claimed_until <= now()
    RETURNING st.podcast_id
  )
  SELECT picked.id, picked.title, picked.rss_url, picked.website_url, picked.spotify_publisher, picked.attempts, picked.cands
  FROM picked JOIN ins ON ins.podcast_id = picked.id;
END $$;
REVOKE ALL ON FUNCTION public.claim_youtube_candidate_recheck_podcasts(int, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_youtube_candidate_recheck_podcasts(int, int) TO service_role;

-- 3) one scout run at a time
CREATE TABLE IF NOT EXISTS public.youtube_scout_run_lease (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  owner text,
  locked_until timestamptz NOT NULL,
  acquired_at timestamptz
);
GRANT ALL ON public.youtube_scout_run_lease TO service_role;
ALTER TABLE public.youtube_scout_run_lease ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.acquire_youtube_scout_run_v1(p_owner text, p_seconds int)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rc int;
BEGIN
  INSERT INTO youtube_scout_run_lease AS l (id, owner, locked_until, acquired_at)
  VALUES (true, p_owner, now() + make_interval(secs => LEAST(GREATEST(p_seconds, 30), 600)), now())
  ON CONFLICT (id) DO UPDATE SET owner = EXCLUDED.owner, locked_until = EXCLUDED.locked_until, acquired_at = now()
    WHERE l.locked_until <= now();
  GET DIAGNOSTICS v_rc = ROW_COUNT;
  RETURN v_rc > 0;
END $$;
CREATE OR REPLACE FUNCTION public.release_youtube_scout_run_v1(p_owner text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE youtube_scout_run_lease SET locked_until = now() WHERE id AND owner = p_owner;
$$;
REVOKE ALL ON FUNCTION public.acquire_youtube_scout_run_v1(text, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_youtube_scout_run_v1(text, int) TO service_role;
REVOKE ALL ON FUNCTION public.release_youtube_scout_run_v1(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_youtube_scout_run_v1(text) TO service_role;

-- 4) row-locked apply: adds the candidate_recheck lane and two evidence kinds
CREATE OR REPLACE FUNCTION public.apply_youtube_channel_evidence_v1(
  p_podcast_id uuid, p_lane text, p_candidates jsonb, p_winner_channel_id text, p_evidence jsonb, p_mark_scouted boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_status text; v_channel text; v_lang text; v_scouted timestamptz; v_count int;
  c jsonb; v_rc int; v_written int := 0; v_protected int := 0;
  v_outcome text := 'recorded'; v_matches int; v_show text; v_min int;
BEGIN
  IF p_lane NOT IN ('search', 'first_party', 'candidate_recheck') THEN RAISE EXCEPTION 'invalid lane'; END IF;
  SELECT youtube_pairing_status, youtube_channel_id, language_decision, youtube_last_scouted_at, youtube_episode_count
    INTO v_status, v_channel, v_lang, v_scouted, v_count
  FROM podcasts WHERE id = p_podcast_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'podcast_missing'); END IF;

  FOR c IN SELECT * FROM jsonb_array_elements(COALESCE(p_candidates, '[]'::jsonb)) LOOP
    IF COALESCE(c->>'youtube_channel_id', '') !~ '^UC[A-Za-z0-9_-]{22}$' THEN CONTINUE; END IF;
    INSERT INTO podcast_youtube_candidates AS pc (podcast_id, youtube_channel_id, channel_title, channel_description, channel_thumbnail_url,
      subscriber_count, video_count, match_score, confidence, status, found_by, validated_by, validation_reason, updated_at)
    VALUES (p_podcast_id, c->>'youtube_channel_id', c->>'channel_title', left(c->>'channel_description', 1000), c->>'channel_thumbnail_url',
      NULLIF(c->>'subscriber_count', '')::bigint, NULLIF(c->>'video_count', '')::int, NULLIF(c->>'match_score', '')::numeric,
      'auto', 'candidate',
      CASE p_lane WHEN 'search' THEN 'youtube-channel-scout' WHEN 'first_party' THEN 'youtube-first-party-link' ELSE 'youtube-candidate-recheck' END, NULL,
      COALESCE(c->'reason', '{}'::jsonb), now())
    ON CONFLICT (podcast_id, youtube_channel_id) DO UPDATE SET
      channel_title = COALESCE(EXCLUDED.channel_title, pc.channel_title),
      channel_description = COALESCE(EXCLUDED.channel_description, pc.channel_description),
      channel_thumbnail_url = COALESCE(EXCLUDED.channel_thumbnail_url, pc.channel_thumbnail_url),
      subscriber_count = COALESCE(EXCLUDED.subscriber_count, pc.subscriber_count),
      video_count = COALESCE(EXCLUDED.video_count, pc.video_count),
      match_score = GREATEST(COALESCE(pc.match_score, 0), COALESCE(EXCLUDED.match_score, 0)),
      validation_reason = CASE WHEN jsonb_typeof(pc.validation_reason) = 'object' THEN pc.validation_reason ELSE '{}'::jsonb END || EXCLUDED.validation_reason,
      updated_at = now()
    WHERE pc.status = 'candidate' AND pc.validated_by IS NULL
      AND COALESCE(pc.confidence, '') NOT ILIKE 'manual%' AND COALESCE(pc.found_by, '') NOT ILIKE 'manual%';
    GET DIAGNOSTICS v_rc = ROW_COUNT;
    IF v_rc > 0 THEN v_written := v_written + 1; ELSE v_protected := v_protected + 1; END IF;
  END LOOP;

  IF p_winner_channel_id IS NOT NULL THEN
    v_matches := COALESCE(NULLIF(p_evidence->>'episode_matches', '')::int, 0);
    v_show := p_evidence->>'show_evidence';
    v_min := CASE v_show WHEN 'channel_title' THEN 2 WHEN 'rss_feed_link' THEN 2 WHEN 'rss_video_link' THEN 2
      WHEN 'publisher_site_link' THEN 3 WHEN 'publisher_name' THEN 3 ELSE NULL END;
    IF v_min IS NULL OR v_matches < v_min
       OR (p_lane = 'search' AND v_show <> 'channel_title')
       OR (p_lane = 'first_party' AND v_show NOT IN ('rss_feed_link', 'publisher_site_link', 'rss_video_link'))
       OR (v_show = 'channel_title' AND COALESCE(NULLIF(p_evidence->>'title_score', '')::numeric, 0) < 0.85)
       OR (v_show = 'publisher_name' AND COALESCE(NULLIF(p_evidence->>'publisher_score', '')::numeric, 0) < 0.9)
       OR (v_show = 'rss_video_link' AND COALESCE(NULLIF(p_evidence->>'linked_video_matches', '')::int, 0) < 2) THEN
      v_outcome := 'insufficient_evidence';
    ELSIF v_lang IS DISTINCT FROM 'accept_hungarian' THEN
      v_outcome := 'not_eligible';
    ELSIF v_channel IS NOT NULL OR v_status = 'paired' THEN
      v_outcome := 'already_paired';
    ELSIF EXISTS (SELECT 1 FROM podcast_youtube_candidates x WHERE x.podcast_id = p_podcast_id AND x.status = 'confirmed') THEN
      v_outcome := 'blocked_existing_confirmed';
    ELSE
      UPDATE podcast_youtube_candidates pc SET status = 'confirmed', confidence = 'evidence_auto', validated_by = 'channel_evidence_v1',
        validation_reason = CASE WHEN jsonb_typeof(pc.validation_reason) = 'object' THEN pc.validation_reason ELSE '{}'::jsonb END
          || jsonb_build_object('confirm_lane', p_lane, 'confirm_evidence', p_evidence),
        updated_at = now()
      WHERE pc.podcast_id = p_podcast_id AND pc.youtube_channel_id = p_winner_channel_id
        AND pc.status = 'candidate' AND pc.validated_by IS NULL
        AND COALESCE(pc.confidence, '') NOT ILIKE 'manual%' AND COALESCE(pc.found_by, '') NOT ILIKE 'manual%';
      GET DIAGNOSTICS v_rc = ROW_COUNT;
      IF v_rc = 0 THEN
        v_outcome := 'blocked_protected_candidate';
      ELSE
        INSERT INTO podcast_youtube_channel_confirm_log (podcast_id, youtube_channel_id, lane, evidence, before_state)
        VALUES (p_podcast_id, p_winner_channel_id, p_lane, COALESCE(p_evidence, '{}'::jsonb),
          jsonb_build_object('youtube_pairing_status', v_status, 'youtube_last_scouted_at', v_scouted, 'youtube_episode_count', v_count));
        UPDATE podcasts SET youtube_channel_id = p_winner_channel_id,
          youtube_channel_title = (SELECT x.channel_title FROM podcast_youtube_candidates x WHERE x.podcast_id = p_podcast_id AND x.youtube_channel_id = p_winner_channel_id),
          youtube_pairing_status = 'paired', youtube_paired_at = now(),
          youtube_last_scouted_at = CASE WHEN p_mark_scouted THEN now() ELSE youtube_last_scouted_at END
        WHERE id = p_podcast_id AND youtube_channel_id IS NULL;
        v_outcome := 'confirmed';
      END IF;
    END IF;
  END IF;

  IF v_outcome <> 'confirmed' AND p_mark_scouted THEN
    UPDATE podcasts SET youtube_last_scouted_at = now(),
      youtube_pairing_status = CASE WHEN youtube_channel_id IS NULL AND youtube_pairing_status IS DISTINCT FROM 'paired' THEN 'no_match' ELSE youtube_pairing_status END
    WHERE id = p_podcast_id;
  END IF;

  RETURN jsonb_build_object('outcome', v_outcome, 'written', v_written, 'protected', v_protected);
END $$;
REVOKE ALL ON FUNCTION public.apply_youtube_channel_evidence_v1(uuid, text, jsonb, text, jsonb, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_youtube_channel_evidence_v1(uuid, text, jsonb, text, jsonb, boolean) TO service_role;