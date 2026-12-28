-- Managed staging only. Concatenate EXACT additive migration
-- 20261228220000_rss_wave2_sol_2400_canary.sql + this file in ONE rollback-only transaction.
-- Deliberate final exception: never apply this file to a successful migration.
-- No provider requests, no public writes. Uses existing real eligible source rows,
-- fake job/file/batch IDs and simulated complete terminal import, always rolled back.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='100s';
DO $test$
DECLARE ctl jsonb; org text; candidates jsonb[]; lines jsonb[]; line jsonb; j uuid:=gen_random_uuid(); j2 uuid:=gen_random_uuid();
 v uuid; a numeric; i int; h_before text; h_after text; ledger_before text; ledger_after text; historical_row jsonb;
BEGIN
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_review_controls';
 IF ctl->>'enabled' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'expected wave2 control OFF'; END IF;
 org:=ctl->>'organization_id';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'OFF gate did not block'; END IF;
 IF has_function_privilege('anon','rss_wave2_reserve_v1(uuid,text,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','rss_wave2_transition_v1(uuid,text,text,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'unexpected public grant'; END IF;
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E'\n' ORDER BY x.id),'')) INTO h_before FROM rss_wave2_jobs x;
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E'\n' ORDER BY x.ref),'')) INTO ledger_before FROM external_ai_budget_ledger x;
 -- Only inside rollback transaction, with existing actual verified balance/rates/expiry; do not fabricate proof.
 UPDATE app_settings SET value=value||'{"enabled":true}' WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM true THEN RAISE EXCEPTION 'existing real gate unavailable: do not bypass'; END IF;
 WITH seed AS MATERIALIZED (
  SELECT e.id FROM episodes e JOIN podcasts p ON p.id=e.podcast_id JOIN episode_clean_text c ON c.episode_id=e.id
  WHERE p.language_decision='accept_hungarian' AND p.rss_status='active' AND e.is_prefetch_placeholder=false AND e.ai_summary_source='description'
  AND c.source_type='rss' AND c.quality_status='valid' AND c.cleaner_method LIKE 'deterministic_v4%'
  AND char_length(coalesce(c.cleaned_text,'')) BETWEEN 150 AND 2500
  AND NOT EXISTS(SELECT 1 FROM rss_wave2_items w WHERE w.lane='episode' AND w.target_id=e.id)
  ORDER BY e.published_at DESC NULLS LAST,e.id LIMIT 150
 ), snap AS MATERIALIZED (SELECT rss_wave2_input_v1('episode',id) AS s FROM seed)
 SELECT array_agg(s) INTO candidates FROM (SELECT s FROM snap WHERE s IS NOT NULL AND octet_length(s::text)<9000 LIMIT 6) x;
 IF cardinality(candidates) IS DISTINCT FROM 6 THEN RAISE EXCEPTION 'fewer than six current unused fixture sources'; END IF;
 SELECT array_agg(jsonb_build_object('custom_id','dec28_rss_review_only_v1|episode|'||(s->>'id')||'|'||(s->>'fingerprint'),'method','POST','url','/v1/responses','body',jsonb_build_object('model','gpt-6.2-sol','store',false,'reasoning',jsonb_build_object('effort','low'),'max_output_tokens',2400,'input',s::text))) INTO lines FROM unnest(candidates) s;
 -- Old cap, duplicate candidate, one and six must fail without leaving any rows.
 BEGIN PERFORM rss_wave2_reserve_v1(j,'episode',org,to_jsonb(ARRAY[jsonb_set(lines[1],'{body,max_output_tokens}','800'),lines[2],lines[3]])); RAISE EXCEPTION 'old cap unexpectedly accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid_or_stale_input' THEN RAISE; END IF; END;
 BEGIN PERFORM rss_wave2_reserve_v1(j,'episode',org,to_jsonb(ARRAY[lines[1],lines[1],lines[2]])); RAISE EXCEPTION 'duplicate accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid_or_stale_input' THEN RAISE; END IF; END;
 FOR i IN 1..6 BY 5 LOOP
  BEGIN PERFORM rss_wave2_reserve_v1(j,'episode',org,to_jsonb(lines[1:i])); RAISE EXCEPTION 'wrong canary size accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'wave_first_2400_canary_3_to_5' THEN RAISE; END IF; END;
 END LOOP;
 a:=rss_wave2_reserve_v1(j,'episode',org,to_jsonb(lines[1:5])); IF a<=0 OR a>0.14 THEN RAISE EXCEPTION 'reservation bound'; END IF;
 BEGIN PERFORM rss_wave2_reserve_v1(j2,'episode',org,to_jsonb(ARRAY[lines[6]])); RAISE EXCEPTION 'second admitted early'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'wave_first_2400_canary_not_verified' THEN RAISE; END IF; END;
 IF rss_wave2_transition_v1(j,org,'reserved','uploading') IS DISTINCT FROM true OR rss_wave2_transition_v1(j,org,'uploading','submitting','file-staging-'||j,NULL) IS DISTINCT FROM true OR rss_wave2_transition_v1(j,org,'submitting','submitted',NULL,'batch_staging_'||j) IS DISTINCT FROM true THEN RAISE EXCEPTION 'transition failure'; END IF;
 FOREACH line IN ARRAY lines[1:5] LOOP
  IF rss_wave2_import_v1(j,line->>'custom_id',NULL,'no_change',0.008) IS DISTINCT FROM true THEN RAISE EXCEPTION 'mock terminal import failed'; END IF;
 END LOOP;
 BEGIN PERFORM rss_wave2_reserve_v1(j2,'episode',org,to_jsonb(ARRAY[lines[6]])); RAISE EXCEPTION 'second admitted before settlement'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'wave_first_2400_canary_not_verified' THEN RAISE; END IF; END;
 IF rss_wave2_settle_v1(j) IS DISTINCT FROM 0.04 THEN RAISE EXCEPTION 'settled amount mismatch'; END IF;
 -- Simulated incomplete or unknown usage is NOT a passed canary.
 UPDATE rss_wave2_items SET status='invalid' WHERE job_id=j AND custom_id=lines[1]->>'custom_id';
 BEGIN PERFORM rss_wave2_reserve_v1(j2,'episode',org,to_jsonb(ARRAY[lines[6]])); RAISE EXCEPTION 'invalid canary accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'wave_first_2400_canary_not_verified' THEN RAISE; END IF; END;
 UPDATE rss_wave2_items SET status='no_change',actual_usd=NULL WHERE job_id=j AND custom_id=lines[1]->>'custom_id';
 BEGIN PERFORM rss_wave2_reserve_v1(j2,'episode',org,to_jsonb(ARRAY[lines[6]])); RAISE EXCEPTION 'unknown usage accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'wave_first_2400_canary_not_verified' THEN RAISE; END IF; END;
 UPDATE rss_wave2_items SET actual_usd=0.008 WHERE job_id=j AND custom_id=lines[1]->>'custom_id';
 IF rss_wave2_reserve_v1(j2,'episode',org,to_jsonb(ARRAY[lines[6]]))<=0 THEN RAISE EXCEPTION 'verified gate did not open'; END IF;
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E'\n' ORDER BY x.id),'')) INTO h_after FROM rss_wave2_jobs x WHERE x.id NOT IN(j,j2);
 SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E'\n' ORDER BY x.ref),'')) INTO ledger_after FROM external_ai_budget_ledger x WHERE x.ref NOT IN('rss_wave2:'||j,'rss_wave2:'||j2);
 IF h_before IS DISTINCT FROM h_after OR ledger_before IS DISTINCT FROM ledger_after THEN RAISE EXCEPTION 'preexisting jobs or ledger changed'; END IF;
 RAISE EXCEPTION 'WAVE2400_REHEARSAL_PASSED_ROLLBACK_REQUIRED';
END $test$;
