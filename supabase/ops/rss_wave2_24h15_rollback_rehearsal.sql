-- Managed rollback-only rehearsal: concatenate exact additive migration and this file in one transaction.
-- Never commit synthetic proof. No provider, no grant expiry mutation, no ledger or item/job writes.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='100s';
DO $test$
DECLARE ctl jsonb; proof jsonb; org text; expiry timestamptz; cutoff timestamptz; old_jobs text; old_items text; old_ledger text; old_grants text;
BEGIN
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_review_controls';
 IF ctl->>'enabled' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'expected wave2 OFF'; END IF;
 org:=ctl->>'organization_id';expiry:=promo_editorial_expiry_v1();cutoff:=expiry-interval '24 hours 15 minutes';
 IF expiry IS NULL OR now()>=cutoff OR now()+interval '25 hours'<expiry THEN RAISE EXCEPTION 'not in actual new-only window: do not bypass'; END IF;
 -- Actual old and new window boundaries. In production the existing expiry resolver
 -- hard caps the current grant at Dec30 midnight UTC; this script never alters expiry.
 IF cutoff+interval '24 hours 15 minutes' IS DISTINCT FROM expiry THEN RAISE EXCEPTION 'cutoff math mismatch'; END IF;
 IF has_function_privilege('anon','rss_wave2_allowed_v1(text)','EXECUTE') OR has_function_privilege('authenticated','rss_wave2_allowed_v1(text)','EXECUTE') OR NOT has_function_privilege('service_role','rss_wave2_allowed_v1(text)','EXECUTE') THEN RAISE EXCEPTION 'ACL changed'; END IF;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) INTO old_jobs FROM rss_wave2_jobs x;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.lane,x.target_id),'')) INTO old_items FROM rss_wave2_items x;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.ref),'')) INTO old_ledger FROM external_ai_budget_ledger x;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) INTO old_grants FROM external_ai_budget_grants x;
 UPDATE app_settings SET value=value-'deadline_extension_proof' WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'OFF unexpectedly authorized'; END IF;
 UPDATE app_settings SET value=value||'{"enabled":true}' WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'absent extension proof unexpectedly authorized'; END IF;
 proof:=jsonb_build_object('scope','dec28_wave2_24h15_credit_only','grant_id','openai_promo_editorial_review_2026_12_27','organization_id',org,'expires_at_utc',to_char(expiry AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'completion_window_hours',24,'buffer_minutes',15,'authorization_ref','ROLLBACK_FIXTURE_NOT_REAL_APPROVAL');
 UPDATE app_settings SET value=jsonb_set(value,'{deadline_extension_proof}',proof||'{"buffer_minutes":0}') WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'wrong buffer proof authorized'; END IF;
 UPDATE app_settings SET value=jsonb_set(value,'{deadline_extension_proof}',proof||'{"expires_at_utc":"2099-12-30T00:00:00Z"}') WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'wrong expiry proof authorized'; END IF;
 UPDATE app_settings SET value=jsonb_set(value,'{deadline_extension_proof}',proof||'{"authorization_ref":""}') WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'missing owner approval authorized'; END IF;
 UPDATE app_settings SET value=jsonb_set(value,'{deadline_extension_proof}',proof) WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM true THEN RAISE EXCEPTION 'actual other gate unavailable: do not bypass'; END IF;
 IF rss_wave2_allowed_v1('org-unverified') IS DISTINCT FROM false THEN RAISE EXCEPTION 'wrong organization authorized'; END IF;
 UPDATE app_settings SET value=value||'{"enabled":false}' WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'proof bypassed OFF'; END IF;
 IF (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) FROM rss_wave2_jobs x) IS DISTINCT FROM old_jobs
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.lane,x.target_id),'')) FROM rss_wave2_items x) IS DISTINCT FROM old_items
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.ref),'')) FROM external_ai_budget_ledger x) IS DISTINCT FROM old_ledger
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) FROM external_ai_budget_grants x) IS DISTINCT FROM old_grants
 THEN RAISE EXCEPTION 'unexpected historical or grant row mutation'; END IF;
 RAISE EXCEPTION 'WAVE24H15_REHEARSAL_PASSED_ROLLBACK_REQUIRED';
END $test$;
