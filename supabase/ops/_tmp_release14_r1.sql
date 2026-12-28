-- TEMPORARY rehearsal. Always ends in a deliberate exception: nothing is kept.
SET LOCAL lock_timeout='4s';
LOCK TABLE public.episodes, public.podcasts, public.ai_enrichment_jobs IN ACCESS EXCLUSIVE MODE;
CREATE TEMP TABLE rh14(k text primary key, v jsonb) ON COMMIT DROP;

CREATE FUNCTION pg_temp.rh_snap() RETURNS jsonb LANGUAGE sql AS $h$
 SELECT jsonb_build_object(
  'fn4',(SELECT jsonb_object_agg(p.oid::regprocedure::text, jsonb_build_array(coalesce(p.proacl::text,'NULL'),p.prorettype::regtype::text,p.proretset,p.prosecdef,p.provolatile::text,coalesce(p.proconfig::text,''),pg_get_userbyid(p.proowner))) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('claim_ai_jobs','claim_ai_jobs_by_kind','existing_rss_backfill_candidate_v1','claim_person_openai_escalation_pairs')),
  'otherfn',(SELECT md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc)||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname NOT IN ('claim_ai_jobs','claim_ai_jobs_by_kind','existing_rss_backfill_candidate_v1','claim_person_openai_escalation_pairs','skip_blocked_podcast_feed_v1','skip_foreign_episode_ingest_v1','guard_new_hungarian_accept_v1')),
  'pods',(SELECT md5(string_agg(id::text||coalesce(language_decision,'')||is_hungarian::text||coalesce(language,'')||coalesce(language_evidence::text,''),'|' ORDER BY id)) FROM public.podcasts),
  'podn',(SELECT count(*) FROM public.podcasts),
  'epn_nonacc',(SELECT count(*) FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE p.language_decision IS DISTINCT FROM 'accept_hungarian'),
  'legacy',(SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM public.legacy_editorial_review_jobs t),
  'promo',(SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM public.promo_editorial_review_jobs t),
  'ledger',(SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM public.external_ai_budget_ledger t),
  'prb',(SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM public.person_relevance_batch_jobs t))$h$;
CREATE FUNCTION pg_temp.rh_rss() RETURNS jsonb LANGUAGE sql AS $h$
 SELECT jsonb_build_object(
  'nonacc',(SELECT count(*) FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id JOIN public.episode_clean_text c ON c.episode_id=e.id WHERE p.language_decision IS DISTINCT FROM 'accept_hungarian' AND public.existing_rss_backfill_candidate_v1(e,c)),
  'acc500',(SELECT count(*) FROM (SELECT e.id FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE p.language_decision='accept_hungarian' ORDER BY e.id LIMIT 500) s JOIN public.episodes e ON e.id=s.id JOIN public.episode_clean_text c ON c.episode_id=e.id WHERE public.existing_rss_backfill_candidate_v1(e,c)))$h$;
CREATE FUNCTION pg_temp.rh_new(tbl text, src uuid, o jsonb) RETURNS int LANGUAGE plpgsql AS $h$
DECLARE cols text; n int; BEGIN
 SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) INTO cols FROM pg_attribute WHERE attrelid=('public.'||tbl)::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='';
 EXECUTE format('INSERT INTO public.%I(%s) SELECT %s FROM jsonb_populate_record(null::public.%I,(SELECT to_jsonb(p) FROM public.%I p WHERE p.id=$1)||$2)',tbl,cols,cols,tbl,tbl) USING src,o;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n; END $h$;
CREATE FUNCTION pg_temp.rh_pb(x text) RETURNS jsonb LANGUAGE sql AS $h$
 SELECT jsonb_build_object('id',gen_random_uuid(),'slug','rh14-'||x,'rss_url','https://rh14.example/'||x,'spotify_id',null,'apple_url',null,'publisher_feed_url',null,'title','RH14 '||x)$h$;
DO $pre$ BEGIN
 INSERT INTO rh14 VALUES('snap',pg_temp.rh_snap()),('rss',pg_temp.rh_rss());
END $pre$;

