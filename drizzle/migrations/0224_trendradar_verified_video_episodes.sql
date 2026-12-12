-- Private, explicitly reviewed YouTube-native episodes for existing catalogue shows.
-- No fake RSS/audio rows, no automatic approval from a channel/name alone, no new shows.
-- Real observations remain immutable in their original collector ledgers.

CREATE TABLE public.trendradar_series_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id),
  youtube_channel_id text NOT NULL,
  series_title text NOT NULL CHECK (length(btrim(series_title)) BETWEEN 4 AND 160),
  match_kind text NOT NULL CHECK (match_kind IN ('title','playlist')),
  title_marker text,
  playlist_id text,
  source_url text NOT NULL CHECK (length(source_url) BETWEEN 12 AND 2000),
  source_quote text NOT NULL CHECK (length(btrim(source_quote)) BETWEEN 20 AND 4000),
  hungarian_evidence text NOT NULL CHECK (length(btrim(hungarian_evidence)) BETWEEN 20 AND 4000),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((match_kind='title' AND title_marker IS NOT NULL AND length(btrim(title_marker)) BETWEEN 4 AND 120 AND playlist_id IS NULL)
      OR (match_kind='playlist' AND playlist_id IS NOT NULL AND playlist_id ~ '^[A-Za-z0-9_-]{10,100}$' AND title_marker IS NULL))
);
GRANT ALL ON public.trendradar_series_rules TO service_role;
REVOKE ALL ON public.trendradar_series_rules FROM PUBLIC, anon, authenticated;
ALTER TABLE public.trendradar_series_rules ENABLE ROW LEVEL SECURITY;
CREATE INDEX trendradar_series_rules_channel ON public.trendradar_series_rules(youtube_channel_id) WHERE active;

CREATE TABLE public.trendradar_video_reviews (
  youtube_video_id text PRIMARY KEY REFERENCES public.trendradar_video_inventory(youtube_video_id),
  id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','rejected','verified')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  rule_id uuid REFERENCES public.trendradar_series_rules(id),
  rule_revision integer,
  podcast_id uuid REFERENCES public.podcasts(id),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evidence)='object'),
  reason text NOT NULL DEFAULT '',
  metadata_fingerprint text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'verified' OR (rule_id IS NOT NULL AND rule_revision IS NOT NULL AND podcast_id IS NOT NULL AND metadata_fingerprint IS NOT NULL))
);
GRANT ALL ON public.trendradar_video_reviews TO service_role;
REVOKE ALL ON public.trendradar_video_reviews FROM PUBLIC, anon, authenticated;
ALTER TABLE public.trendradar_video_reviews ENABLE ROW LEVEL SECURITY;
CREATE INDEX trendradar_video_reviews_status ON public.trendradar_video_reviews(status,updated_at);

CREATE TABLE public.trendradar_review_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  target_kind text NOT NULL CHECK (target_kind IN ('series','video','language')),
  target_id text NOT NULL,
  action text NOT NULL,
  before_state jsonb,
  after_state jsonb NOT NULL,
  reason text NOT NULL,
  actor_id uuid,
  actor_role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.trendradar_review_audit TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.trendradar_review_audit_id_seq TO service_role;
REVOKE ALL ON public.trendradar_review_audit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.trendradar_review_audit_id_seq FROM PUBLIC, anon, authenticated;
ALTER TABLE public.trendradar_review_audit ENABLE ROW LEVEL SECURITY;
CREATE INDEX trendradar_review_audit_target ON public.trendradar_review_audit(target_kind,target_id,id DESC);

CREATE FUNCTION public.trendradar_review_allowed_v1() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE(auth.role()='service_role',false)
   OR CASE WHEN auth.uid() IS NOT NULL THEN public.has_role(auth.uid(),'admin'::public.app_role) ELSE false END;
$$;

