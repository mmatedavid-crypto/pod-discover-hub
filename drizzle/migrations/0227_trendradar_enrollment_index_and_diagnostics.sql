-- The live PostgreSQL 17 planner removes the redundant video_id IS NOT NULL
-- condition on this NOT NULL column before matching the partial index predicate.
-- The 0223 index was valid but unused: near-due enrollment scanned every confirmed
-- link once per milestone hour. The status-only predicate preserves the exact row
-- set and lets the planner use publication-time bounds as an Index Cond.
CREATE INDEX eyl_trendradar_confirmed_published_v2
 ON public.episode_youtube_links(youtube_published_at,youtube_video_id)
 WHERE status='confirmed';
DROP INDEX public.eyl_trendradar_confirmed_published;
COMMENT ON INDEX public.eyl_trendradar_confirmed_published_v2 IS
 'Near-due Radar enrollment: status-only partial predicate remains usable with NOT NULL video IDs.';

-- Keep enrollment, pre-promotion, lease CAS and claim ordering unchanged. Timings
-- identify the failing stage without logging SQL, tokens, credentials or content.
CREATE OR REPLACE FUNCTION public.trendradar_milestone_claim_v2(p_limit integer,p_lease_seconds integer DEFAULT 300) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public SET lock_timeout='750ms' AS $$
DECLARE v_state jsonb; hrs int[]; g interval; mxa int; lease interval:=make_interval(secs=>least(greatest(p_lease_seconds,60),900));
  v_token text:=gen_random_uuid()::text; v_rows jsonb; dc jsonb; v_pre jsonb;
  v_claim_started timestamptz:=clock_timestamp(); v_stage_started timestamptz:=v_claim_started;
  v_stage text:='lease_check'; v_stage_ms jsonb:='{}'::jsonb; v_sqlstate text; v_error text;
