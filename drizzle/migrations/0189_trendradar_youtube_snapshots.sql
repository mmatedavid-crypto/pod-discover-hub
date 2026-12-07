CREATE TABLE IF NOT EXISTS public.trendradar_youtube_view_snapshots (
  id bigserial PRIMARY KEY,
  youtube_video_id text NOT NULL,
  episode_id uuid NOT NULL,
  podcast_id uuid NOT NULL,
  observed_on date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  observed_at timestamptz NOT NULL DEFAULT now(),
  view_count bigint NOT NULL CHECK (view_count >= 0),
  UNIQUE (youtube_video_id, observed_on)
);
GRANT ALL ON public.trendradar_youtube_view_snapshots TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.trendradar_youtube_view_snapshots_id_seq TO service_role;
ALTER TABLE public.trendradar_youtube_view_snapshots ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS trv_snap_episode_day ON public.trendradar_youtube_view_snapshots (episode_id, observed_on);
CREATE INDEX IF NOT EXISTS trv_snap_podcast_day ON public.trendradar_youtube_view_snapshots (podcast_id, observed_on);
CREATE INDEX IF NOT EXISTS trv_snap_day ON public.trendradar_youtube_view_snapshots (observed_on);
CREATE INDEX IF NOT EXISTS eyl_confirmed_video_trendradar ON public.episode_youtube_links (youtube_video_id) WHERE status = 'confirmed' AND youtube_video_id IS NOT NULL;