CREATE FUNCTION public.trendradar_series_words_v1(p_text text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT btrim(regexp_replace(lower(COALESCE(p_text,'')),'[^[:alnum:]]+',' ','g'));
$$;
CREATE FUNCTION public.trendradar_series_title_matches_v1(p_title text,p_marker text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT length(public.trendradar_series_words_v1(p_marker))>=4
    AND position(' '||public.trendradar_series_words_v1(p_marker)||' ' IN ' '||public.trendradar_series_words_v1(p_title)||' ')>0;
$$;
CREATE FUNCTION public.trendradar_video_source_matches_v1(p_url text,p_video text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT COALESCE((p_url ~ '^https://(www[.])?youtube[.]com/watch[?][^[:space:]]+$'
    AND substring(split_part(p_url,'#',1) FROM '[?&]v=([^&#]+)')=p_video)
    OR p_url ~ ('^https://youtu[.]be/'||p_video||'([?#][^[:space:]]*)?$'),false);
$$;
CREATE FUNCTION public.trendradar_video_fingerprint_v1(p_video public.trendradar_video_inventory) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT md5(jsonb_build_array(p_video.youtube_channel_id,p_video.title,extract(epoch FROM p_video.published_at),
   p_video.duration_seconds,p_video.video_kind,p_video.clock_revision)::text);
$$;
CREATE FUNCTION public.trendradar_video_block_reason_v1(p_video public.trendradar_video_inventory) RETURNS text
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT CASE
  WHEN p_video.verify_state<>'verified' THEN 'metadata_not_verified'
  WHEN p_video.privacy_status IS DISTINCT FROM 'public' OR p_video.deleted_hint_at IS NOT NULL THEN 'not_public'
  WHEN p_video.published_at IS NULL OR p_video.published_at>now() THEN 'missing_or_future_clock'
  WHEN p_video.video_kind IN ('upcoming','live') OR p_video.live_broadcast_content IN ('upcoming','live') THEN 'live_or_upcoming'
  WHEN p_video.short_hint IS TRUE THEN 'short'
  WHEN p_video.duration_seconds IS NULL OR p_video.duration_seconds<600 THEN 'short_or_unknown_duration'
  WHEN length(btrim(COALESCE(p_video.title,'')))=0 THEN 'missing_title'
  WHEN p_video.title ~* '(^|[^[:alnum:]])(shorts?|teaser|trailer|előzetes|részlet|kivágat|highlights?|clip)($|[^[:alnum:]])' THEN 'excerpt_or_trailer'
  ELSE NULL END;
$$;

CREATE FUNCTION public.trendradar_series_rule_save_v1(p_rule jsonb,p_expected_revision integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.podcasts%ROWTYPE; old_row public.trendradar_series_rules%ROWTYPE; new_row public.trendradar_series_rules%ROWTYPE;
 rid uuid := COALESCE(NULLIF(p_rule->>'id','')::uuid,gen_random_uuid()); kind text := p_rule->>'match_kind';
 marker text := NULLIF(btrim(p_rule->>'title_marker'),''); playlist text := NULLIF(btrim(p_rule->>'playlist_id'),'');
BEGIN
 IF NOT public.trendradar_review_allowed_v1() THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_rule) IS DISTINCT FROM 'object' OR p_expected_revision IS NULL OR p_expected_revision<0 THEN RAISE EXCEPTION 'invalid_rule'; END IF;
 SELECT * INTO p FROM public.podcasts WHERE id=(p_rule->>'podcast_id')::uuid FOR SHARE;
 IF p.id IS NULL OR p.language_decision IS DISTINCT FROM 'accept_hungarian' OR NOT COALESCE(p.language ILIKE 'hu%',false)
    OR p.youtube_pairing_status IS DISTINCT FROM 'paired' OR COALESCE(p.youtube_channel_id,'') !~ '^UC[A-Za-z0-9_-]{22}$' THEN
  RAISE EXCEPTION 'verified_hungarian_show_and_channel_required';
 END IF;
 IF kind NOT IN ('title','playlist') OR kind IS NULL OR length(btrim(COALESCE(p_rule->>'series_title',''))) NOT BETWEEN 4 AND 160
    OR length(btrim(COALESCE(p_rule->>'source_quote',''))) NOT BETWEEN 20 AND 4000
    OR length(btrim(COALESCE(p_rule->>'hungarian_evidence',''))) NOT BETWEEN 20 AND 4000
    OR COALESCE(p_rule->>'source_url','') !~ '^https://[^/@[:space:]]+[.][^/@[:space:]]+[/][^[:space:]]*$'
    OR length(COALESCE(p_rule->>'source_url',''))>2000 THEN RAISE EXCEPTION 'publisher_series_evidence_required'; END IF;
 IF kind='title' AND (length(public.trendradar_series_words_v1(marker)) NOT BETWEEN 4 AND 120
    OR marker IS NULL OR public.trendradar_series_words_v1(marker) IN ('podcast','magyar','beszélgetés','teljes adás')) THEN
  RAISE EXCEPTION 'specific_series_title_required';
 END IF;
 IF kind='playlist' AND (playlist IS NULL OR playlist !~ '^[A-Za-z0-9_-]{10,100}$') THEN RAISE EXCEPTION 'playlist_required'; END IF;
 -- Lock the parent show before the rule; the same order is used by video decisions.
 PERFORM pg_advisory_xact_lock(hashtextextended('trendradar-series:'||rid::text,0));
 SELECT * INTO old_row FROM public.trendradar_series_rules WHERE id=rid FOR UPDATE;
 IF COALESCE(old_row.revision,0)<>p_expected_revision THEN RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001',DETAIL=to_jsonb(old_row)::text; END IF;
 IF old_row.id IS NOT NULL AND (old_row.podcast_id<>p.id OR old_row.youtube_channel_id<>p.youtube_channel_id) THEN RAISE EXCEPTION 'series_identity_immutable'; END IF;
 INSERT INTO public.trendradar_series_rules(id,podcast_id,youtube_channel_id,series_title,match_kind,title_marker,playlist_id,source_url,source_quote,hungarian_evidence,active,revision,created_by,updated_by)
 VALUES(rid,p.id,p.youtube_channel_id,btrim(p_rule->>'series_title'),kind,CASE WHEN kind='title' THEN marker END,
  CASE WHEN kind='playlist' THEN playlist END,p_rule->>'source_url',btrim(p_rule->>'source_quote'),btrim(p_rule->>'hungarian_evidence'),
  COALESCE((p_rule->>'active')::boolean,true),p_expected_revision+1,auth.uid(),auth.uid())
 ON CONFLICT(id) DO UPDATE SET series_title=EXCLUDED.series_title,match_kind=EXCLUDED.match_kind,title_marker=EXCLUDED.title_marker,
  playlist_id=EXCLUDED.playlist_id,source_url=EXCLUDED.source_url,source_quote=EXCLUDED.source_quote,hungarian_evidence=EXCLUDED.hungarian_evidence,
  active=EXCLUDED.active,revision=EXCLUDED.revision,updated_by=auth.uid(),updated_at=now()
 RETURNING * INTO new_row;
 INSERT INTO public.trendradar_review_audit(target_kind,target_id,action,before_state,after_state,reason,actor_id,actor_role)
 VALUES('series',rid::text,CASE WHEN new_row.active THEN 'save' ELSE 'disable' END,
  CASE WHEN old_row.id IS NOT NULL THEN to_jsonb(old_row) END,to_jsonb(new_row),'Explicit publisher-backed series rule',auth.uid(),COALESCE(auth.role(),'unknown'));
 RETURN to_jsonb(new_row);
END $$;

CREATE FUNCTION public.trendradar_video_review_v1(p_video_id text,p_status text,p_expected_revision integer,
 p_rule_id uuid DEFAULT NULL,p_evidence jsonb DEFAULT '{}'::jsonb,p_reason text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i public.trendradar_video_inventory%ROWTYPE; r public.trendradar_series_rules%ROWTYPE;
 p public.podcasts%ROWTYPE; old_row public.trendradar_video_reviews%ROWTYPE; new_row public.trendradar_video_reviews%ROWTYPE;
 blocked text; current_fingerprint text; conflict_state jsonb;
BEGIN
 IF NOT public.trendradar_review_allowed_v1() THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF p_status NOT IN ('pending','rejected','verified') OR p_status IS NULL OR p_expected_revision<0 OR p_expected_revision IS NULL
  OR jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR octet_length(p_evidence::text)>16000
  OR length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 10 AND 2000 THEN RAISE EXCEPTION 'review_reason_required'; END IF;
 IF p_status='verified' THEN
  SELECT * INTO r FROM public.trendradar_series_rules WHERE id=p_rule_id;
  SELECT * INTO p FROM public.podcasts WHERE id=r.podcast_id FOR SHARE;
  SELECT * INTO r FROM public.trendradar_series_rules WHERE id=p_rule_id FOR SHARE;
 END IF;
 SELECT * INTO i FROM public.trendradar_video_inventory WHERE youtube_video_id=p_video_id FOR SHARE;
 IF i.youtube_video_id IS NULL THEN RAISE EXCEPTION 'video_not_found'; END IF;
 -- A first decision also owns a real row lock. Concurrent inserts serialize before the CAS.
 INSERT INTO public.trendradar_video_reviews(youtube_video_id) VALUES(p_video_id) ON CONFLICT DO NOTHING;
 SELECT * INTO old_row FROM public.trendradar_video_reviews WHERE youtube_video_id=p_video_id FOR UPDATE;
 current_fingerprint:=public.trendradar_video_fingerprint_v1(i);
 -- Bind the human's evidence to the exact source and rule they opened, not just the decision row.
 -- Holding the source/rule locks prevents either snapshot changing between this comparison and write.
 IF old_row.revision<>p_expected_revision OR (p_status='verified' AND (
   p_evidence->'expected_rule_revision' IS DISTINCT FROM to_jsonb(r.revision)
   OR p_evidence->'expected_metadata_fingerprint' IS DISTINCT FROM to_jsonb(current_fingerprint))) THEN
  -- Return a fresh form snapshot even when a parallel decision moved the video out of its queue page.
  conflict_state:=jsonb_build_object(
   'youtube_video_id',i.youtube_video_id,'youtube_channel_id',i.youtube_channel_id,'title',i.title,
   'published_at',i.published_at,'duration_seconds',i.duration_seconds,'video_kind',i.video_kind,
   'metadata_fingerprint',current_fingerprint,'review_revision',old_row.revision,
   'review_status',CASE WHEN old_row.status='verified' AND NOT EXISTS(
     SELECT 1 FROM public.trendradar_verified_video_episodes_v1 v WHERE v.youtube_video_id=i.youtube_video_id)
     THEN 'pending' ELSE old_row.status END,
   'rule_id',old_row.rule_id,'podcast_id',old_row.podcast_id,'reason',old_row.reason,'evidence',old_row.evidence,
   'blocked_reason',public.trendradar_video_block_reason_v1(i),'source_url','https://www.youtube.com/watch?v='||i.youtube_video_id,
   'podcast_candidates',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',p2.id,'title',p2.title,'language',p2.language,'updated_at',p2.updated_at,
     'language_conflict',NOT COALESCE(p2.language ILIKE 'hu%',false))),'[]'::jsonb) FROM public.podcasts p2
     WHERE p2.youtube_channel_id=i.youtube_channel_id AND p2.youtube_pairing_status='paired' AND p2.language_decision='accept_hungarian'),
   'series_rules',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',s.id,'revision',s.revision,'podcast_id',s.podcast_id,
     'series_title',s.series_title,'match_kind',s.match_kind,'title_marker',s.title_marker,'playlist_id',s.playlist_id,
     'source_url',s.source_url,'source_quote',s.source_quote)),'[]'::jsonb)
     FROM public.trendradar_series_rules s WHERE s.youtube_channel_id=i.youtube_channel_id AND s.active));
  RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001',DETAIL=conflict_state::text;
 END IF;
 IF p_status='verified' THEN
  IF r.id IS NULL OR NOT r.active OR p.id IS NULL OR p.language_decision IS DISTINCT FROM 'accept_hungarian'
    OR NOT COALESCE(p.language ILIKE 'hu%',false) OR p.youtube_pairing_status IS DISTINCT FROM 'paired'
    OR p.youtube_channel_id IS DISTINCT FROM r.youtube_channel_id THEN RAISE EXCEPTION 'active_verified_series_required'; END IF;
  blocked:=public.trendradar_video_block_reason_v1(i);
  IF blocked IS NOT NULL THEN RAISE EXCEPTION 'video_ineligible: %',blocked; END IF;
  IF i.youtube_channel_id<>r.youtube_channel_id THEN RAISE EXCEPTION 'series_channel_mismatch'; END IF;
  IF r.match_kind='title' AND NOT public.trendradar_series_title_matches_v1(i.title,r.title_marker) THEN RAISE EXCEPTION 'series_title_mismatch'; END IF;
  IF r.match_kind='playlist' AND (p_evidence->>'playlist_id' IS DISTINCT FROM r.playlist_id
    OR p_evidence->'playlist_membership_confirmed' IS DISTINCT FROM 'true'::jsonb) THEN RAISE EXCEPTION 'playlist_membership_unproved'; END IF;
  IF p_evidence->'hungarian_confirmed' IS DISTINCT FROM 'true'::jsonb OR p_evidence->'full_episode_confirmed' IS DISTINCT FROM 'true'::jsonb
   OR length(btrim(COALESCE(p_evidence->>'source_quote',''))) NOT BETWEEN 20 AND 4000
   OR NOT public.trendradar_video_source_matches_v1(p_evidence->>'source_url',p_video_id) THEN RAISE EXCEPTION 'episode_source_evidence_required'; END IF;
 END IF;
 UPDATE public.trendradar_video_reviews SET status=p_status,revision=revision+1,
  rule_id=CASE WHEN p_status='verified' THEN r.id END,rule_revision=CASE WHEN p_status='verified' THEN r.revision END,
  podcast_id=CASE WHEN p_status='verified' THEN r.podcast_id END,evidence=p_evidence,reason=btrim(p_reason),
  metadata_fingerprint=CASE WHEN p_status='verified' THEN current_fingerprint END,
  reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
 WHERE youtube_video_id=p_video_id RETURNING * INTO new_row;
 INSERT INTO public.trendradar_review_audit(target_kind,target_id,action,before_state,after_state,reason,actor_id,actor_role)
 VALUES('video',p_video_id,p_status,to_jsonb(old_row),to_jsonb(new_row),p_reason,auth.uid(),COALESCE(auth.role(),'unknown'));
 RETURN to_jsonb(new_row);
