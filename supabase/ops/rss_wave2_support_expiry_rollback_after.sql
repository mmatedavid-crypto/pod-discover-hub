-- Managed rehearsal suffix. Deliberate exception required, all preceding changes roll back.
DO $test$
DECLARE org text:='org-XiCu9aHgxyjN0Ei1gW1Tdpt2';
BEGIN
 IF (SELECT expires_at FROM external_ai_budget_grants WHERE id='openai_promo_editorial_review_2026_12_27') IS DISTINCT FROM '2026-12-30 21:01:00+00'::timestamptz OR promo_editorial_expiry_v1() IS DISTINCT FROM '2026-12-30 21:01:00+00'::timestamptz THEN RAISE EXCEPTION 'verified expiry mismatch'; END IF;
 IF promo_editorial_expiry_v1()-interval '24 hours 15 minutes' IS DISTINCT FROM '2026-12-29 20:46:00+00'::timestamptz THEN RAISE EXCEPTION '24h15 cutoff math mismatch'; END IF;
 IF (SELECT (to_jsonb(g)-'expires_at')::text FROM external_ai_budget_grants g WHERE id='openai_promo_editorial_review_2026_12_27') IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='grant_original')
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(g)::text),'' ORDER BY g.id),'')) FROM external_ai_budget_grants g WHERE id<>'openai_promo_editorial_review_2026_12_27') IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='other_grants')
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),'' ORDER BY l.ref),'')) FROM external_ai_budget_ledger l) IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='ledger')
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(j)::text),'' ORDER BY j.id),'')) FROM rss_wave2_jobs j) IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='jobs')
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(i)::text),'' ORDER BY i.lane,i.target_id),'')) FROM rss_wave2_items i) IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='items')
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(s)::text),'' ORDER BY s.key),'')) FROM app_settings s) IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='settings')
 OR (SELECT md5(coalesce(string_agg(md5(p.oid::regprocedure::text||p.prosrc||coalesce(p.proacl::text,'')),'' ORDER BY p.oid::regprocedure::text),'')) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname<>'promo_editorial_expiry_v1') IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='functions')
 OR (SELECT coalesce(proacl::text,'')||prosecdef::text||provolatile::text||coalesce(proconfig::text,'') FROM pg_proc WHERE oid='promo_editorial_expiry_v1()'::regprocedure) IS DISTINCT FROM (SELECT v FROM support_expiry_pre WHERE k='resolver_acl')
 THEN RAISE EXCEPTION 'unexpected non-expiry mutation'; END IF;
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'OFF unexpectedly enabled'; END IF;
 IF has_function_privilege('anon','promo_editorial_expiry_v1()','EXECUTE') OR has_function_privilege('authenticated','promo_editorial_expiry_v1()','EXECUTE') OR NOT has_function_privilege('service_role','promo_editorial_expiry_v1()','EXECUTE') THEN RAISE EXCEPTION 'unexpected resolver ACL'; END IF;
 -- A removed proof fails closed to old cap. This transient staging removal rolls back.
 UPDATE app_settings SET value=value-'support_expiry_correction_proof' WHERE key='rss_wave2_review_controls';
 IF promo_editorial_expiry_v1() IS DISTINCT FROM '2026-12-30 00:00:00+00'::timestamptz THEN RAISE EXCEPTION 'missing proof did not restore old cap'; END IF;
 RAISE EXCEPTION 'SUPPORT_EXPIRY_REHEARSAL_PASSED_ROLLBACK_REQUIRED';
END $test$;
