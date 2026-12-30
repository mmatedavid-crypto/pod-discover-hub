-- search-hybrid cache hit: atomic hits+1 only; updated_at is deliberately untouched so cached
-- understanding still expires after its age limit. Returns nothing about the cached query.
CREATE FUNCTION public.record_search_cache_hit_v1(p_q_norm text)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $function$
  UPDATE public.search_query_cache
  SET hits = least(coalesce(hits, 0)::bigint + 1, 2147483647)::int
  WHERE q_norm = p_q_norm;
$function$;

REVOKE ALL ON FUNCTION public.record_search_cache_hit_v1(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_search_cache_hit_v1(text) TO service_role;