END $$;

-- Read contract for the daily ranking. Only this view may supply native video episodes.
-- A later RSS link wins automatically. Original time/count are read from observations, never copied/recreated here.
CREATE VIEW public.trendradar_verified_video_episodes_v1 WITH (security_barrier=true) AS
SELECT i.youtube_video_id,r.podcast_id,p.title AS podcast_title,p.slug AS podcast_slug,i.youtube_channel_id,
 i.title AS episode_title,i.published_at,i.duration_seconds,'https://www.youtube.com/watch?v='||i.youtube_video_id AS source_url,
 r.id AS verification_id,r.rule_id,r.revision AS review_revision,r.reviewed_at
FROM public.trendradar_video_reviews r
JOIN public.trendradar_video_inventory i ON i.youtube_video_id=r.youtube_video_id
JOIN public.trendradar_series_rules s ON s.id=r.rule_id AND s.revision=r.rule_revision AND s.active
JOIN public.podcasts p ON p.id=r.podcast_id AND p.id=s.podcast_id
WHERE r.status='verified' AND r.metadata_fingerprint=public.trendradar_video_fingerprint_v1(i)
 AND p.language_decision='accept_hungarian' AND p.language ILIKE 'hu%' AND p.youtube_pairing_status='paired'
 AND p.youtube_channel_id=i.youtube_channel_id AND s.youtube_channel_id=i.youtube_channel_id
 AND public.trendradar_video_block_reason_v1(i) IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.trendradar_milestone_eligible_v1 e WHERE e.youtube_video_id=i.youtube_video_id);
