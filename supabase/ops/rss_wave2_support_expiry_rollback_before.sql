-- Managed rehearsal prefix. Concatenate BEFORE + exact migration + AFTER in one
-- rollback-only transaction; never commit this script. Actual lane must be OFF,
-- actual independently verified support proof already recorded; no synthetic live proof.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='100s';
CREATE TEMP TABLE support_expiry_pre(k text PRIMARY KEY,v text) ON COMMIT DROP;
DO $test$
BEGIN
 IF (SELECT value->>'enabled' FROM app_settings WHERE key='rss_wave2_review_controls') IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'expected wave2 OFF'; END IF;
 IF promo_editorial_expiry_v1() IS DISTINCT FROM '2026-12-30 00:00:00+00'::timestamptz THEN RAISE EXCEPTION 'unexpected original expiry'; END IF;
END $test$;
INSERT INTO support_expiry_pre VALUES
 ('grant_original',(SELECT (to_jsonb(g)-'expires_at')::text FROM external_ai_budget_grants g WHERE id='openai_promo_editorial_review_2026_12_27')),
 ('other_grants',(SELECT md5(coalesce(string_agg(md5(to_jsonb(g)::text),'' ORDER BY g.id),'')) FROM external_ai_budget_grants g WHERE id<>'openai_promo_editorial_review_2026_12_27')),
 ('ledger',(SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),'' ORDER BY l.ref),'')) FROM external_ai_budget_ledger l)),
 ('jobs',(SELECT md5(coalesce(string_agg(md5(to_jsonb(j)::text),'' ORDER BY j.id),'')) FROM rss_wave2_jobs j)),
 ('items',(SELECT md5(coalesce(string_agg(md5(to_jsonb(i)::text),'' ORDER BY i.lane,i.target_id),'')) FROM rss_wave2_items i)),
 ('settings',(SELECT md5(coalesce(string_agg(md5(to_jsonb(s)::text),'' ORDER BY s.key),'')) FROM app_settings s)),
 ('functions',(SELECT md5(coalesce(string_agg(md5(p.oid::regprocedure::text||p.prosrc||coalesce(p.proacl::text,'')),'' ORDER BY p.oid::regprocedure::text),'')) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname<>'promo_editorial_expiry_v1')),
 ('resolver_acl',(SELECT coalesce(proacl::text,'')||prosecdef::text||provolatile::text||coalesce(proconfig::text,'') FROM pg_proc WHERE oid='promo_editorial_expiry_v1()'::regprocedure));
