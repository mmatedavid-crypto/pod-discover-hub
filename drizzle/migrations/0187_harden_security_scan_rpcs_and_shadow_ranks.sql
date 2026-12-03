-- 1. Isolate internal HU_v1/HU_v2 shadow ranking reports into an admin-only table
CREATE TABLE IF NOT EXISTS public.podcast_shadow_ranks (
  podcast_id uuid PRIMARY KEY REFERENCES public.podcasts(id) ON DELETE CASCADE,
  hu_v1 jsonb,
  hu_v2 jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.podcast_shadow_ranks TO authenticated;
GRANT ALL ON public.podcast_shadow_ranks TO service_role;

ALTER TABLE public.podcast_shadow_ranks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can select podcast shadow ranks" ON public.podcast_shadow_ranks;
CREATE POLICY "Admins can select podcast shadow ranks"
  ON public.podcast_shadow_ranks
  FOR SELECT
  TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

DROP POLICY IF EXISTS "Admins can insert podcast shadow ranks" ON public.podcast_shadow_ranks;
CREATE POLICY "Admins can insert podcast shadow ranks"
  ON public.podcast_shadow_ranks
  FOR INSERT
  TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

DROP POLICY IF EXISTS "Admins can update podcast shadow ranks" ON public.podcast_shadow_ranks;
CREATE POLICY "Admins can update podcast shadow ranks"
  ON public.podcast_shadow_ranks
  FOR UPDATE
  TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

DROP POLICY IF EXISTS "Admins can delete podcast shadow ranks" ON public.podcast_shadow_ranks;
CREATE POLICY "Admins can delete podcast shadow ranks"
  ON public.podcast_shadow_ranks
  FOR DELETE
  TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

-- Backfill internal shadow rank components from public.podcasts
INSERT INTO public.podcast_shadow_ranks (podcast_id, hu_v1, hu_v2, updated_at)
SELECT
  id,
  shadow_rank_components -> 'hu_v1',
  shadow_rank_components -> 'hu_v2',
  now()
FROM public.podcasts
WHERE shadow_rank_components ? 'hu_v1'
   OR shadow_rank_components ? 'hu_v2'
ON CONFLICT (podcast_id) DO UPDATE
SET
  hu_v1 = COALESCE(EXCLUDED.hu_v1, public.podcast_shadow_ranks.hu_v1),
  hu_v2 = COALESCE(EXCLUDED.hu_v2, public.podcast_shadow_ranks.hu_v2),
  updated_at = now();

-- Remove internal hu_v1/hu_v2 reports from the publicly readable podcasts table
-- while preserving public health_state and rss_rediscovery keys.
UPDATE public.podcasts
SET shadow_rank_components = shadow_rank_components - 'hu_v1' - 'hu_v2'
WHERE shadow_rank_components ? 'hu_v1'
   OR shadow_rank_components ? 'hu_v2';

-- 2. Harden enqueue_email and delete_email with queue allowlist + service_role only
CREATE OR REPLACE FUNCTION public.enqueue_email(queue_name text, payload jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF queue_name IS NULL OR queue_name NOT IN ('auth_emails', 'transactional_emails') THEN
    RAISE EXCEPTION 'invalid email queue_name' USING ERRCODE = '22023';
  END IF;
  RETURN pgmq.send(queue_name, payload);
EXCEPTION WHEN undefined_table THEN
  PERFORM pgmq.create(queue_name);
  RETURN pgmq.send(queue_name, payload);
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_email(queue_name text, message_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF queue_name IS NULL OR queue_name NOT IN ('auth_emails', 'transactional_emails') THEN
    RAISE EXCEPTION 'invalid email queue_name' USING ERRCODE = '22023';
  END IF;
  RETURN pgmq.delete(queue_name, message_id);
EXCEPTION WHEN undefined_table THEN
  RETURN FALSE;
END;
$function$;

-- 3. Harden merge_ai_spend to reject negative deltas + service_role only
CREATE OR REPLACE FUNCTION public.merge_ai_spend(
  p_day date,
  p_delta jsonb,
  p_total_amount numeric DEFAULT 0,
  p_calls integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  k text;
  v numeric;
  merged jsonb := '{}'::jsonb;
BEGIN
  IF COALESCE(p_total_amount, 0) < 0 OR COALESCE(p_calls, 0) < 0 THEN
    RAISE EXCEPTION 'spend deltas must be non-negative' USING ERRCODE = '22023';
  END IF;

  IF p_delta IS NOT NULL THEN
    FOR k, v IN
      SELECT key, NULLIF(value::text, 'null')::numeric FROM jsonb_each_text(p_delta)
    LOOP
      IF COALESCE(v, 0) < 0 THEN
        RAISE EXCEPTION 'spend delta for % must be non-negative', k USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.ai_spend_daily (day, spend_usd, calls, by_kind, updated_at)
  VALUES (p_day, COALESCE(p_total_amount, 0), COALESCE(p_calls, 0), '{}'::jsonb, now())
  ON CONFLICT (day) DO NOTHING;

  PERFORM 1 FROM public.ai_spend_daily WHERE day = p_day FOR UPDATE;

  SELECT by_kind INTO merged FROM public.ai_spend_daily WHERE day = p_day;
  IF merged IS NULL THEN merged := '{}'::jsonb; END IF;

  IF p_delta IS NOT NULL THEN
    FOR k, v IN
      SELECT key, NULLIF(value::text, 'null')::numeric FROM jsonb_each_text(p_delta)
    LOOP
      merged := merged || jsonb_build_object(k, COALESCE((merged ->> k)::numeric, 0) + COALESCE(v, 0));
    END LOOP;
  END IF;

  UPDATE public.ai_spend_daily
  SET by_kind = merged,
      spend_usd = spend_usd + COALESCE(p_total_amount, 0),
      calls = calls + COALESCE(p_calls, 0),
      updated_at = now()
  WHERE day = p_day;
END;
$function$;

-- 4. Harden refresh_user_taste_vec with caller/ownership check + service_role only
CREATE OR REPLACE FUNCTION public.refresh_user_taste_vec(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_pos vector(768);
  v_neg vector(768);
  v_has_pos boolean := false;
  v_has_neg boolean := false;
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND (auth.uid() IS NULL OR auth.uid() <> p_user) THEN
    RAISE EXCEPTION 'forbidden: cannot refresh another user taste profile' USING ERRCODE = '42501';
  END IF;

  WITH pos AS (
    SELECT ee.embedding, GREATEST(uei.weight, 0)::real AS w
    FROM public.user_episode_interactions uei
    JOIN public.episode_embeddings ee ON ee.episode_id = uei.episode_id
    WHERE uei.user_id = p_user
      AND uei.kind IN ('like','play_complete','play_30s','play_start')
      AND uei.weight > 0
      AND uei.created_at > now() - interval '90 days'
    ORDER BY uei.created_at DESC
    LIMIT 80
  ),
  agg AS (
    SELECT AVG(embedding)::vector(768) AS v, COUNT(*) AS n FROM pos
  )
  SELECT v, n > 0 INTO v_pos, v_has_pos FROM agg;

  WITH neg AS (
    SELECT ee.embedding
    FROM public.user_episode_interactions uei
    JOIN public.episode_embeddings ee ON ee.episode_id = uei.episode_id
    WHERE uei.user_id = p_user
      AND uei.kind IN ('dislike','skip','dismiss')
      AND uei.created_at > now() - interval '90 days'
    ORDER BY uei.created_at DESC
    LIMIT 40
  ),
  agg2 AS (
    SELECT AVG(embedding)::vector(768) AS v, COUNT(*) AS n FROM neg
  )
  SELECT v, n > 0 INTO v_neg, v_has_neg FROM agg2;

  IF NOT v_has_pos THEN
    UPDATE public.profiles
       SET taste_vec = NULL,
           taste_vec_updated_at = now()
     WHERE user_id = p_user;
    RETURN;
  END IF;

  UPDATE public.profiles
     SET taste_vec = CASE
           WHEN v_has_neg THEN (v_pos - (v_neg * 0.3))
           ELSE v_pos
         END,
         taste_vec_updated_at = now()
   WHERE user_id = p_user;
END;
$function$;

-- 5. Enforce admin role inside refresh_person_activation_status, get_data_quality_snapshot_v1, get_data_repair_plan_v1
CREATE OR REPLACE FUNCTION public.refresh_person_activation_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_total int := 0;
  v_inactive int := 0;
  v_noindex int := 0;
  v_indexable int := 0;
  v_browsable int := 0;
  v_one_pod_hidden int := 0;
  v_prev_public int;
  v_prev_index int;
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) FILTER (WHERE is_public), count(*) FILTER (WHERE is_indexable)
    INTO v_prev_public, v_prev_index
  FROM public.people;

  WITH agg AS (
    SELECT
      pem.person_id,
      count(*)::int                                                                     AS episode_count,
      count(*) FILTER (WHERE pem.mention_type IN ('host','guest','subject'))::int       AS strong_mention_count,
      count(*) FILTER (WHERE pem.mention_type = 'host')::int                            AS host_count,
      count(*) FILTER (WHERE pem.mention_type = 'guest')::int                           AS guest_count,
      count(*) FILTER (WHERE pem.mention_type = 'subject')::int                         AS subject_count,
      count(*) FILTER (WHERE pem.mention_type = 'mentioned')::int                       AS mentioned_count,
      count(DISTINCT pem.podcast_id)::int                                               AS distinct_podcast_count,
      max(e.published_at)                                                               AS latest_episode_at,
      avg(pem.confidence)::numeric                                                      AS avg_conf
    FROM public.person_episode_mentions pem
    JOIN public.episodes e ON e.id = pem.episode_id
    JOIN public.podcasts p ON p.id = pem.podcast_id
    WHERE p.is_hungarian = true
      AND p.language_decision = 'accept_hungarian'
    GROUP BY pem.person_id
  )
  UPDATE public.people pe
  SET
    episode_count          = COALESCE(a.episode_count, 0),
    strong_mention_count   = COALESCE(a.strong_mention_count, 0),
    host_count             = COALESCE(a.host_count, 0),
    guest_count            = COALESCE(a.guest_count, 0),
    subject_count          = COALESCE(a.subject_count, 0),
    mentioned_count        = COALESCE(a.mentioned_count, 0),
    distinct_podcast_count = COALESCE(a.distinct_podcast_count, 0),
    podcast_count          = COALESCE(a.distinct_podcast_count, 0),
    latest_episode_at      = a.latest_episode_at,
    confidence             = COALESCE(a.avg_conf, 0)
  FROM agg a
  WHERE pe.id = a.person_id;

  UPDATE public.people
  SET episode_count=0, strong_mention_count=0, host_count=0, guest_count=0,
      subject_count=0, mentioned_count=0, distinct_podcast_count=0, podcast_count=0,
      latest_episode_at=NULL, confidence=0
  WHERE id NOT IN (SELECT person_id FROM public.person_episode_mentions);

  WITH calc AS (
    SELECT
      id, manual_approved, wikipedia_match_status,
      episode_count, strong_mention_count, host_count, guest_count, subject_count,
      mentioned_count, distinct_podcast_count, confidence,
      ai_review_status, ai_recommended_action,
      editorial_priority, manual_approval_status,
      (ai_review_status IN ('needs_human_review','duplicate_candidate')
        OR ai_recommended_action IN ('hide','reject','merge')) AS blocked
    FROM public.people
  ),
  decided AS (
    SELECT
      id, manual_approved, blocked, editorial_priority, manual_approval_status,
      strong_mention_count, host_count, episode_count, distinct_podcast_count, wikipedia_match_status,
      CASE
        WHEN manual_approved THEN true
        WHEN (host_count>=1 AND episode_count>=3) THEN true
        WHEN (strong_mention_count>=2 AND (guest_count+subject_count)>=2) THEN true
        WHEN (wikipedia_match_status='verified' AND strong_mention_count>=1) THEN true
        WHEN (strong_mention_count=0 AND mentioned_count>=5 AND distinct_podcast_count>=2 AND confidence>=0.75) THEN true
        ELSE false
      END AS eligible_public,
      CASE
        WHEN manual_approved THEN true
        WHEN (strong_mention_count>=3 AND distinct_podcast_count>=2) THEN true
        WHEN (host_count>=1 AND episode_count>=3 AND distinct_podcast_count>=1) THEN true
        WHEN (wikipedia_match_status='verified' AND strong_mention_count>=2) THEN true
        WHEN (strong_mention_count=0 AND mentioned_count>=8 AND distinct_podcast_count>=3 AND confidence>=0.80) THEN true
        ELSE false
      END AS eligible_indexable
    FROM calc
  ),
  browsable AS (
    SELECT
      id,
      manual_approved, blocked, eligible_public, eligible_indexable,
      CASE
        WHEN blocked THEN false
        WHEN manual_approval_status = 'approved_browsable' THEN true
        WHEN manual_approval_status = 'rejected' THEN false
        WHEN editorial_priority AND eligible_public THEN true
        WHEN distinct_podcast_count >= 2 AND strong_mention_count >= 2 THEN true
        WHEN wikipedia_match_status = 'verified' AND strong_mention_count >= 1 THEN true
        WHEN host_count >= 1 AND episode_count >= 5 AND (manual_approved OR editorial_priority) THEN true
        ELSE false
      END AS browsable_flag,
      CASE
        WHEN blocked THEN 'blocked'
        WHEN manual_approval_status = 'approved_browsable' THEN 'manual_approved_browsable'
        WHEN editorial_priority AND eligible_public THEN 'editorial_priority'
        WHEN distinct_podcast_count >= 2 AND strong_mention_count >= 2 THEN 'multi_podcast_relevance'
        WHEN wikipedia_match_status = 'verified' AND strong_mention_count >= 1 THEN 'verified_wikipedia'
        WHEN host_count >= 1 AND episode_count >= 5 AND (manual_approved OR editorial_priority) THEN 'important_host'
        WHEN distinct_podcast_count <= 1 THEN 'single_podcast_only'
        ELSE 'below_browsable_thresholds'
      END AS browsable_reason
    FROM decided
  )
  UPDATE public.people pe
  SET
    is_public = CASE WHEN d.blocked THEN false ELSE d.eligible_public END,
    is_indexable = CASE WHEN d.blocked THEN false WHEN d.eligible_indexable AND d.eligible_public THEN true ELSE false END,
    activation_status = CASE
      WHEN d.manual_approved THEN 'manual_approved'
      WHEN d.blocked THEN 'inactive'
      WHEN d.eligible_indexable AND d.eligible_public THEN 'indexable'
      WHEN d.eligible_public THEN 'public_noindex'
      ELSE 'inactive'
    END,
    activation_reason = CASE
      WHEN d.manual_approved THEN 'manual_approved'
      WHEN d.blocked THEN 'blocked_by_ai_review_or_recommendation'
      WHEN d.eligible_indexable THEN 'meets_indexable_threshold'
      WHEN d.eligible_public THEN 'meets_public_threshold_only'
      ELSE 'below_activation_thresholds'
    END,
    is_browsable_in_people_hub = b.browsable_flag,
    browsable_reason = b.browsable_reason,
    activated_at = CASE
      WHEN (d.eligible_public OR d.manual_approved) AND pe.activated_at IS NULL THEN now()
      WHEN NOT (d.eligible_public OR d.manual_approved) THEN NULL
      ELSE pe.activated_at
    END
  FROM decided d
  JOIN browsable b ON b.id = d.id
  WHERE pe.id = d.id;

  SELECT count(*), count(*) FILTER (WHERE activation_status='inactive'),
         count(*) FILTER (WHERE activation_status='public_noindex'),
         count(*) FILTER (WHERE activation_status IN ('indexable','manual_approved')),
         count(*) FILTER (WHERE is_browsable_in_people_hub),
         count(*) FILTER (WHERE is_indexable AND NOT is_browsable_in_people_hub AND distinct_podcast_count<=1)
    INTO v_total, v_inactive, v_noindex, v_indexable, v_browsable, v_one_pod_hidden
  FROM public.people;

  RETURN jsonb_build_object(
    'total', v_total,
    'inactive', v_inactive,
    'public_noindex', v_noindex,
    'indexable', v_indexable,
    'browsable_in_hub', v_browsable,
    'one_pod_only_hidden_from_hub', v_one_pod_hidden,
    'prev_public', v_prev_public,
    'prev_indexable', v_prev_index,
    'now_public', (SELECT count(*) FROM public.people WHERE is_public),
    'now_indexable', (SELECT count(*) FROM public.people WHERE is_indexable)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_data_quality_snapshot_v1(_recent_days integer DEFAULT 30, _sample_limit integer DEFAULT 25)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  WITH eligible AS (
    SELECT
      e.id,
      e.podcast_id,
      e.title,
      e.display_title,
      e.published_at,
      e.audio_url,
      e.clean_text_status,
      e.ai_summary,
      e.ai_entities_version,
      e.people,
      e.mentioned,
      e.companies,
      e.organizations,
      e.topics,
      e.tickers,
      e.episode_rank,
      e.episode_rank_label,
      p.title AS podcast_title,
      p.display_title AS podcast_display_title,
      p.rank_label,
      p.podiverzum_rank
    FROM public.episodes e
    JOIN public.podcasts p ON p.id = e.podcast_id
    WHERE p.is_hungarian = true
      AND p.language_decision = 'accept_hungarian'
      AND p.rss_status <> ALL (ARRAY['failed', 'inactive'])
  ),
  counts AS (
    SELECT
      count(*) AS eligible_hu_episodes,
      count(*) FILTER (WHERE published_at >= now() - make_interval(days => greatest(_recent_days, 1))) AS recent_eligible_hu_episodes,
      count(*) FILTER (WHERE audio_url IS NULL OR length(trim(audio_url)) = 0) AS missing_audio,
      count(*) FILTER (WHERE published_at IS NULL) AS missing_published_at,
      count(*) FILTER (WHERE clean_text_status IS DISTINCT FROM 'done') AS missing_clean_text,
      count(*) FILTER (WHERE ai_summary IS NULL OR length(trim(ai_summary)) < 80) AS missing_summary,
      count(*) FILTER (WHERE coalesce(ai_entities_version, 0) < 4) AS old_entity_version,
      count(*) FILTER (
        WHERE (
          coalesce(cardinality(people), 0)
          + coalesce(cardinality(mentioned), 0)
          + coalesce(cardinality(companies), 0)
          + coalesce(cardinality(topics), 0)
          + coalesce(cardinality(tickers), 0)
          + CASE WHEN organizations IS NULL OR organizations::text IN ('null', '{}', '[]') THEN 0 ELSE 1 END
        ) = 0
      ) AS missing_entities,
      count(*) FILTER (
        WHERE episode_rank IS DISTINCT FROM 1 OR episode_rank_label IS NOT NULL
      ) AS legacy_episode_rank_active
    FROM eligible
  ),
  recent_counts AS (
    SELECT
      count(*) FILTER (WHERE audio_url IS NULL OR length(trim(audio_url)) = 0) AS missing_audio,
      count(*) FILTER (WHERE published_at IS NULL) AS missing_published_at,
      count(*) FILTER (WHERE clean_text_status IS DISTINCT FROM 'done') AS missing_clean_text,
      count(*) FILTER (WHERE ai_summary IS NULL OR length(trim(ai_summary)) < 80) AS missing_summary,
      count(*) FILTER (WHERE coalesce(ai_entities_version, 0) < 4) AS old_entity_version,
      count(*) FILTER (
        WHERE (
          coalesce(cardinality(people), 0)
          + coalesce(cardinality(mentioned), 0)
          + coalesce(cardinality(companies), 0)
          + coalesce(cardinality(topics), 0)
          + coalesce(cardinality(tickers), 0)
          + CASE WHEN organizations IS NULL OR organizations::text IN ('null', '{}', '[]') THEN 0 ELSE 1 END
        ) = 0
      ) AS missing_entities,
      count(*) FILTER (
        WHERE episode_rank IS DISTINCT FROM 1 OR episode_rank_label IS NOT NULL
      ) AS legacy_episode_rank_active
    FROM eligible
    WHERE published_at >= now() - make_interval(days => greatest(_recent_days, 1))
  ),
  top_episodes AS (
    SELECT coalesce(jsonb_agg(item ORDER BY priority_score DESC), '[]'::jsonb) AS items
    FROM (
      SELECT
        jsonb_build_object(
          'episode_id', id,
          'podcast_id', podcast_id,
          'podcast', coalesce(podcast_display_title, podcast_title),
          'title', coalesce(display_title, title),
          'rank_label', rank_label,
          'published_at', published_at,
          'priority_score', priority_score,
          'issue_codes', issue_codes
        ) AS item,
        priority_score
      FROM (
        SELECT
          *,
          array_remove(ARRAY[
            CASE WHEN audio_url IS NULL OR length(trim(audio_url)) = 0 THEN 'missing_audio' END,
            CASE WHEN clean_text_status IS DISTINCT FROM 'done' THEN 'missing_clean_text' END,
            CASE WHEN ai_summary IS NULL OR length(trim(ai_summary)) < 80 THEN 'missing_summary' END,
            CASE WHEN coalesce(ai_entities_version, 0) < 4 THEN 'old_entity_version' END,
            CASE WHEN episode_rank IS DISTINCT FROM 1 OR episode_rank_label IS NOT NULL THEN 'legacy_episode_rank_active' END
          ], NULL) AS issue_codes,
          (
            CASE rank_label WHEN 'S' THEN 50 WHEN 'A' THEN 35 WHEN 'B' THEN 20 WHEN 'C' THEN 10 ELSE 3 END
            + CASE WHEN published_at >= now() - interval '30 days' THEN 20 ELSE 0 END
            + CASE WHEN published_at >= now() - interval '7 days' THEN 15 ELSE 0 END
          ) AS priority_score
        FROM eligible
        WHERE clean_text_status IS DISTINCT FROM 'done'
          OR ai_summary IS NULL OR length(trim(ai_summary)) < 80
          OR coalesce(ai_entities_version, 0) < 4
          OR audio_url IS NULL OR length(trim(audio_url)) = 0
          OR episode_rank IS DISTINCT FROM 1
          OR episode_rank_label IS NOT NULL
        ORDER BY published_at DESC NULLS LAST
        LIMIT 2000
      ) candidates
      ORDER BY priority_score DESC, published_at DESC NULLS LAST
      LIMIT greatest(_sample_limit, 1)
    ) ranked
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'mode', 'ultrafast_snapshot',
    'recent_days', greatest(_recent_days, 1),
    'eligible_hu_episodes', (SELECT eligible_hu_episodes FROM counts),
    'recent_eligible_hu_episodes', (SELECT recent_eligible_hu_episodes FROM counts),
    'issue_counts', jsonb_build_object(
      'missing_audio', (SELECT missing_audio FROM counts),
      'missing_published_at', (SELECT missing_published_at FROM counts),
      'missing_clean_text', (SELECT missing_clean_text FROM counts),
      'missing_summary', (SELECT missing_summary FROM counts),
      'old_entity_version', (SELECT old_entity_version FROM counts),
      'missing_entities', (SELECT missing_entities FROM counts),
      'legacy_episode_rank_active', (SELECT legacy_episode_rank_active FROM counts)
    ),
    'recent_issue_counts', jsonb_build_object(
      'missing_audio', (SELECT missing_audio FROM recent_counts),
      'missing_published_at', (SELECT missing_published_at FROM recent_counts),
      'missing_clean_text', (SELECT missing_clean_text FROM recent_counts),
      'missing_summary', (SELECT missing_summary FROM recent_counts),
      'old_entity_version', (SELECT old_entity_version FROM recent_counts),
      'missing_entities', (SELECT missing_entities FROM recent_counts),
      'legacy_episode_rank_active', (SELECT legacy_episode_rank_active FROM recent_counts)
    ),
    'top_episodes', (SELECT items FROM top_episodes)
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_data_repair_plan_v1(_limit integer DEFAULT 100, _recent_days integer DEFAULT 90, _include_ai boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  WITH eligible AS (
    SELECT
      e.id AS episode_id,
      e.podcast_id,
      p.title AS podcast_title,
      p.display_title AS podcast_display_title,
      p.rank_label,
      p.podiverzum_rank,
      e.title,
      e.display_title,
      e.published_at,
      CASE
        WHEN e.episode_rank IS DISTINCT FROM 1 OR e.episode_rank_label IS NOT NULL
          THEN 'neutralize_legacy_episode_rank'
        WHEN _include_ai AND e.clean_text_status IS DISTINCT FROM 'done'
          THEN 'clean_text_candidate'
        WHEN _include_ai AND (e.ai_summary IS NULL OR length(trim(e.ai_summary)) < 80 OR coalesce(e.ai_entities_version, 0) < 4)
          THEN 'ai_enrich_from_clean_text'
        WHEN e.audio_url IS NULL OR length(trim(e.audio_url)) = 0
          THEN 'source_health_review'
        ELSE null
      END AS repair_action,
      (
        CASE p.rank_label WHEN 'S' THEN 50 WHEN 'A' THEN 35 WHEN 'B' THEN 20 WHEN 'C' THEN 10 ELSE 3 END
        + CASE WHEN e.published_at >= now() - interval '30 days' THEN 20 ELSE 0 END
        + CASE WHEN e.published_at >= now() - interval '7 days' THEN 15 ELSE 0 END
      ) AS priority_score
    FROM public.episodes e
    JOIN public.podcasts p ON p.id = e.podcast_id
    WHERE p.is_hungarian = true
      AND p.language_decision = 'accept_hungarian'
      AND p.rss_status <> ALL (ARRAY['failed', 'inactive'])
      AND (
        e.published_at IS NULL
        OR e.published_at >= now() - make_interval(days => greatest(_recent_days, 1))
        OR p.rank_label IN ('S', 'A', 'B')
      )
  ),
  ranked AS (
    SELECT
      *,
      row_number() OVER (
        ORDER BY
          CASE repair_action
            WHEN 'neutralize_legacy_episode_rank' THEN 1
            WHEN 'clean_text_candidate' THEN 2
            WHEN 'ai_enrich_from_clean_text' THEN 3
            ELSE 9
          END,
          priority_score DESC,
          published_at DESC NULLS LAST
      ) AS repair_rank
    FROM eligible
    WHERE repair_action IS NOT NULL
  ),
  limited AS (
    SELECT *
    FROM ranked
    WHERE repair_rank <= greatest(_limit, 1)
  ),
  action_counts AS (
    SELECT repair_action, count(*) AS total
    FROM ranked
    GROUP BY repair_action
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'mode', 'ultrafast_plan',
    'dry_run', true,
    'limit', greatest(_limit, 1),
    'recent_days', greatest(_recent_days, 1),
    'include_ai', _include_ai,
    'eligible_repair_actions', (SELECT count(*) FROM ranked),
    'planned_repair_actions', (SELECT count(*) FROM limited),
    'action_counts', coalesce((SELECT jsonb_object_agg(repair_action, total) FROM action_counts), '{}'::jsonb),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'rank', repair_rank,
        'episode_id', episode_id,
        'podcast_id', podcast_id,
        'podcast', coalesce(podcast_display_title, podcast_title),
        'title', coalesce(display_title, title),
        'rank_label', rank_label,
        'podiverzum_rank', podiverzum_rank,
        'published_at', published_at,
        'repair_action', repair_action,
        'may_require_ai', repair_action IN ('clean_text_candidate', 'ai_enrich_from_clean_text'),
        'priority_score', priority_score
      ) ORDER BY repair_rank)
      FROM limited
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

-- 6. Revoke public/anon/authenticated EXECUTE on internal server-only RPCs
REVOKE ALL ON FUNCTION public.dedup_episodes_audio_url_batch(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dedup_episodes_audio_url_batch(integer) TO service_role;

REVOKE ALL ON FUNCTION public.dedup_episodes_guid_batch(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dedup_episodes_guid_batch(integer) TO service_role;

REVOKE ALL ON FUNCTION public.canonical_alias_backfill_apply(text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.canonical_alias_backfill_apply(text[], boolean) TO service_role;

REVOKE ALL ON FUNCTION public.claim_ai_jobs_by_kind(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_jobs_by_kind(text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.claim_ai_jobs(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_jobs(integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.apply_topic_cluster_staging() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_topic_cluster_staging() TO service_role;

REVOKE ALL ON FUNCTION public.enqueue_email(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_email(text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.delete_email(text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_email(text, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.backfill_mentions_from_people_array(uuid[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_mentions_from_people_array(uuid[], boolean) TO service_role;

REVOKE ALL ON FUNCTION public.ai_call_audit_drain_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_call_audit_drain_tick() TO service_role;

REVOKE ALL ON FUNCTION public.merge_ai_spend(date, jsonb, numeric, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_ai_spend(date, jsonb, numeric, integer) TO service_role;

REVOKE ALL ON FUNCTION public.refresh_user_taste_vec(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_user_taste_vec(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.merge_duplicate_podcasts(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_podcasts(uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.demote_publisher_self_orgs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demote_publisher_self_orgs() TO service_role;

-- Admin-callable RPCs: revoke PUBLIC & anon, require admin role inside function
REVOKE ALL ON FUNCTION public.refresh_person_activation_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_person_activation_status() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_data_quality_snapshot_v1(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_data_quality_snapshot_v1(integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_data_repair_plan_v1(integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_data_repair_plan_v1(integer, integer, boolean) TO authenticated, service_role;