INSERT INTO public.app_settings(key, value) VALUES
 ('trendradar_analytics_approval', '{"approved": false, "retention_days": 30, "note": "Csak tényleges, auditált Google YouTube API Services jóváhagyás után kapcsolható. Tulajdonosi jóváhagyás NEM YouTube-engedély."}'::jsonb),
 ('trendradar_collector_controls', '{"enabled": true, "batch_videos": 1000, "max_batch_videos": 1500, "daily_quota_units": 2000, "recent_days": 45}'::jsonb),
 ('trendradar_collector_state', '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Eligible = confirmed link, video id present, Hungarian podcast.
CREATE OR REPLACE FUNCTION public.trendradar_claim_batch_v1(p_limit int, p_lease_seconds int DEFAULT 900)
RETURNS TABLE(youtube_video_id text, episode_id uuid, podcast_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_state jsonb; v_today date := (now() AT TIME ZONE 'UTC')::date; v_recent int;
BEGIN
  SELECT value INTO v_state FROM app_settings WHERE key = 'trendradar_collector_state' FOR UPDATE;
  IF v_state IS NULL THEN RAISE EXCEPTION 'trendradar_state_missing'; END IF;
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz > now() THEN
    RETURN; -- another run holds the lease
  END IF;
  SELECT COALESCE((value->>'recent_days')::int, 45) INTO v_recent FROM app_settings WHERE key='trendradar_collector_controls';
  UPDATE app_settings SET value = v_state || jsonb_build_object('lease_until', now() + make_interval(secs => LEAST(GREATEST(p_lease_seconds,60),1800)), 'lease_started_at', now()), updated_at = now()
   WHERE key = 'trendradar_collector_state';
  RETURN QUERY
  WITH v AS (
    SELECT DISTINCT ON (l.youtube_video_id) l.youtube_video_id, l.episode_id, l.podcast_id, l.youtube_published_at
    FROM episode_youtube_links l JOIN podcasts p ON p.id = l.podcast_id
    WHERE l.status = 'confirmed' AND l.youtube_video_id IS NOT NULL AND p.language ILIKE 'hu%'
    ORDER BY l.youtube_video_id, l.created_at
  ), last AS (
    SELECT s.youtube_video_id, max(s.observed_on) last_on FROM trendradar_youtube_view_snapshots s GROUP BY 1
  )
  SELECT v.youtube_video_id, v.episode_id, v.podcast_id FROM v LEFT JOIN last ON last.youtube_video_id = v.youtube_video_id
  WHERE last.last_on IS NULL OR last.last_on < v_today
  ORDER BY (v.youtube_published_at >= now() - make_interval(days => v_recent)) DESC NULLS LAST, last.last_on ASC NULLS FIRST, v.youtube_video_id
  LIMIT LEAST(GREATEST(p_limit, 1), 1500);
END $$;

CREATE OR REPLACE FUNCTION public.trendradar_record_snapshots_v1(p_rows jsonb)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 1500 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  INSERT INTO trendradar_youtube_view_snapshots (youtube_video_id, episode_id, podcast_id, view_count)
  SELECT r->>'v', (r->>'e')::uuid, (r->>'p')::uuid, (r->>'n')::bigint FROM jsonb_array_elements(p_rows) r
  ON CONFLICT (youtube_video_id, observed_on) DO UPDATE SET view_count = EXCLUDED.view_count, observed_at = now();
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.trendradar_finish_run_v1(p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; v_today date := (now() AT TIME ZONE 'UTC')::date; v_quota jsonb; v_pending bigint;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key='trendradar_collector_state' FOR UPDATE;
  v_quota := COALESCE(v->'quota', '{}'::jsonb);
  IF (v_quota->>'day') IS DISTINCT FROM v_today::text THEN v_quota := jsonb_build_object('day', v_today, 'units', 0); END IF;
  v_quota := jsonb_set(v_quota, '{units}', to_jsonb(COALESCE((v_quota->>'units')::int,0) + COALESCE((p_patch->>'api_calls')::int,0)));
  SELECT count(*) INTO v_pending FROM (
    SELECT DISTINCT l.youtube_video_id FROM episode_youtube_links l JOIN podcasts p ON p.id=l.podcast_id
    WHERE l.status='confirmed' AND l.youtube_video_id IS NOT NULL AND p.language ILIKE 'hu%'
    EXCEPT SELECT s.youtube_video_id FROM trendradar_youtube_view_snapshots s WHERE s.observed_on = v_today) x;
  v := (v - 'lease_until' - 'lease_started_at') || (p_patch - 'api_calls') || jsonb_build_object('quota', v_quota, 'last_run_at', now(), 'pending_today', v_pending);
  IF v_pending = 0 AND COALESCE(p_patch->>'last_error','') = '' THEN v := v || jsonb_build_object('last_complete_cycle', v_today); END IF;
  UPDATE app_settings SET value = v, updated_at = now() WHERE key='trendradar_collector_state';
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.trendradar_cleanup_v1()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a jsonb; days int; n int;
BEGIN
  SELECT value INTO a FROM app_settings WHERE key='trendradar_analytics_approval';
  days := CASE WHEN COALESCE((a->>'approved')::boolean,false) THEN LEAST(GREATEST(COALESCE((a->>'retention_days')::int,30),30),1095) ELSE 30 END;
  DELETE FROM trendradar_youtube_view_snapshots WHERE observed_on < (now() AT TIME ZONE 'UTC')::date - days;
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.trendradar_coverage_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH e AS (
    SELECT l.youtube_video_id, l.podcast_id FROM episode_youtube_links l JOIN podcasts p ON p.id=l.podcast_id
    WHERE l.status='confirmed' AND l.youtube_video_id IS NOT NULL AND p.language ILIKE 'hu%'
  ), s AS (SELECT * FROM trendradar_youtube_view_snapshots), st AS (SELECT value FROM app_settings WHERE key='trendradar_collector_state'),
  ap AS (SELECT value FROM app_settings WHERE key='trendradar_analytics_approval')
  SELECT jsonb_build_object(
    'eligible_links', (SELECT count(*) FROM e),
    'eligible_videos', (SELECT count(DISTINCT youtube_video_id) FROM e),
    'eligible_podcasts', (SELECT count(DISTINCT podcast_id) FROM e),
    'hu_podcasts_total', (SELECT count(*) FROM podcasts WHERE language ILIKE 'hu%'),
    'snapshot_rows', (SELECT count(*) FROM s),
    'videos_observed_today', (SELECT count(*) FROM s WHERE observed_on=(now() AT TIME ZONE 'UTC')::date),
    'videos_observed_7d', (SELECT count(DISTINCT youtube_video_id) FROM s WHERE observed_on >= (now() AT TIME ZONE 'UTC')::date - 6),
    'podcasts_with_data', (SELECT count(DISTINCT podcast_id) FROM s),
    'first_observed_on', (SELECT min(observed_on) FROM s),
    'last_observed_at', (SELECT max(observed_at) FROM s),
    'history_days', (SELECT count(DISTINCT observed_on) FROM s),
    'last_run_at', (SELECT value->>'last_run_at' FROM st),
    'last_complete_cycle', (SELECT value->>'last_complete_cycle' FROM st),
    'pending_today', (SELECT value->'pending_today' FROM st),
    'last_run_had_error', (SELECT COALESCE(value->>'last_error','') <> '' FROM st),
    'approved', (SELECT COALESCE((value->>'approved')::boolean,false) FROM ap),
    'retention_days', (SELECT CASE WHEN COALESCE((value->>'approved')::boolean,false) THEN LEAST(GREATEST(COALESCE((value->>'retention_days')::int,30),30),1095) ELSE 30 END FROM ap)
  );
$$;

-- Raw latest public view counts for recently published videos, ordered by publish time (never by views).
CREATE OR REPLACE FUNCTION public.trendradar_raw_recent_v1(p_days int DEFAULT 7, p_search text DEFAULT NULL, p_limit int DEFAULT 50, p_offset int DEFAULT 0)
RETURNS TABLE(youtube_video_id text, youtube_title text, youtube_published_at timestamptz, view_count bigint, observed_at timestamptz,
              podcast_title text, podcast_slug text, episode_title text, episode_slug text, category text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT ON (l.youtube_published_at, l.youtube_video_id) l.youtube_video_id, l.youtube_title, l.youtube_published_at, s.view_count, s.observed_at,
         p.title, p.slug, ep.title, ep.slug, p.category
  FROM episode_youtube_links l
  JOIN podcasts p ON p.id=l.podcast_id AND p.language ILIKE 'hu%'
  JOIN episodes ep ON ep.id=l.episode_id
  JOIN LATERAL (SELECT x.view_count, x.observed_at FROM trendradar_youtube_view_snapshots x WHERE x.youtube_video_id=l.youtube_video_id ORDER BY x.observed_on DESC LIMIT 1) s ON true
  WHERE l.status='confirmed' AND l.youtube_published_at >= now() - make_interval(days => LEAST(GREATEST(p_days,1),30))
    AND (p_search IS NULL OR length(trim(p_search))=0 OR p.title ILIKE '%'||left(trim(p_search),80)||'%' OR ep.title ILIKE '%'||left(trim(p_search),80)||'%')
  ORDER BY l.youtube_published_at DESC, l.youtube_video_id
  LIMIT LEAST(GREATEST(p_limit,1),100) OFFSET LEAST(GREATEST(p_offset,0),2000);
$$;

-- Derived relative-spike ranking. Hard-gated on the Google approval flag.
CREATE OR REPLACE FUNCTION public.trendradar_ranking_v1(p_window int DEFAULT 7, p_period_days int DEFAULT 30, p_min_views int DEFAULT 200,
  p_min_extra int DEFAULT 300, p_max_baseline int DEFAULT NULL, p_category text DEFAULT NULL, p_search text DEFAULT NULL,
  p_one_per_podcast boolean DEFAULT true, p_limit int DEFAULT 50)
RETURNS TABLE(youtube_video_id text, youtube_title text, youtube_published_at timestamptz, podcast_title text, podcast_slug text,
  episode_title text, episode_slug text, category text, views_at_window bigint, baseline_median numeric, comparators int,
  observed_ratio numeric, extra_views bigint, spike_score numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE w int := CASE WHEN p_window = 14 THEN 14 ELSE 7 END; prior constant int := 500;
BEGIN
  IF NOT COALESCE((SELECT (value->>'approved')::boolean FROM app_settings WHERE key='trendradar_analytics_approval'), false) THEN
    RAISE EXCEPTION 'trendradar_not_approved' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH aged AS (
    SELECT DISTINCT ON (l.youtube_video_id) l.youtube_video_id, l.youtube_title, l.youtube_published_at, l.podcast_id, l.episode_id, s.view_count
    FROM episode_youtube_links l JOIN trendradar_youtube_view_snapshots s ON s.youtube_video_id = l.youtube_video_id
    WHERE l.status='confirmed' AND l.youtube_published_at IS NOT NULL AND COALESCE(l.youtube_duration_seconds,0) >= 600
      AND s.observed_on - l.youtube_published_at::date BETWEEN w-1 AND w+1
    ORDER BY l.youtube_video_id, abs(s.observed_on - l.youtube_published_at::date - w), s.observed_on
  ), scored AS (
    SELECT c.*, b.med, b.cnt FROM aged c
    JOIN LATERAL (
      SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY h.view_count)::numeric med, count(*)::int cnt FROM (
        SELECT a2.view_count FROM aged a2 WHERE a2.podcast_id=c.podcast_id AND a2.youtube_published_at < c.youtube_published_at
        ORDER BY a2.youtube_published_at DESC LIMIT 12) h) b ON true
    WHERE c.youtube_published_at >= now() - make_interval(days => CASE WHEN p_period_days=7 THEN 7 ELSE 30 END) - make_interval(days => w+1)
      AND b.cnt >= 8 AND c.view_count >= p_min_views AND c.view_count - b.med >= p_min_extra
      AND (p_max_baseline IS NULL OR b.med <= p_max_baseline)
  ), j AS (
    SELECT sc.*, p.title pt, p.slug ps, p.category pc, ep.title et, ep.slug es,
      round((sc.view_count + prior)::numeric / (sc.med + prior), 3) sp,
      row_number() OVER (PARTITION BY sc.podcast_id ORDER BY (sc.view_count + prior)::numeric / (sc.med + prior) DESC) rn
    FROM scored sc JOIN podcasts p ON p.id=sc.podcast_id AND p.language ILIKE 'hu%' JOIN episodes ep ON ep.id=sc.episode_id
    WHERE (p_category IS NULL OR p.category = p_category)
      AND (p_search IS NULL OR p.title ILIKE '%'||left(p_search,80)||'%' OR ep.title ILIKE '%'||left(p_search,80)||'%')
  )
  SELECT j.youtube_video_id, j.youtube_title, j.youtube_published_at, j.pt, j.ps, j.et, j.es, j.pc, j.view_count, j.med, j.cnt,
    CASE WHEN j.med > 0 THEN round(j.view_count / j.med, 3) END, (j.view_count - j.med)::bigint, j.sp
  FROM j WHERE NOT p_one_per_podcast OR j.rn = 1
  ORDER BY j.sp DESC LIMIT LEAST(GREATEST(p_limit,1),100);
END $$;

REVOKE ALL ON FUNCTION public.trendradar_claim_batch_v1(int,int), public.trendradar_record_snapshots_v1(jsonb), public.trendradar_finish_run_v1(jsonb), public.trendradar_cleanup_v1() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_claim_batch_v1(int,int), public.trendradar_record_snapshots_v1(jsonb), public.trendradar_finish_run_v1(jsonb), public.trendradar_cleanup_v1() TO service_role;
REVOKE ALL ON FUNCTION public.trendradar_coverage_v1(), public.trendradar_raw_recent_v1(int,text,int,int), public.trendradar_ranking_v1(int,int,int,int,int,text,text,boolean,int) FROM public;
GRANT EXECUTE ON FUNCTION public.trendradar_coverage_v1(), public.trendradar_raw_recent_v1(int,text,int,int), public.trendradar_ranking_v1(int,int,int,int,int,text,text,boolean,int) TO anon, authenticated, service_role;