REVOKE ALL ON public.trendradar_verified_video_episodes_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.trendradar_verified_video_episodes_v1 TO service_role;

CREATE FUNCTION public.trendradar_video_review_queue_v1(p_status text DEFAULT 'pending',p_limit integer DEFAULT 50,p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.trendradar_review_allowed_v1() THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF p_status NOT IN ('pending','rejected','verified','all') OR p_status IS NULL THEN RAISE EXCEPTION 'invalid_review_status'; END IF;
 WITH candidates AS MATERIALIZED (
  SELECT i.*,r.id AS review_id,r.revision AS review_revision,r.rule_id,r.podcast_id,r.reason,r.evidence,
   CASE WHEN r.status='verified' AND NOT EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 v WHERE v.youtube_video_id=i.youtube_video_id)
       THEN 'pending' ELSE COALESCE(r.status,'pending') END AS review_status,
   o.view_count AS d1_views,public.trendradar_video_block_reason_v1(i) AS blocked_reason,
   public.trendradar_video_fingerprint_v1(i) AS current_metadata_fingerprint
  FROM public.trendradar_video_inventory i LEFT JOIN public.trendradar_video_reviews r USING(youtube_video_id)
  LEFT JOIN public.trendradar_video_observations o ON o.youtube_video_id=i.youtube_video_id AND o.milestone_hours=24 AND o.status='valid' AND o.published_at=i.published_at
  WHERE i.published_at>=now()-interval '30 days'
    AND NOT EXISTS(SELECT 1 FROM public.trendradar_milestone_eligible_v1 e WHERE e.youtube_video_id=i.youtube_video_id)
    AND EXISTS(SELECT 1 FROM public.podcasts p WHERE p.youtube_channel_id=i.youtube_channel_id
       AND p.youtube_pairing_status='paired' AND p.language_decision='accept_hungarian')
 ), picked AS (
  SELECT * FROM candidates WHERE p_status='all' OR review_status=p_status
  ORDER BY (blocked_reason IS NULL) DESC,d1_views DESC NULLS LAST,published_at DESC,youtube_video_id
  LIMIT LEAST(GREATEST(COALESCE(p_limit,50),1),100) OFFSET LEAST(GREATEST(COALESCE(p_offset,0),0),10000)
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM candidates WHERE p_status='all' OR review_status=p_status),
   'rows',COALESCE(jsonb_agg(jsonb_build_object(
    'youtube_video_id',x.youtube_video_id,'youtube_channel_id',x.youtube_channel_id,'title',x.title,'published_at',x.published_at,
    'duration_seconds',x.duration_seconds,'video_kind',x.video_kind,'review_status',x.review_status,'review_revision',COALESCE(x.review_revision,0),
    'rule_id',x.rule_id,'podcast_id',x.podcast_id,'reason',x.reason,'evidence',x.evidence,'blocked_reason',x.blocked_reason,'d1_views',x.d1_views,
    'source_url','https://www.youtube.com/watch?v='||x.youtube_video_id,'metadata_fingerprint',x.current_metadata_fingerprint,
    'podcast_candidates',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'language',p.language,'updated_at',p.updated_at,
      'language_conflict',NOT COALESCE(p.language ILIKE 'hu%',false))),'[]'::jsonb) FROM public.podcasts p
       WHERE p.youtube_channel_id=x.youtube_channel_id AND p.youtube_pairing_status='paired' AND p.language_decision='accept_hungarian'),
    'series_rules',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',s.id,'revision',s.revision,'podcast_id',s.podcast_id,
      'series_title',s.series_title,'match_kind',s.match_kind,'title_marker',s.title_marker,'playlist_id',s.playlist_id,
      'source_url',s.source_url,'source_quote',s.source_quote)),'[]'::jsonb)
      FROM public.trendradar_series_rules s WHERE s.youtube_channel_id=x.youtube_channel_id AND s.active)
   ) ORDER BY (x.blocked_reason IS NULL) DESC,x.d1_views DESC NULLS LAST,x.published_at DESC,x.youtube_video_id),'[]'::jsonb))
 INTO result FROM picked x;
 RETURN result;
