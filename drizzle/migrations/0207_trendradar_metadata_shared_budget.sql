CREATE OR REPLACE FUNCTION public.trendradar_metadata_reserve_v1(p_token text, p_units int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_day text := to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD'); q trendradar_discovery_quota%ROWTYPE;
  v_cap int := trendradar_discovery_ctl_int_v1('max_metadata_units_per_day', 300, 0, 600); v_shared jsonb; v_st jsonb; scout_owner text; scout_until timestamptz; shared_cap int; used_other int; searches int; shared_key text;
BEGIN
  IF p_units IS NULL OR p_units < 1 OR p_units > 10 THEN RETURN jsonb_build_object('ok', false, 'reason', 'bad_request'); END IF;
  SELECT value INTO v_st FROM app_settings WHERE key = 'trendradar_discovery_state';
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v_st->>'lease_token') OR COALESCE((v_st->>'lease_until')::timestamptz, now() - interval '1 second') <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'lease_not_held');
  END IF;
  INSERT INTO trendradar_discovery_quota (quota_day) VALUES (v_day) ON CONFLICT DO NOTHING;
  SELECT * INTO q FROM trendradar_discovery_quota WHERE quota_day = v_day FOR UPDATE;
  IF COALESCE(q.blocked_reason, '') <> '' THEN RETURN jsonb_build_object('ok', false, 'reason', 'blocked_today'); END IF;
  -- Serialize against the scout, which persists whole-object usage only while holding this lease.
  SELECT owner, locked_until INTO scout_owner, scout_until FROM youtube_scout_run_lease WHERE id FOR UPDATE;
  IF scout_until > now() THEN RETURN jsonb_build_object('ok', false, 'reason', 'scout_run_active'); END IF;
  shared_key := 'youtube_api_usage_' || v_day;
  INSERT INTO app_settings(key,value) VALUES (shared_key,'{}'::jsonb) ON CONFLICT DO NOTHING;
  SELECT value INTO v_shared FROM app_settings WHERE key = shared_key FOR UPDATE;
  shared_cap := GREATEST(100, LEAST(5000, COALESCE((SELECT (value->>'max_other_units_per_day')::int FROM app_settings WHERE key='youtube_scout_controls'),2500)));
  searches := GREATEST(COALESCE((v_shared->>'searches')::int,0),0);
  used_other := CASE WHEN v_shared ? 'other_units' THEN GREATEST(COALESCE((v_shared->>'other_units')::int,0),0)
    ELSE GREATEST(COALESCE((v_shared->>'units')::int,0)-100*searches,0) END;
  IF used_other + p_units > shared_cap THEN RETURN jsonb_build_object('ok',false,'reason','shared_other_cap'); END IF;
  IF COALESCE(v_shared->>'general_blocked_reason', v_shared->>'blocked_reason', '') <> '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'shared_pool_blocked_today');
  END IF;
  IF q.metadata_units + p_units > v_cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'daily_metadata_cap', 'used', q.metadata_units, 'cap', v_cap); END IF;
  UPDATE app_settings SET value = v_shared || jsonb_build_object('other_units',used_other+p_units,'units',used_other+p_units+100*searches,'updated_at',now(),'quota_day','pacific'),updated_at=now() WHERE key=shared_key;
  UPDATE trendradar_discovery_quota SET metadata_units = metadata_units + p_units, updated_at = now() WHERE quota_day = v_day;
  RETURN jsonb_build_object('ok', true, 'used', q.metadata_units + p_units, 'cap', v_cap);
END $$;
REVOKE ALL ON FUNCTION public.trendradar_metadata_reserve_v1(text,int) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_metadata_reserve_v1(text,int) TO service_role;
