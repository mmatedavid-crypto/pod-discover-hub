CREATE OR REPLACE FUNCTION public.trendradar_can_rank_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT COALESCE((SELECT (value->>'approved')::boolean FROM public.app_settings WHERE key='trendradar_analytics_approval'),false)
 OR CASE WHEN auth.uid() IS NOT NULL THEN public.has_role(auth.uid(), 'admin'::public.app_role) ELSE false END;
$$;
REVOKE ALL ON FUNCTION public.trendradar_can_rank_v1() FROM public;
GRANT EXECUTE ON FUNCTION public.trendradar_can_rank_v1() TO anon, authenticated, service_role;
DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.trendradar_ranking_v1(integer,integer,integer,integer,integer,text,text,boolean,integer)'::regprocedure) INTO definition;
 IF position('IF NOT COALESCE((SELECT (value->>''approved'')::boolean FROM app_settings WHERE key=''trendradar_analytics_approval''), false) THEN' IN definition)=0 THEN
  RAISE EXCEPTION 'unexpected ranking guard';
 END IF;
 definition := replace(definition, 'IF NOT COALESCE((SELECT (value->>''approved'')::boolean FROM app_settings WHERE key=''trendradar_analytics_approval''), false) THEN', 'IF NOT public.trendradar_can_rank_v1() THEN');
 EXECUTE definition;
END $migration$;
COMMENT ON FUNCTION public.trendradar_can_rank_v1() IS 'Owner-authorized private admin test access; not a claim of Google approval. Public ranking remains approval-gated.';