END $$;

-- Explicit, one-show resolution of accepted-Hungarian/foreign-locale contradictions.
-- No data is seeded. The caller must supply publisher evidence and exact expected state.
CREATE FUNCTION public.trendradar_resolve_language_conflict_v1(p_podcast_id uuid,p_expected_language text,
 p_expected_updated_at timestamptz,p_evidence jsonb,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.podcasts%ROWTYPE; old_state jsonb; new_state jsonb; quote text:=p_evidence->>'source_quote'; audit_id bigint;
BEGIN
 IF NOT public.trendradar_review_allowed_v1() THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR octet_length(p_evidence::text)>16000
  OR length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 10 AND 2000
  OR p_evidence->'hungarian_confirmed' IS DISTINCT FROM 'true'::jsonb
  OR length(btrim(COALESCE(quote,''))) NOT BETWEEN 40 AND 4000
  OR COALESCE(p_evidence->>'source_url','') !~ '^https://[^/@[:space:]]+[.][^/@[:space:]]+[/][^[:space:]]*$'
  OR quote !~* '[őű]' THEN RAISE EXCEPTION 'publisher_hungarian_evidence_required'; END IF;
 SELECT * INTO p FROM public.podcasts WHERE id=p_podcast_id FOR UPDATE;
 IF p.id IS NULL OR p.language_decision IS DISTINCT FROM 'accept_hungarian' OR p.language ILIKE 'hu%'
   OR (p.language_evidence#>>'{manual_correction,preserve_manual_decision}')='true' THEN RAISE EXCEPTION 'not_an_unprotected_language_conflict'; END IF;
 IF p.language IS DISTINCT FROM p_expected_language OR p.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001'; END IF;
 old_state:=jsonb_build_object('language',p.language,'language_evidence',p.language_evidence);
 UPDATE public.podcasts SET language='hu',language_evidence=COALESCE(language_evidence,'{}'::jsonb)||jsonb_build_object('manual_correction',
  jsonb_build_object('preserve_manual_decision',true,'source','trendradar_explicit_admin_review','source_url',p_evidence->>'source_url',
  'source_quote',quote,'reason',p_reason,'at',now(),'actor_id',auth.uid())),updated_at=now()
 WHERE id=p_podcast_id RETURNING jsonb_build_object('language',language,'language_evidence',language_evidence) INTO new_state;
 INSERT INTO public.trendradar_review_audit(target_kind,target_id,action,before_state,after_state,reason,actor_id,actor_role)
 VALUES('language',p_podcast_id::text,'resolve',old_state,new_state,p_reason,auth.uid(),COALESCE(auth.role(),'unknown')) RETURNING id INTO audit_id;
 RETURN jsonb_build_object('audit_id',audit_id,'podcast_id',p_podcast_id,'language','hu');
END $$;

CREATE FUNCTION public.trendradar_undo_language_conflict_v1(p_audit_id bigint,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.trendradar_review_audit%ROWTYPE; p public.podcasts%ROWTYPE; current_state jsonb;
BEGIN
 IF NOT public.trendradar_review_allowed_v1() THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 10 AND 2000 THEN RAISE EXCEPTION 'review_reason_required'; END IF;
 SELECT * INTO a FROM public.trendradar_review_audit WHERE id=p_audit_id AND target_kind='language' AND action='resolve';
 IF a.id IS NULL THEN RAISE EXCEPTION 'review_audit_not_found'; END IF;
 SELECT * INTO p FROM public.podcasts WHERE id=a.target_id::uuid FOR UPDATE;
 current_state:=jsonb_build_object('language',p.language,'language_evidence',p.language_evidence);
 IF p.id IS NULL OR current_state IS DISTINCT FROM a.after_state THEN RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001'; END IF;
 UPDATE public.podcasts SET language=a.before_state->>'language',language_evidence=NULLIF(a.before_state->'language_evidence','null'::jsonb),updated_at=now() WHERE id=p.id;
 INSERT INTO public.trendradar_review_audit(target_kind,target_id,action,before_state,after_state,reason,actor_id,actor_role)
 VALUES('language',p.id::text,'undo',current_state,a.before_state,p_reason,auth.uid(),COALESCE(auth.role(),'unknown'));
 RETURN jsonb_build_object('podcast_id',p.id,'restored',true);
END $$;

-- No base-table policy for visitors or ordinary signed-in users. Guarded admin RPCs alone expose review actions.
DO $permissions$
DECLARE f record; t text;
BEGIN
 FOR f IN SELECT oid::regprocedure AS signature FROM pg_proc WHERE pronamespace='public'::regnamespace
   AND proname IN ('trendradar_review_allowed_v1','trendradar_series_words_v1','trendradar_series_title_matches_v1',
    'trendradar_video_source_matches_v1','trendradar_video_fingerprint_v1','trendradar_video_block_reason_v1',
    'trendradar_series_rule_save_v1','trendradar_video_review_v1','trendradar_video_review_queue_v1',
    'trendradar_resolve_language_conflict_v1','trendradar_undo_language_conflict_v1') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',f.signature);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='readonly_codex') THEN
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM readonly_codex',f.signature);
  END IF;
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.signature);
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='readonly_codex') THEN
  FOREACH t IN ARRAY ARRAY['trendradar_series_rules','trendradar_video_reviews','trendradar_review_audit','trendradar_verified_video_episodes_v1'] LOOP
   EXECUTE format('REVOKE ALL ON public.%I FROM readonly_codex',t);
  END LOOP;
 END IF;
END $permissions$;
GRANT EXECUTE ON FUNCTION public.trendradar_series_rule_save_v1(jsonb,integer),
 public.trendradar_video_review_v1(text,text,integer,uuid,jsonb,text),public.trendradar_video_review_queue_v1(text,integer,integer),
 public.trendradar_resolve_language_conflict_v1(uuid,text,timestamptz,jsonb,text),public.trendradar_undo_language_conflict_v1(bigint,text),
 public.trendradar_review_allowed_v1()
 TO authenticated;
COMMENT ON VIEW public.trendradar_verified_video_episodes_v1 IS 'Private explicitly reviewed native YouTube episodes; no RSS/audio fabrication, real inventory metadata, current source/rule snapshot, RSS-eligible identity wins.';