BEGIN
  -- Avoid maintenance when a live collector already owns the run. The ownership
  -- decision is rechecked under FOR UPDATE below; this first read is only a fast path.
  SELECT value INTO v_state FROM app_settings WHERE key='trendradar_collector_state';
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz>now() THEN RETURN jsonb_build_object('acquired',false,'claim_stage_ms',v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3)),
    'claim_total_ms',round(extract(epoch FROM clock_timestamp()-v_claim_started)*1000,3)); END IF;
  v_stage_ms:=v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3));
  v_stage:='enroll'; v_stage_started:=clock_timestamp();
  PERFORM trendradar_milestone_enroll_due_v1(500);
  v_stage_ms:=v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3));
  v_stage:='pre_promote'; v_stage_started:=clock_timestamp();
  -- Promotion is idempotent and row-locked by its own implementation. It must precede
  -- a new stats claim, but must NOT hold the global collector state lock while scanning.
  SELECT value INTO dc FROM app_settings WHERE key='trendradar_discovery_controls';
  IF dc->>'enabled'='true' AND coalesce(dc->>'promote_enabled','true')<>'false' THEN
    v_pre:=trendradar_video_obs_promote_v1(100);
  END IF;
  v_stage_ms:=v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3));
  v_stage:='state_lock'; v_stage_started:=clock_timestamp();
  SELECT value INTO v_state FROM app_settings WHERE key='trendradar_collector_state' FOR UPDATE;
  IF v_state IS NULL THEN RAISE EXCEPTION 'trendradar_state_missing'; END IF;
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz>now() THEN RETURN jsonb_build_object('acquired',false,'claim_stage_ms',v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3)),
    'claim_total_ms',round(extract(epoch FROM clock_timestamp()-v_claim_started)*1000,3)); END IF;
  UPDATE app_settings SET value=v_state||jsonb_build_object('lease_until',now()+lease,'lease_started_at',now(),'lease_token',v_token),updated_at=now()
    WHERE key='trendradar_collector_state';
  hrs:=trendradar_milestone_hours_v1('active_hours'); g:=trendradar_milestone_grace_v1();
  SELECT least(greatest(coalesce((value->>'max_attempts')::int,5),1),5) INTO mxa FROM app_settings WHERE key='trendradar_milestone_controls';
  mxa:=coalesce(mxa,5);
  v_stage_ms:=v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3));
  v_stage:='due_claim'; v_stage_started:=clock_timestamp();
  WITH due AS (
    SELECT m.id FROM trendradar_milestones m
    CROSS JOIN LATERAL(SELECT e.* FROM trendradar_milestone_eligible_v1 e WHERE e.youtube_video_id=m.youtube_video_id LIMIT 1) e
    WHERE m.status='pending' AND m.due_at<=now() AND m.due_at>=now()-g AND m.milestone_hours=ANY(hrs)
      AND e.published_at=m.published_at AND e.episode_id=m.episode_id AND e.podcast_id=m.podcast_id AND e.youtube_channel_id=m.youtube_channel_id
      AND (m.claimed_until IS NULL OR m.claimed_until<=now())
      AND m.attempts<CASE WHEN EXISTS(SELECT 1 FROM trendradar_milestones u WHERE u.youtube_video_id=m.youtube_video_id AND u.status='unavailable' AND u.milestone_hours<m.milestone_hours) THEN 1 ELSE mxa END
      AND NOT EXISTS(SELECT 1 FROM trendradar_video_observations vo WHERE vo.youtube_video_id=m.youtube_video_id AND vo.milestone_hours=m.milestone_hours
        AND vo.status='valid' AND (vo.promotion_state IS NULL OR vo.promotion_state='window_mismatch') AND vo.observed_at>=m.due_at AND vo.observed_at<=m.due_at+g)
    ORDER BY m.due_at,m.id LIMIT least(greatest(p_limit,1),1500) FOR UPDATE OF m SKIP LOCKED
  ), upd AS(
    UPDATE trendradar_milestones m SET claimed_until=now()+lease,claim_token=v_token,last_attempt_at=now(),updated_at=now()
      FROM due WHERE m.id=due.id RETURNING m.id,m.youtube_video_id,m.milestone_hours,m.due_at,m.attempts,m.published_at
  ) SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'youtube_video_id',youtube_video_id,'milestone_hours',milestone_hours,
    'due_at',due_at,'attempts',attempts,'pub',published_at) ORDER BY due_at,id),'[]'::jsonb) INTO v_rows FROM upd;
  v_stage_ms:=v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3));
  RETURN jsonb_build_object('acquired',true,'token',v_token,'rows',v_rows,'pre_promote',v_pre,
    'claim_stage_ms',v_stage_ms,'claim_total_ms',round(extract(epoch FROM clock_timestamp()-v_claim_started)*1000,3));
EXCEPTION WHEN query_canceled OR lock_not_available THEN
  -- Query cancellation is deliberately explicit: OTHERS does not catch it.
  -- This block rolls back the same claim transaction as the original uncaught error.
  -- Keep the original error contract; add only bounded stage names and elapsed times.
  GET STACKED DIAGNOSTICS v_sqlstate=RETURNED_SQLSTATE,v_error=MESSAGE_TEXT;
  v_stage_ms:=v_stage_ms||jsonb_build_object(v_stage,round(extract(epoch FROM clock_timestamp()-v_stage_started)*1000,3));
  RAISE EXCEPTION USING ERRCODE=v_sqlstate,MESSAGE=v_error,
    DETAIL=jsonb_build_object('claim_stage',v_stage,'claim_stage_ms',v_stage_ms,
      'claim_total_ms',round(extract(epoch FROM clock_timestamp()-v_claim_started)*1000,3))::text;
END $$;

REVOKE ALL ON FUNCTION public.trendradar_milestone_claim_v2(integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_milestone_claim_v2(integer,integer) TO service_role;
DO $permissions$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='readonly_codex') THEN
  REVOKE ALL ON FUNCTION public.trendradar_milestone_claim_v2(integer,integer) FROM readonly_codex;
 END IF;
END $permissions$;
