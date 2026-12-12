-- Run in an authorized admin/service context AFTER 0224. This uses the audited,
-- reversible RPC; it does not invent an RSS episode or rewrite any observation.
-- Publisher evidence verified 2026-12-12:
-- https://betone.hu/podcast/eletjel/
-- https://betone.hu/podcast/eletjel/a-menopauza-meg-mindig-tabu-beszelgetes-beke-zsuzsaval-es-ivanyi-orsolyaval-eletjel/
DO $repair$
DECLARE p public.podcasts%ROWTYPE; result jsonb;
BEGIN
  IF NOT public.trendradar_review_allowed_v1() THEN
    RAISE EXCEPTION 'authorized_admin_or_service_context_required';
  END IF;
  SELECT * INTO p FROM public.podcasts
    WHERE id = '1ffe954f-dd54-4f36-9133-07afd8abc7cf' FOR UPDATE;
  IF p.id IS NULL OR p.title <> 'Életjel' OR p.slug <> 'eletjel'
    OR p.language_decision <> 'accept_hungarian' THEN
    RAISE EXCEPTION 'eletjel_identity_or_decision_changed';
  END IF;
  IF p.language ILIKE 'hu%' THEN RETURN; END IF;
  IF p.language IS DISTINCT FROM 'en' THEN RAISE EXCEPTION 'eletjel_language_changed'; END IF;
  result := public.trendradar_resolve_language_conflict_v1(
    p.id, p.language, p.updated_at,
    jsonb_build_object(
      'source_url','https://betone.hu/podcast/eletjel/',
      'source_quote','László Kriszta podcastja az élet második felének nagy kérdéseiről.',
      'hungarian_confirmed',true),
    'A Betone hivatalos műsoroldala és magyar epizódleírásai igazolják a nyelvet. A meglévő accept_hungarian döntés és az en címke ellentmondását rendezzük.');
  RAISE NOTICE 'Eletjel audited language repair: %', result;
END $repair$;
