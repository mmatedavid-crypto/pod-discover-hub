-- The video-first recorder without proof of the caller's own claim is retired: only trendradar_video_obs_record_v2
-- (run lease + own unexpired claim + expected publication clock) may store a measurement.
CREATE OR REPLACE FUNCTION public.trendradar_video_obs_record_v1(p_rows jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  RAISE EXCEPTION 'trendradar_video_obs_record_v1_retired_use_v2';
END $function$;
REVOKE ALL ON FUNCTION public.trendradar_video_obs_record_v1(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_video_obs_record_v1(jsonb) TO service_role;
COMMENT ON FUNCTION public.trendradar_video_obs_record_v1(jsonb) IS 'DEPRECATED: replaced by trendradar_video_obs_record_v2';