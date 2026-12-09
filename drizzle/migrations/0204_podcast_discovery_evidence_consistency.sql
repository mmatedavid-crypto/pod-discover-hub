-- Upgrade the existing versioned writer, refusing unexpected definitions rather than silently changing nothing.
DO $migration$
DECLARE original text; patched text;
BEGIN
  SELECT pg_get_functiondef('public.podcast_discovery_upsert_leads_v1(jsonb)'::regprocedure) INTO original;
  IF position('publisher = COALESCE(d.publisher, EXCLUDED.publisher),' IN original) = 0 THEN RAISE EXCEPTION 'unexpected discovery writer definition'; END IF;
  patched := replace(original,
    'publisher = COALESCE(d.publisher, EXCLUDED.publisher),',
    'publisher = COALESCE(d.publisher, EXCLUDED.publisher),
      language_evidence = CASE WHEN d.decision IN (''new'', ''needs_review'', ''ready_for_existing_ingest'')
        THEN EXCLUDED.language_evidence ELSE d.language_evidence END,');
  EXECUTE patched;
END $migration$;

CREATE OR REPLACE FUNCTION public.podcast_discovery_normalize_key_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path TO public AS $fn$
BEGIN
  IF NEW.rss_url IS NOT NULL AND NEW.lead_key LIKE 'rss:%' THEN
    NEW.rss_url_norm := public.normalize_rss_url(NEW.rss_url);
    NEW.lead_key := 'rss:' || regexp_replace(NEW.rss_url_norm, '^https?://', '');
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.podcast_discovery_normalize_key_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.podcast_discovery_normalize_key_v1() TO service_role;
CREATE TRIGGER podcast_discovery_normalize_key BEFORE INSERT OR UPDATE OF lead_key, rss_url
  ON public.podcast_discovery_leads FOR EACH ROW EXECUTE FUNCTION public.podcast_discovery_normalize_key_v1();
CREATE UNIQUE INDEX podcast_discovery_rss_candidate_unique ON public.podcast_discovery_leads (rss_url_norm)
  WHERE lead_key LIKE 'rss:%' AND rss_url_norm IS NOT NULL;
REVOKE ALL ON FUNCTION public.podcast_discovery_upsert_leads_v1(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.podcast_discovery_upsert_leads_v1(jsonb) TO service_role;