-- Exclude rejected foreign parent podcasts at future work admission only.
-- Exact live definitions as of 2026-12-27; CREATE OR REPLACE preserves existing ACLs.
-- No data migration, requeue, job settlement, provider actions, or reservation changes.
-- Generic queue retains prior treatment of undecided existing parents; rejected and
-- missing episode/show parents are never newly claimed. Existing in-flight work is untouched.
-- Backfill and person escalation require current accepted Hungarian source.
CREATE OR REPLACE FUNCTION public.claim_ai_jobs(_limit integer DEFAULT 50, _lock_seconds integer DEFAULT 120)
 RETURNS SETOF ai_enrichment_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.ai_enrichment_jobs j
     SET status = 'processing',
         locked_until = now() + make_interval(secs => _lock_seconds),
         started_at = now(),
         attempts = attempts + 1
   WHERE j.id IN (
     SELECT id FROM public.ai_enrichment_jobs
      WHERE ((status = 'pending' AND (locked_until IS NULL OR locked_until < now()))
         OR (status = 'processing' AND locked_until < now()))
      AND CASE target_type
        WHEN 'episode' THEN EXISTS (SELECT 1 FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE e.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        WHEN 'podcast' THEN EXISTS (SELECT 1 FROM public.podcasts p WHERE p.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        ELSE true
      END
      ORDER BY priority DESC, created_at ASC
      LIMIT _limit
      FOR UPDATE SKIP LOCKED
   )
   RETURNING *;
END
$function$;

CREATE OR REPLACE FUNCTION public.claim_ai_jobs_by_kind(_kind text, _limit integer, _lock_seconds integer DEFAULT 300)
 RETURNS SETOF ai_enrichment_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.ai_enrichment_jobs j
     SET status = 'processing',
         locked_until = now() + make_interval(secs => _lock_seconds),
         started_at = now(),
         attempts = attempts + 1
   WHERE j.id IN (
     SELECT id FROM public.ai_enrichment_jobs
      WHERE kind = _kind
        AND ((status = 'pending')
          OR (status = 'processing' AND locked_until < now()))
      AND CASE target_type
        WHEN 'episode' THEN EXISTS (SELECT 1 FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE e.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        WHEN 'podcast' THEN EXISTS (SELECT 1 FROM public.podcasts p WHERE p.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        ELSE true
      END
      ORDER BY priority DESC, created_at ASC
      LIMIT _limit
      FOR UPDATE SKIP LOCKED
   )
   RETURNING *;
END $function$;

CREATE OR REPLACE FUNCTION public.existing_rss_backfill_candidate_v1(e episodes, c episode_clean_text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT (c).cleaner_method='deterministic_v4' AND (c).quality_status IS NULL
 AND (e).ai_summary_source='description' AND ((c).source_type IS NULL OR (c).source_type='rss')
 AND octet_length(coalesce((e).description,''))<=12000 AND octet_length(coalesce((c).cleaned_text,''))<=12000
 AND btrim(coalesce((e).description,''))<>'' AND length(btrim(coalesce((c).cleaned_text,'')))>=40
 AND (c).source_hash IN(encode(sha256(convert_to('deterministic_v4::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'),
                      encode(sha256(convert_to('deterministic_v4::rss::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'))
 AND NOT coalesce((e).is_prefetch_placeholder,false)
 AND EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=(e).podcast_id AND p.language_decision='accept_hungarian')
 AND coalesce((e).entity_extraction_evidence->>'source','')<>'editorial_literary_author_v1'
 AND coalesce((e).clean_text_status,'') NOT IN('pending','error')
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=(e).id AND q.resolved_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_repair_backups b WHERE b.episode_id=(e).id AND b.rolled_back_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM existing_rss_quality_revalidation_log l WHERE l.episode_id=(e).id AND l.rolled_back_at IS NULL)
$function$;

CREATE OR REPLACE FUNCTION public.claim_person_openai_escalation_pairs(_job uuid, _limit integer)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '60s'
AS $function$
DECLARE ctrl jsonb; r record; src jsonb; hash text; got integer;
BEGIN
  SELECT value INTO ctrl FROM app_settings WHERE key = 'person_relevance_openai_batch_controls';
  IF COALESCE((ctrl->>'enabled')::boolean, false) IS NOT TRUE OR COALESCE((ctrl->>'escalation_enabled')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'escalation_disabled'; END IF;
  IF EXISTS (SELECT 1 FROM app_settings WHERE key = 'background_jobs'
    AND (value->>'enabled' = 'false' OR value->>'incident_mode' = 'true')) THEN RAISE EXCEPTION 'background_jobs_paused'; END IF;
  IF NOT EXISTS (SELECT 1 FROM person_relevance_batch_jobs WHERE id = _job AND status = 'claimed' AND tier = 'escalation') THEN
    RAISE EXCEPTION 'job_not_claimable'; END IF;
  FOR r IN
    WITH latest AS (
      SELECT DISTINCT ON (i.person_id, i.episode_id) i.id, i.person_id, i.episode_id, i.identity_risk,
        i.decision, i.final_status, i.created_at
      FROM person_relevance_batch_items i
      WHERE i.tier = 'primary' AND i.status = 'applied'
      ORDER BY i.person_id, i.episode_id, i.applied_at DESC NULLS LAST, i.created_at DESC
    ), cand AS (
      SELECT l.*, CASE WHEN l.decision->>'ai_suggested_status' = 'rejected'
          AND l.decision->>'identity_match' IN ('different_person_same_name','substring_false_positive') THEN 2 ELSE 1 END AS prio
      FROM latest l WHERE l.final_status = 'needs_review'
    )
    SELECT c.* FROM cand c
    WHERE NOT (c.identity_risk AND c.prio = 1)
      AND NOT EXISTS (SELECT 1 FROM person_relevance_batch_items e WHERE e.tier = 'escalation'
        AND e.person_id = c.person_id AND e.episode_id = c.episode_id AND e.status <> 'released')
      AND EXISTS (SELECT 1 FROM person_episode_mentions m JOIN public.episodes ep ON ep.id=m.episode_id
        JOIN public.podcasts p ON p.id=ep.podcast_id
        WHERE m.person_id = c.person_id AND m.episode_id = c.episode_id
        AND m.relevance_status = 'needs_review' AND m.validation_source = 'person_openai_batch_v1'
        AND p.language_decision = 'accept_hungarian')
      AND NOT EXISTS (SELECT 1 FROM person_episode_mentions x WHERE x.person_id = c.person_id AND x.episode_id = c.episode_id
        AND (x.relevance_status IN ('accepted','rejected','in_progress') OR COALESCE(x.validation_source,'') ~* 'manual|chatgpt|external_review'))
      -- Both reviews must read the same episode text.
      AND NOT EXISTS (SELECT 1 FROM episode_clean_text t WHERE t.episode_id = c.episode_id
        AND t.cleaner_method LIKE 'deterministic_v4%' AND COALESCE(t.updated_at, t.created_at) > c.created_at)
      AND NOT EXISTS (SELECT 1 FROM person_relevance_work w WHERE w.person_id = c.person_id AND w.episode_id = c.episode_id AND w.lease_until > now())
    ORDER BY c.prio, c.id
    LIMIT LEAST(GREATEST(COALESCE(_limit, 1), 1), 2000)
  LOOP
    IF EXISTS (SELECT 1 FROM public.person_host_rule_resolutions hr JOIN public.person_host_rules h ON h.id=hr.rule_id WHERE hr.person_id=r.person_id AND hr.episode_id=r.episode_id AND h.active) THEN CONTINUE; END IF;
    src := public.person_judge_source(r.person_id, r.episode_id);
    IF src IS NULL THEN CONTINUE; END IF;
    hash := md5(src::text);
    INSERT INTO person_relevance_work(person_id, episode_id, claim_token, lease_until, source_hash)
    VALUES (r.person_id, r.episode_id, _job, now() + interval '26 hours', hash)
    ON CONFLICT (person_id, episode_id) DO UPDATE SET claim_token = EXCLUDED.claim_token,
      lease_until = EXCLUDED.lease_until, source_hash = EXCLUDED.source_hash, updated_at = now()
    WHERE person_relevance_work.lease_until < now();
    GET DIAGNOSTICS got = ROW_COUNT;
    IF got = 1 THEN
      RETURN NEXT jsonb_build_object('person_id', r.person_id, 'episode_id', r.episode_id, 'source_hash', hash,
        'identity_risk', r.identity_risk, 'input', src, 'prior_item_id', r.id);
    END IF;
  END LOOP;
END;
$function$;

-- Durable ingestion boundary. No existing content is modified by this migration.
-- Minimal exact provider identities are added only by a separately source-reviewed purge.
CREATE TABLE IF NOT EXISTS public.foreign_show_identity_blocks_v1 (
  identity_kind text NOT NULL CHECK (identity_kind IN ('spotify_show','apple_show')),
  identity_key text NOT NULL CHECK (length(identity_key) BETWEEN 1 AND 120),
  blocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(identity_kind,identity_key)
);
ALTER TABLE public.foreign_show_identity_blocks_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.foreign_show_identity_blocks_v1 FROM PUBLIC, anon, authenticated, readonly_codex, service_role;
GRANT SELECT, INSERT, DELETE ON public.foreign_show_identity_blocks_v1 TO service_role;

CREATE OR REPLACE FUNCTION public.skip_blocked_podcast_feed_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE apple_key text;
BEGIN
  IF NEW.rss_url IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.podcast_feed_blocklist b WHERE b.rss_url_key = public.feed_url_key_v1(NEW.rss_url)
  ) THEN RETURN NULL; END IF;
  IF NEW.publisher_feed_url IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.podcast_feed_blocklist b WHERE b.rss_url_key = public.feed_url_key_v1(NEW.publisher_feed_url)
  ) THEN RETURN NULL; END IF;
  apple_key := substring(NEW.apple_url from '/id([0-9]+)(?:[/?#]|$)');
  IF EXISTS (SELECT 1 FROM public.foreign_show_identity_blocks_v1 b
      WHERE (b.identity_kind='spotify_show' AND b.identity_key=NEW.spotify_id)
         OR (b.identity_kind='apple_show' AND b.identity_key=apple_key)) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_skip_blocked_podcast_feed ON public.podcasts;
CREATE TRIGGER trg_skip_blocked_podcast_feed BEFORE INSERT OR UPDATE OF rss_url,publisher_feed_url,spotify_id,apple_url
ON public.podcasts FOR EACH ROW EXECUTE FUNCTION public.skip_blocked_podcast_feed_v1();

CREATE OR REPLACE FUNCTION public.skip_foreign_episode_ingest_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE decision text;
BEGIN
  SELECT p.language_decision INTO decision FROM public.podcasts p WHERE p.id=NEW.podcast_id FOR SHARE;
  IF NOT FOUND OR decision IN ('reject_foreign','confirmed_foreign','reject_non_hungarian') THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a_skip_foreign_episode_ingest ON public.episodes;
CREATE TRIGGER a_skip_foreign_episode_ingest BEFORE INSERT OR UPDATE OF podcast_id
ON public.episodes FOR EACH ROW EXECUTE FUNCTION public.skip_foreign_episode_ingest_v1();
REVOKE ALL ON FUNCTION public.skip_foreign_episode_ingest_v1() FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.skip_blocked_podcast_feed_v1() FROM PUBLIC, anon, authenticated, readonly_codex;

-- Only new/transitioning catalogue states require source proof. Existing accepted rows
-- are never demoted by this guard; an explicit signed-in admin review is preserved.
CREATE OR REPLACE FUNCTION public.guard_new_hungarian_accept_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ev jsonb; words numeric:=0; titles numeric:=0; corpus numeric:=0; accents numeric:=0;
BEGIN
  IF TG_OP='UPDATE' AND OLD.language_decision='accept_hungarian' THEN
    IF NEW.language_decision='accept_hungarian' THEN NEW.is_hungarian:=true; RETURN NEW; END IF;
    IF NOT (coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false)
      OR coalesce((NEW.language_evidence->'manual_correction'->>'preserve_manual_decision'='true'
          AND NEW.language_evidence->'manual_correction'->>'verified_decision'=NEW.language_decision),false)) THEN
      -- A stale automatic writer cannot undo durable acceptance.
      RETURN NULL;
    END IF;
  END IF;
  IF NEW.language_decision IS DISTINCT FROM 'accept_hungarian' THEN
    NEW.is_hungarian := false;
    RETURN NEW;
  END IF;
  ev:=coalesce(NEW.language_evidence,'{}'::jsonb);
  IF ev->'manual_correction'->>'preserve_manual_decision'='true' AND ev->'manual_correction'->>'verified_decision'='accept_hungarian' THEN NEW.is_hungarian:=true; RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND auth.uid() IS NOT NULL AND public.has_role(auth.uid(),'admin'::public.app_role) THEN
    NEW.language_evidence:=ev||jsonb_build_object('manual_correction',jsonb_build_object('preserve_manual_decision',true,'verified_decision','accept_hungarian','source','signed_in_admin_review'));
    NEW.is_hungarian:=true;
    RETURN NEW;
  END IF;
  IF ev->>'hu_words_count' ~ '^[0-9]+(\.[0-9]+)?$' THEN words:=(ev->>'hu_words_count')::numeric; END IF;
  IF ev->>'episode_titles_count' ~ '^[0-9]+(\.[0-9]+)?$' THEN titles:=(ev->>'episode_titles_count')::numeric; END IF;
  IF ev->>'corpus_length' ~ '^[0-9]+(\.[0-9]+)?$' THEN corpus:=(ev->>'corpus_length')::numeric; END IF;
  IF ev->>'hu_accent_ratio' ~ '^[0-9]+(\.[0-9]+)?$' THEN accents:=(ev->>'hu_accent_ratio')::numeric; END IF;
  IF (titles>=3 AND (words>=3 OR accents>0.02)) OR (words>=3 AND corpus>=200)
     OR (ev->'ai'->>'lang'='hu' AND ev->'ai'->>'content_proof'='true') THEN
    NEW.is_hungarian:=true;
    RETURN NEW;
  END IF;
  NEW.language_decision:='review_uncertain';
  NEW.is_hungarian:=false;
  NEW.language_rejection_reason:='insufficient_hungarian_content';
  RETURN NEW;
END $$;
CREATE TRIGGER a_guard_new_hungarian_accept BEFORE INSERT OR UPDATE OF language_decision,is_hungarian
ON public.podcasts FOR EACH ROW EXECUTE FUNCTION public.guard_new_hungarian_accept_v1();
REVOKE ALL ON FUNCTION public.guard_new_hungarian_accept_v1() FROM PUBLIC, anon, authenticated, readonly_codex;



DO $post$
DECLARE res jsonb:='{}'; fails text[]:='{}'; s0 jsonb; s1 jsonb; n int; t0 timestamptz:=clock_timestamp();
 acc uuid; unc uuid; unc2 uuid; rej1 uuid; rej2 uuid; rej3 uuid; ep_src uuid; ep_r1 uuid; ep_r2 uuid; ep_r3 uuid; ep_u2 uuid; ep_new uuid; sib uuid;
 r record; q text; role_ text; bl text; host text; d text; h boolean; rr text; kk text; exp uuid[]; got uuid[]; ok int:=0; o jsonb; man jsonb;
BEGIN
 s0 := (SELECT v FROM rh14 WHERE k='snap'); s1 := pg_temp.rh_snap();
 FOR kk IN SELECT jsonb_object_keys(s0) LOOP
   IF s0->kk IS DISTINCT FROM s1->kk THEN fails := fails || ('snapshot changed: '||kk); END IF;
 END LOOP;
 res := res || jsonb_build_object('fn4',s1->'fn4','podn',s1->'podn','rss_before',(SELECT v FROM rh14 WHERE k='rss'),'rss_after',pg_temp.rh_rss());
 FOR r IN SELECT p.oid, p.proname, p.oid::regprocedure::text nm, coalesce(p.proacl::text,'NULL') a FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('claim_ai_jobs','claim_ai_jobs_by_kind','existing_rss_backfill_candidate_v1','claim_person_openai_escalation_pairs','skip_blocked_podcast_feed_v1','skip_foreign_episode_ingest_v1','guard_new_hungarian_accept_v1') LOOP
   IF r.a='NULL' OR r.a ~ '[{,]=X' OR has_function_privilege('anon',r.oid,'EXECUTE') OR has_function_privilege('authenticated',r.oid,'EXECUTE') OR NOT has_function_privilege('service_role',r.oid,'EXECUTE') THEN fails := fails || ('fn acl: '||r.nm||' '||r.a); END IF;
   IF r.proname LIKE '%\_v1' AND r.proname NOT LIKE 'existing%' AND has_function_privilege('readonly_codex',r.oid,'EXECUTE') THEN fails := fails || ('readonly exec: '||r.nm); END IF;
   res := res || jsonb_build_object('acl_'||r.proname, r.a||' md5='||(SELECT md5(prosrc) FROM pg_proc WHERE oid=r.oid));
 END LOOP;
 res := res || jsonb_build_object('tbl_priv',(SELECT jsonb_object_agg(ro, coalesce((SELECT string_agg(pr,',') FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) pr WHERE has_table_privilege(ro,'public.foreign_show_identity_blocks_v1',pr)),'')) FROM unnest(ARRAY['anon','authenticated','readonly_codex','service_role']) ro),
   'tbl_rls',(SELECT relrowsecurity FROM pg_class WHERE oid='public.foreign_show_identity_blocks_v1'::regclass),
   'tbl_acl',(SELECT relacl::text FROM pg_class WHERE oid='public.foreign_show_identity_blocks_v1'::regclass),
   'triggers',(SELECT jsonb_agg(pg_get_triggerdef(t.oid) ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgname IN ('trg_skip_blocked_podcast_feed','a_skip_foreign_episode_ingest','a_guard_new_hungarian_accept')),
   'before_update_chain_podcasts',(SELECT string_agg(t.tgname,',' ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid='public.podcasts'::regclass AND NOT t.tgisinternal),
   'before_chain_episodes',(SELECT string_agg(t.tgname,',' ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid='public.episodes'::regclass AND NOT t.tgisinternal));
 IF res->'tbl_priv'->>'anon'<>'' OR res->'tbl_priv'->>'authenticated'<>'' OR res->'tbl_priv'->>'readonly_codex'<>'' OR res->'tbl_priv'->>'service_role'<>'SELECT,INSERT,DELETE' THEN fails := fails || 'table privileges'::text; END IF;
 IF (res->'rss_after'->>'nonacc')::int<>0 OR res->'rss_after'->'acc500' IS DISTINCT FROM res->'rss_before'->'acc500' THEN fails := fails || 'rss candidate guard'::text; END IF;

 -- a) accepted show with a non-HU feed label stays accepted under automatic writes
 SELECT id INTO acc FROM public.podcasts p WHERE language_decision='accept_hungarian' AND coalesce(language,'') NOT ILIKE 'hu%' AND NOT coalesce(language_evidence ? 'manual_correction',false) AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p.id) ORDER BY id LIMIT 1;
 UPDATE public.podcasts SET language_decision='reject_foreign', is_hungarian=false WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 SELECT language_decision,is_hungarian INTO d,h FROM public.podcasts WHERE id=acc;
 IF n<>0 OR d<>'accept_hungarian' OR NOT h THEN fails := fails || 'a1 auto reject not blocked'::text; ELSE ok:=ok+1; END IF;
 UPDATE public.podcasts SET language_decision='review_uncertain' WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>0 THEN fails := fails || 'a2 auto uncertain not blocked'::text; ELSE ok:=ok+1; END IF;
 UPDATE public.podcasts SET language_decision=NULL WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>0 THEN fails := fails || 'a2b auto null not blocked'::text; ELSE ok:=ok+1; END IF;
 UPDATE public.podcasts SET is_hungarian=false WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 SELECT language_decision,is_hungarian INTO d,h FROM public.podcasts WHERE id=acc;
 IF d<>'accept_hungarian' OR NOT h THEN fails := fails || 'a3 flag flip'::text; ELSE ok:=ok+1; END IF;
 UPDATE public.podcasts SET language='en-US', last_fetched_at=now() WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 SELECT language_decision,is_hungarian INTO d,h FROM public.podcasts WHERE id=acc;
 IF n<>1 OR d<>'accept_hungarian' OR NOT h THEN fails := fails || 'a4 label write'::text; ELSE ok:=ok+1; END IF;
 -- spoofed marker (verified_decision does not match) is refused
 UPDATE public.podcasts SET language_decision='reject_foreign', language_evidence=coalesce(language_evidence,'{}')||'{"manual_correction":{"preserve_manual_decision":true,"verified_decision":"accept_hungarian"}}' WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>0 THEN fails := fails || 'a5 mismatched marker accepted'::text; ELSE ok:=ok+1; END IF;
 -- b) explicit manual decision
 UPDATE public.podcasts SET language_decision='reject_foreign', language_evidence=coalesce(language_evidence,'{}')||'{"manual_correction":{"preserve_manual_decision":true,"verified_decision":"reject_foreign"}}' WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 SELECT language_decision,is_hungarian INTO d,h FROM public.podcasts WHERE id=acc;
 IF n<>1 OR d<>'reject_foreign' OR h THEN fails := fails || 'b1 manual reject'::text; ELSE ok:=ok+1; END IF;
 UPDATE public.podcasts SET language_decision='accept_hungarian', is_hungarian=false, language_evidence=coalesce(language_evidence,'{}')||'{"manual_correction":{"preserve_manual_decision":true,"verified_decision":"accept_hungarian"}}' WHERE id=acc; GET DIAGNOSTICS n=ROW_COUNT;
 SELECT language_decision,is_hungarian INTO d,h FROM public.podcasts WHERE id=acc;
 IF n<>1 OR d<>'accept_hungarian' OR NOT h THEN fails := fails || 'b2 manual accept false->true'::text; ELSE ok:=ok+1; END IF;

 -- c) uncertain show: metadata never accepts, content does
 SELECT id INTO unc FROM public.podcasts p WHERE language_decision='review_uncertain' AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p.id) ORDER BY id LIMIT 1;
 SELECT id INTO unc2 FROM public.podcasts p WHERE language_decision='review_uncertain' AND id<>unc AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p.id) ORDER BY id LIMIT 1;
 FOR r IN SELECT * FROM (VALUES ('c1','{"rss_lang":"hu","hu_domain":"x.hu"}'::jsonb,false),('c2','{"ai":{"lang":"hu"}}',false),('c3','{"hu_words_count":2,"episode_titles_count":12}',false),('c4','{"hu_words_count":9,"corpus_length":150}',false),('c5','{"ai":{"lang":"hu","content_proof":true}}',true)) v(tag,ev,want) LOOP
   UPDATE public.podcasts SET language_decision='accept_hungarian', is_hungarian=true, language_evidence=r.ev WHERE id=unc;
   SELECT language_decision,is_hungarian,language_rejection_reason INTO d,h,rr FROM public.podcasts WHERE id=unc;
   IF (d='accept_hungarian' AND h) IS DISTINCT FROM r.want OR (NOT r.want AND (d<>'review_uncertain' OR rr<>'insufficient_hungarian_content')) THEN fails := fails || (r.tag||' got '||d||'/'||h); ELSE ok:=ok+1; END IF;
   IF r.want THEN UPDATE public.podcasts SET language_decision='review_uncertain' WHERE id=unc; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN fails := fails || 'c6 new accept not durable'::text; ELSE ok:=ok+1; END IF; END IF;
 END LOOP;

 -- d) new rows
 FOR r IN SELECT * FROM (VALUES ('d1','{"language_decision":"accept_hungarian","is_hungarian":true,"language_evidence":{"rss_lang":"hu"}}'::jsonb,'review_uncertain',false),
   ('d2','{"language_decision":"accept_hungarian","is_hungarian":true,"language_evidence":{"hu_words_count":5,"episode_titles_count":3}}','accept_hungarian',true),
   ('d3','{"language_decision":null,"is_hungarian":true,"language_evidence":{}}',NULL,false),
   ('d4','{"language_decision":"accept_hungarian","is_hungarian":false,"language_evidence":{"manual_correction":{"preserve_manual_decision":true,"verified_decision":"accept_hungarian"}}}','accept_hungarian',true),
   ('d5','{"language_decision":"review_uncertain","is_hungarian":true,"language_evidence":{}}','review_uncertain',false)) v(tag,ov,wd,wh) LOOP
   o := pg_temp.rh_pb(r.tag)||r.ov; n := pg_temp.rh_new('podcasts',acc,o);
   SELECT language_decision,is_hungarian INTO d,h FROM public.podcasts WHERE id=(o->>'id')::uuid;
   IF n<>1 OR d IS DISTINCT FROM r.wd OR h IS DISTINCT FROM r.wh THEN fails := fails || (r.tag||' got '||coalesce(d,'NULL')||'/'||coalesce(h::text,'?')||' n='||n); ELSE ok:=ok+1; END IF;
 END LOOP;

 -- e) rejected shows (all three persisted aliases) take no episodes
 SELECT (array_agg(id ORDER BY id))[1],(array_agg(id ORDER BY id))[2],(array_agg(id ORDER BY id))[3] INTO rej1,rej2,rej3 FROM public.podcasts p WHERE language_decision='reject_foreign' AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p.id);
 UPDATE public.podcasts SET language_decision='confirmed_foreign' WHERE id=rej2; UPDATE public.podcasts SET language_decision='reject_non_hungarian' WHERE id=rej3;
 SELECT id INTO ep_src FROM public.episodes WHERE podcast_id=acc ORDER BY id LIMIT 1;
 SELECT id INTO ep_r1 FROM public.episodes WHERE podcast_id=rej1 ORDER BY id LIMIT 1; SELECT id INTO ep_r2 FROM public.episodes WHERE podcast_id=rej2 ORDER BY id LIMIT 1;
 SELECT id INTO ep_r3 FROM public.episodes WHERE podcast_id=rej3 ORDER BY id LIMIT 1; SELECT id INTO ep_u2 FROM public.episodes WHERE podcast_id=unc2 ORDER BY id LIMIT 1;
 ep_new := gen_random_uuid();
 FOR r IN SELECT * FROM (VALUES ('e1 reject_foreign',rej1,gen_random_uuid(),0),('e2 confirmed_foreign',rej2,gen_random_uuid(),0),('e3 reject_non_hungarian',rej3,gen_random_uuid(),0),('e4 missing show',gen_random_uuid(),gen_random_uuid(),0),('e5 uncertain',unc2,gen_random_uuid(),1),('e6 accepted',acc,ep_new,1)) v(tag,pid,eid,want) LOOP
   BEGIN
     n := pg_temp.rh_new('episodes',ep_src,jsonb_build_object('id',r.eid,'podcast_id',r.pid,'slug','rh14-'||left(r.eid::text,8),'guid','rh14-'||r.eid::text));
     IF n<>r.want THEN fails := fails || (r.tag||' n='||n); ELSE ok:=ok+1; END IF;
   EXCEPTION WHEN OTHERS THEN fails := fails || (r.tag||' '||SQLSTATE||' '||SQLERRM); END;
 END LOOP;
 BEGIN n := pg_temp.rh_new('episodes',ep_r1,'{}'); IF n<>0 THEN fails := fails || 'e7 upsert n'::text; ELSE ok:=ok+1; END IF;
 EXCEPTION WHEN OTHERS THEN fails := fails || ('e7 '||SQLSTATE||' '||SQLERRM); END;
 UPDATE public.episodes SET podcast_id=rej1 WHERE id=ep_new; GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>0 THEN fails := fails || 'e8 move into rejected show'::text; ELSE ok:=ok+1; END IF;
 UPDATE public.episodes SET updated_at=updated_at WHERE id=ep_r1; GET DIAGNOSTICS n=ROW_COUNT;
 res := res || jsonb_build_object('e9_plain_update_of_existing_rejected_episode_rows',n,'epn_nonacc_now',(SELECT count(*) FROM public.episodes e WHERE e.podcast_id IN (SELECT id FROM public.podcasts WHERE language_decision IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))));

 -- f) queue admission
 FOR kk IN SELECT unnest(ARRAY['rh14_probe','rh14_probe2']) LOOP
   INSERT INTO public.ai_enrichment_jobs(kind,target_type,target_id,priority,input_hash)
   SELECT kk,v.tt,v.tid,2147480000,'rh14' FROM (VALUES ('episode',ep_r1),('episode',ep_r2),('episode',ep_r3),('episode',ep_src),('episode',ep_u2),('episode',gen_random_uuid()),('podcast',rej1),('podcast',rej2),('podcast',rej3),('podcast',acc),('podcast',unc2),('podcast',gen_random_uuid()),('other',acc)) v(tt,tid);
 END LOOP;
 exp := ARRAY(SELECT x FROM unnest(ARRAY[ep_src,ep_u2,acc,unc2,acc]) x ORDER BY x);
 got := ARRAY(SELECT j.target_id FROM public.claim_ai_jobs_by_kind('rh14_probe',50,60) j ORDER BY j.target_id);
 IF got IS DISTINCT FROM exp THEN fails := fails || ('f1 by_kind claimed '||coalesce(array_length(got,1),0)); ELSE ok:=ok+1; END IF;
 SELECT count(*) FILTER (WHERE j.kind='rh14_probe2'), count(*) INTO n, d FROM public.claim_ai_jobs(5,60) j;
 IF n<>5 OR d<>'5' THEN fails := fails || ('f2 generic claimed '||n||'/'||d); ELSE ok:=ok+1; END IF;
 IF EXISTS(SELECT 1 FROM public.ai_enrichment_jobs WHERE kind LIKE 'rh14_probe%' AND status='processing' AND target_id IN (ep_r1,ep_r2,ep_r3,rej1,rej2,rej3)) THEN fails := fails || 'f3 rejected parent claimed'::text; ELSE ok:=ok+1; END IF;

 -- g) blocked identities
 SELECT rss_url INTO bl FROM public.podcast_feed_blocklist b WHERE public.feed_url_key_v1(b.rss_url)=b.rss_url_key AND rss_url ~ '^https?://[^/]+/.+' AND NOT EXISTS(SELECT 1 FROM public.podcasts p WHERE p.rss_url=b.rss_url) ORDER BY rss_url_key LIMIT 1;
 host := substring(bl from '^https?://[^/]+'); sib := gen_random_uuid();
 INSERT INTO public.foreign_show_identity_blocks_v1(identity_kind,identity_key) VALUES('spotify_show','rh14spotX'),('apple_show','999000111');
 FOR r IN SELECT * FROM (VALUES ('g1 blocked feed',jsonb_build_object('rss_url',bl),0),('g2 blocked publisher feed',jsonb_build_object('publisher_feed_url',bl),0),
   ('g3 blocked spotify',jsonb_build_object('spotify_id','rh14spotX'),0),('g4 blocked apple',jsonb_build_object('apple_url','https://podcasts.apple.com/hu/podcast/x/id999000111?uo=4'),0),
   ('g5 blocked apple bare',jsonb_build_object('apple_url','https://podcasts.apple.com/us/podcast/id999000111'),0),
   ('g6 longer apple id',jsonb_build_object('apple_url','https://podcasts.apple.com/hu/podcast/x/id9990001119'),1),('g7 other spotify',jsonb_build_object('spotify_id','rh14spotXY'),1),
   ('g8 same-domain sibling',jsonb_build_object('id',sib,'rss_url',host||'/rh14-sibling-hu.xml','language_decision','accept_hungarian','is_hungarian',true,'language_evidence','{"hu_words_count":5,"episode_titles_count":3}'::jsonb),1)) v(tag,ov,want) LOOP
   BEGIN
     n := pg_temp.rh_new('podcasts',acc,pg_temp.rh_pb(left(r.tag,2))||r.ov);
     IF n<>r.want THEN fails := fails || (r.tag||' n='||n); ELSE ok:=ok+1; END IF;
   EXCEPTION WHEN OTHERS THEN fails := fails || (r.tag||' '||SQLSTATE||' '||SQLERRM); END;
 END LOOP;
 SELECT language_decision INTO d FROM public.podcasts WHERE id=sib;
 IF d IS DISTINCT FROM 'accept_hungarian' THEN fails := fails || 'g8 sibling not accepted'::text; END IF;
 UPDATE public.podcasts SET spotify_id='rh14spotX' WHERE id=sib; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN fails := fails || 'g9 update to blocked spotify'::text; ELSE ok:=ok+1; END IF;
 UPDATE public.podcasts SET rss_url=bl WHERE id=sib; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN fails := fails || 'g10 update to blocked feed'::text; ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('existing_shows_on_blocked_feed',(SELECT count(*) FROM public.podcasts p WHERE EXISTS(SELECT 1 FROM public.podcast_feed_blocklist b WHERE b.rss_url_key=public.feed_url_key_v1(p.rss_url))),
   'existing_accepted_on_blocked_feed',(SELECT count(*) FROM public.podcasts p WHERE p.language_decision='accept_hungarian' AND EXISTS(SELECT 1 FROM public.podcast_feed_blocklist b WHERE b.rss_url_key IN (public.feed_url_key_v1(p.rss_url),public.feed_url_key_v1(p.publisher_feed_url)))));

 -- h) real role execution
 n := 0;
 FOREACH role_ IN ARRAY ARRAY['anon','authenticated','readonly_codex'] LOOP
   FOREACH q IN ARRAY ARRAY['SELECT count(*) FROM public.foreign_show_identity_blocks_v1',$$INSERT INTO public.foreign_show_identity_blocks_v1(identity_kind,identity_key) VALUES('apple_show','1')$$,$$DELETE FROM public.foreign_show_identity_blocks_v1 WHERE identity_key='x'$$,$$UPDATE public.foreign_show_identity_blocks_v1 SET blocked_at=now()$$,'SELECT public.skip_foreign_episode_ingest_v1()','SELECT public.skip_blocked_podcast_feed_v1()','SELECT public.guard_new_hungarian_accept_v1()','SELECT count(*) FROM public.claim_ai_jobs(0,1)',$$SELECT count(*) FROM public.claim_ai_jobs_by_kind('x',0,1)$$,$$SELECT count(*) FROM public.claim_person_openai_escalation_pairs(gen_random_uuid(),1)$$] LOOP
     CONTINUE WHEN role_='readonly_codex' AND q LIKE '%claim_%';
     BEGIN
       EXECUTE format('SET LOCAL ROLE %I',role_); EXECUTE q; RESET ROLE;
       fails := fails || ('h not denied: '||role_||' '||q);
     EXCEPTION WHEN insufficient_privilege THEN RESET ROLE; n:=n+1;
       WHEN OTHERS THEN RESET ROLE; fails := fails || ('h '||role_||' '||SQLSTATE||' '||left(q,60)); END;
   END LOOP;
 END LOOP;
 res := res || jsonb_build_object('role_denials_42501',n);
 BEGIN
   SET LOCAL ROLE service_role;
   PERFORM count(*) FROM public.foreign_show_identity_blocks_v1;
   INSERT INTO public.foreign_show_identity_blocks_v1(identity_kind,identity_key) VALUES('apple_show','rh14svc');
   DELETE FROM public.foreign_show_identity_blocks_v1 WHERE identity_key='rh14svc';
   RESET ROLE; ok:=ok+1;
 EXCEPTION WHEN OTHERS THEN RESET ROLE; fails := fails || ('h service '||SQLSTATE||' '||SQLERRM); END;
 BEGIN
   SET LOCAL ROLE service_role; UPDATE public.foreign_show_identity_blocks_v1 SET blocked_at=now(); RESET ROLE; fails := fails || 'h service update allowed'::text;
 EXCEPTION WHEN insufficient_privilege THEN RESET ROLE; ok:=ok+1; END;

 RAISE EXCEPTION 'ROLLED_BACK_REHEARSAL_R1 fails=% ok=% ms=% res=%', to_jsonb(fails), ok, round(extract(epoch from clock_timestamp()-t0)*1000), res;
END $post$;
