-- Fixed source-reviewed category cohort; no effect until scoped control authorizes.
CREATE TABLE wave2_audit_private.show_category_15_log (
 show_id uuid PRIMARY KEY REFERENCES public.podcasts(id),
 before_fields jsonb NOT NULL,after_fields jsonb NOT NULL,source_fingerprint text NOT NULL,result_sha text NOT NULL,
 approval_ref text NOT NULL,manifest_sha text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now(),
 rolled_back_at timestamptz,rollback_ref text
);
ALTER TABLE wave2_audit_private.show_category_15_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wave2_audit_private.show_category_15_log FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT SELECT,INSERT,UPDATE ON wave2_audit_private.show_category_15_log TO service_role;
CREATE FUNCTION public.wave2_show_category_manifest_v1()
RETURNS TABLE(id uuid,old_category text,new_category text,fingerprint text,result_sha text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$ VALUES
 ('262079e0-8b7a-49de-98e6-1f21b79c35e5'::uuid,'Society & Culture','Music','0d1c3ec7bd24e62753d2e109ff293199cc89c59c5b145b3dd1fc880ad74fc9a3','cd4361608635367fdc49e723d0126e978ab39b754d8409e60133f5c0ab867145'),
 ('2db231a9-860c-48d7-9a2e-e7cd2a925944'::uuid,'Technology','History','d7dfd46c31b998b8712f579d95ed47e4c97930b0e6fc29639e2c2252df13f36f','11eaa70a9b8699bb788a90c8364502c1a9746e11e7db9088267bf7bd48df9b67'),
 ('4b0ea29e-9e7f-4926-aa87-4f676e83ae38'::uuid,'Film, TV & Pop Culture','Music','d6665619e22651c123a7ce385fc6bc19ed4fb7c869776a6f1fa50ad98aa83b66','b0925b6ed21ae859c202b377ba5208f1719644b5d125ba86dec6ceb5d225bd9a'),
 ('505c069b-240e-4ad1-ac5d-95f49da1d2fa'::uuid,'News & Politics','Food','8649959023d1d18f1e3610392e04b31d126bd0c062f9e5a8d001cf266fd67ef9','41abb12280df63be9bde8c5152935eb5c73a0162a0bf48f17bfe0b8b378104a2'),
 ('6679e53b-5bc5-4de1-92df-0adefd9d7756'::uuid,'Society & Culture','Kids & Family','43833afba5a1df39f9102d391751b21ea2d13e4ab3fbcf3388ce1a8625745f8b','dfa0b55033b076a8ec869d0ecdfa446717ea7bde5d27c62d2fecc03ff6391dd9'),
 ('71b2778d-7755-4270-8441-9a349ebf4b00'::uuid,'Society & Culture','News & Politics','59eef25ed3309ab6923053126bf17445f0f62e1affd5c8bfd3dd0db902f7b7e1','eccbf9c98b90384f961d0c07519a02dc08c2f2d219700737b7b7ac65eeb348d6'),
 ('72963dc0-cc92-4be2-9c7e-13481472dab6'::uuid,'Society & Culture','Self-Improvement','7e9a632f1ad405c0c9cc21bd1a39ea17417c7492707f6af2bd7b7ee659667514','dcf96d9938d6b7c6942c9801ba462c0d0a19ddaffcd480932da400f9f9784588'),
 ('c9c424f9-7789-498a-95c0-df22b7ef6eeb'::uuid,'News & Politics','Religion & Spirituality','56f9b9223ddc9ba33ba82f2abac5e89a68567d0d12e4d1312400c2dc664a6e79','aa54455c46834196f5a6262a676baa03350e28b279f47d85e11ef5304dbc63d4'),
 ('ccf848d8-3ad4-4ffe-af12-8d0c4e3e66a2'::uuid,'Self-Improvement','Religion & Spirituality','db5c394e09271ac90589eaa5b8b3cf061241ae12a24985528afcf5fe1595331a','7777da4eb120a5e362f03c8531f1f9a4c95b817b53e1e58c3d87bbebdc0233bb'),
 ('d6def681-81f9-4067-8cc1-db3fdf12c73d'::uuid,'Arts','Music','5c7fe438aa39c140d17bc4125ff6811be14a1e0c8633cde3f14a9960b3f1bb76','e0ab3d568be1c943c3d1e97030762436f4c049a894796404b09ae0ecb6ec7081'),
 ('d79813e8-4b45-47b7-a8d3-968f8ac56e21'::uuid,'Society & Culture','News & Politics','48a3da03e6cb6df89ebfaba45bed6f63be0b38bf886cf5f8cab22975052be7ff','abd83c6ce54d0701168905e4307d6ccf3c2c2a6977e27eb19a437bd2375813cc'),
 ('deb3c6d1-9c60-45d8-82ab-cbdbdcfc36ae'::uuid,'Society & Culture','Film, TV & Pop Culture','969640dea106a56ed418558d6a723276df89d72c0ee834f6c90db6ce4c9f3a11','f557d92e582ee707ac40404a92408b9425e2f2aafcc368887fdcc15e3b7abc74'),
 ('e5f4070f-d58b-4d63-82b3-0adb16617e22'::uuid,'Comedy','Sports','ae401315bc45c8608e78b2d41fe5836af79b8307c09814b29bcd0a161f6536ed','d6a5f6850157ccd428fd3ab548bd6d8f864dbe83d464133b16cfdaf97b6b2d37'),
 ('f7b55c97-5f8c-4f7b-96af-674c77fb3eea'::uuid,'Self-Improvement','Film, TV & Pop Culture','824d1b006f4db595eaae64f66668f09529e977d1e5de4e99c92ee890d429b1a2','aadcfd07b06cdf304e637a83a48e41cf9727833936883726a6da427e806dd967'),
 ('f8febb5b-caec-4bfb-8d10-265aa16eda9c'::uuid,'Society & Culture','Sports','812c7338593e5dbc1f1a5bc59d242550261c7e963c367bf5c653fb88f5fd8912','a399a2ca2ae8699feae47cf5f8ba06b3b6d9c3ce5455f31656ca902aedd70bc9')
$$;
REVOKE ALL ON FUNCTION public.wave2_show_category_manifest_v1() FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_show_category_manifest_v1() TO service_role;
CREATE FUNCTION public.wave2_show_category_digest_v1() RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY m.id)::text,'UTF8')),'hex') FROM public.wave2_show_category_manifest_v1() m
$$;
REVOKE ALL ON FUNCTION public.wave2_show_category_digest_v1() FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_show_category_digest_v1() TO service_role;
-- Refresh the dependent episode search columns after a category edit. No episode content,
-- relationship, source, proposal, or derivation-state change is permitted.
CREATE FUNCTION public.wave2_refresh_show_category_episode_search_v1(p_show uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE before_hash text;after_hash text;before_n integer;after_n integer;changed_n integer;expected_n integer;pt text;pc text;
BEGIN
 SELECT coalesce(display_title,title,''),coalesce(category,'') INTO pt,pc FROM public.podcasts WHERE id=p_show;
 IF NOT FOUND THEN RAISE EXCEPTION 'show_missing_search_refresh'; END IF;
 PERFORM 1 FROM public.episodes e WHERE e.podcast_id=p_show ORDER BY e.id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p_show AND public.episode_ingest_excluded_v1(to_jsonb(e))) THEN RAISE EXCEPTION 'excluded_episode_search_refresh'; END IF;
 SELECT count(*)::integer,md5(string_agg(md5((to_jsonb(e)-ARRAY['search_text','search_tsv','updated_at'])::text),'|' ORDER BY e.id))
 INTO before_n,before_hash FROM public.episodes e WHERE e.podcast_id=p_show;
 WITH expected AS MATERIALIZED (
 SELECT e.id,lower(public.unaccent(coalesce(e.display_title,e.title,'')||' '||coalesce(e.ai_summary,'')||' '||coalesce(e.summary,'')||' '||
 coalesce(array_to_string(e.topics,' '),'')||' '||coalesce(array_to_string(e.people,' '),'')||' '||coalesce(array_to_string(e.companies,' '),'')||' '||
 coalesce(array_to_string(e.ingredients,' '),'')||' '||coalesce(array_to_string(e.tickers,' '),'')||' '||pt||' '||pc)) st
 FROM public.episodes e WHERE e.podcast_id=p_show
 ), changed AS (
 UPDATE public.episodes e SET search_text=x.st,search_tsv=to_tsvector('simple',x.st) FROM expected x
 WHERE e.id=x.id AND (e.search_text IS DISTINCT FROM x.st OR e.search_tsv IS DISTINCT FROM to_tsvector('simple',x.st))
 RETURNING e.id
 ) SELECT count(*)::integer INTO changed_n FROM changed;
 SELECT count(*)::integer,md5(string_agg(md5((to_jsonb(e)-ARRAY['search_text','search_tsv','updated_at'])::text),'|' ORDER BY e.id))
 INTO after_n,after_hash FROM public.episodes e WHERE e.podcast_id=p_show;
 IF after_n<>before_n OR after_hash IS DISTINCT FROM before_hash THEN RAISE EXCEPTION 'episode_search_non_derived_change:%',p_show; END IF;
 SELECT count(*)::integer INTO expected_n FROM public.episodes e WHERE e.podcast_id=p_show AND
 (e.search_text IS DISTINCT FROM lower(public.unaccent(coalesce(e.display_title,e.title,'')||' '||coalesce(e.ai_summary,'')||' '||coalesce(e.summary,'')||' '||
 coalesce(array_to_string(e.topics,' '),'')||' '||coalesce(array_to_string(e.people,' '),'')||' '||coalesce(array_to_string(e.companies,' '),'')||' '||
 coalesce(array_to_string(e.ingredients,' '),'')||' '||coalesce(array_to_string(e.tickers,' '),'')||' '||pt||' '||pc))
 OR e.search_tsv IS DISTINCT FROM to_tsvector('simple',e.search_text));
 IF expected_n<>0 THEN RAISE EXCEPTION 'episode_search_refresh_incomplete:%',p_show; END IF;
 RETURN changed_n;
END $$;
REVOKE ALL ON FUNCTION public.wave2_refresh_show_category_episode_search_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_refresh_show_category_episode_search_v1(uuid) TO service_role;

CREATE FUNCTION public.wave2_apply_show_category_15_v1(p_approval text,p_dry_run boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE m record;p podcasts;a podcasts;i rss_wave2_items;ctl jsonb;before_fields jsonb;after_fields jsonb;expected_search text;digest text;n integer:=0;
BEGIN
 IF p_dry_run IS NULL THEN RAISE EXCEPTION 'invalid_dry_run'; END IF;
 digest:=public.wave2_show_category_digest_v1();
 SELECT value INTO ctl FROM public.app_settings WHERE key='rss_wave2_show_category_15_controls' FOR SHARE;
 IF NOT p_dry_run AND (ctl->>'enabled' IS DISTINCT FROM 'true' OR ctl->>'scope' IS DISTINCT FROM 'wave2_show_category_15_v1' OR ctl->>'manifest_sha' IS DISTINCT FROM digest OR nullif(btrim(p_approval),'') IS NULL OR ctl->>'approval_ref' IS DISTINCT FROM p_approval OR coalesce((ctl->>'expires_at')::timestamptz,'-infinity')<=now() OR coalesce((ctl->>'expires_at')::timestamptz,'infinity')>now()+interval '15 minutes') THEN RAISE EXCEPTION 'apply_not_authorized'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('wave2_show_category_15_v1'));
 IF (SELECT count(*) FROM wave2_audit_private.show_category_15_log WHERE manifest_sha=digest)=15 THEN RETURN jsonb_build_object('outcome','already_processed','count',15,'manifest_sha',digest); END IF;
 IF EXISTS(SELECT 1 FROM wave2_audit_private.show_category_15_log l JOIN public.wave2_show_category_manifest_v1() mm ON mm.id=l.show_id) THEN RAISE EXCEPTION 'partial_or_overlapping_history'; END IF;
 FOR m IN SELECT * FROM public.wave2_show_category_manifest_v1() ORDER BY id LOOP
  SELECT * INTO p FROM public.podcasts WHERE id=m.id FOR UPDATE;
  IF NOT FOUND OR p.language_decision IS DISTINCT FROM 'accept_hungarian' OR p.rss_status IS DISTINCT FROM 'active' OR p.ai_category_needs_review IS DISTINCT FROM true OR p.category IS DISTINCT FROM m.old_category OR coalesce(p.ai_category_model,'') NOT LIKE 'google/gemini-%' THEN RAISE EXCEPTION 'show_changed:%',m.id; END IF;
  SELECT * INTO i FROM public.rss_wave2_items WHERE lane='show' AND target_id=m.id FOR SHARE;
  IF NOT FOUND OR i.status IS DISTINCT FROM 'proposed' OR i.fingerprint IS DISTINCT FROM m.fingerprint OR i.snapshot IS DISTINCT FROM public.rss_wave2_input_v1('show',m.id) OR encode(sha256(convert_to(i.result::text,'UTF8')),'hex') IS DISTINCT FROM m.result_sha OR NOT EXISTS(SELECT 1 FROM public.rss_wave2_jobs j WHERE j.id=i.job_id AND j.status='ingested') OR jsonb_array_length(i.result->'corrections')<>1 OR i.result->'corrections'->0->>'field' IS DISTINCT FROM 'category' OR i.result->'corrections'->0->>'action' IS DISTINCT FROM 'replace' OR i.result->'corrections'->0->>'old_value' IS DISTINCT FROM m.old_category OR i.result->'corrections'->0->>'replacement' IS DISTINCT FROM m.new_category THEN RAISE EXCEPTION 'source_or_proposal_changed:%',m.id; END IF;
  IF EXISTS(SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.target_type='podcast' AND j.target_id=m.id AND j.status NOT IN('done','failed')) THEN RAISE EXCEPTION 'other_work_pending:%',m.id; END IF;
  IF NOT p_dry_run THEN
   before_fields:=jsonb_build_object('category',p.category,'ai_category_model',p.ai_category_model,'ai_category_at',p.ai_category_at,'ai_category_needs_review',p.ai_category_needs_review);
   UPDATE public.podcasts SET category=m.new_category,ai_category_model='gpt-6.2-sol:source_review',ai_category_at=now(),ai_category_needs_review=false WHERE id=m.id;
   SELECT * INTO a FROM public.podcasts WHERE id=m.id;
   expected_search:=lower(public.unaccent(coalesce(a.display_title,a.title,'')||' '||coalesce(a.seo_description,'')||' '||coalesce(a.summary,'')||' '||coalesce(a.category,'')));
   IF a.category IS DISTINCT FROM m.new_category OR a.ai_category_needs_review IS DISTINCT FROM false OR a.ai_category_model IS DISTINCT FROM 'gpt-6.2-sol:source_review'
    OR a.search_text IS DISTINCT FROM expected_search OR a.search_tsv IS DISTINCT FROM to_tsvector('simple',expected_search)
    OR (to_jsonb(a)-ARRAY['category','ai_category_model','ai_category_at','ai_category_needs_review','updated_at','search_text','search_tsv']) IS DISTINCT FROM (to_jsonb(p)-ARRAY['category','ai_category_model','ai_category_at','ai_category_needs_review','updated_at','search_text','search_tsv']) THEN RAISE EXCEPTION 'unexpected_show_change:%',m.id; END IF;
   after_fields:=jsonb_build_object('category',a.category,'ai_category_model',a.ai_category_model,'ai_category_at',a.ai_category_at,'ai_category_needs_review',a.ai_category_needs_review);
   PERFORM public.wave2_refresh_show_category_episode_search_v1(m.id);
   INSERT INTO wave2_audit_private.show_category_15_log(show_id,before_fields,after_fields,source_fingerprint,result_sha,approval_ref,manifest_sha) VALUES(m.id,before_fields,after_fields,m.fingerprint,m.result_sha,p_approval,digest);
  END IF;
  n:=n+1;
 END LOOP;
 IF n<>15 THEN RAISE EXCEPTION 'manifest_count_mismatch'; END IF;
 RETURN jsonb_build_object('outcome',CASE WHEN p_dry_run THEN 'eligible_no_write' ELSE 'applied_atomic' END,'count',n,'manifest_sha',digest);
END $$;
REVOKE ALL ON FUNCTION public.wave2_apply_show_category_15_v1(text,boolean) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_apply_show_category_15_v1(text,boolean) TO service_role;
CREATE FUNCTION public.wave2_rollback_show_category_15_v1(p_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE l wave2_audit_private.show_category_15_log;p podcasts;a podcasts;f jsonb;expected_search text;digest text;n integer:=0;
BEGIN
 IF nullif(btrim(p_ref),'') IS NULL THEN RAISE EXCEPTION 'rollback_ref_required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('wave2_show_category_15_v1'));
 digest:=public.wave2_show_category_digest_v1();
 IF (SELECT count(*) FROM wave2_audit_private.show_category_15_log WHERE manifest_sha=digest AND rolled_back_at IS NOT NULL)=15 THEN RETURN jsonb_build_object('outcome','already_rolled_back','count',15); END IF;
 IF (SELECT count(*) FROM wave2_audit_private.show_category_15_log WHERE manifest_sha=digest AND rolled_back_at IS NULL)<>15 THEN RAISE EXCEPTION 'no_complete_active_batch'; END IF;
 FOR l IN SELECT * FROM wave2_audit_private.show_category_15_log WHERE manifest_sha=digest AND rolled_back_at IS NULL ORDER BY show_id FOR UPDATE LOOP
  SELECT * INTO p FROM public.podcasts WHERE id=l.show_id FOR UPDATE;
  IF NOT FOUND OR p.language_decision IS DISTINCT FROM 'accept_hungarian' OR p.rss_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'show_changed:%',l.show_id; END IF;
  f:=jsonb_build_object('category',p.category,'ai_category_model',p.ai_category_model,'ai_category_at',p.ai_category_at,'ai_category_needs_review',p.ai_category_needs_review);
  IF f IS DISTINCT FROM l.after_fields OR EXISTS(SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.target_type='podcast' AND j.target_id=l.show_id AND j.status NOT IN('done','failed')) THEN RAISE EXCEPTION 'later_edit_preserved:%',l.show_id; END IF;
  UPDATE public.podcasts SET category=l.before_fields->>'category',ai_category_model=l.before_fields->>'ai_category_model',ai_category_at=(l.before_fields->>'ai_category_at')::timestamptz,ai_category_needs_review=(l.before_fields->>'ai_category_needs_review')::boolean WHERE id=l.show_id;
  SELECT * INTO a FROM public.podcasts WHERE id=l.show_id;
  f:=jsonb_build_object('category',a.category,'ai_category_model',a.ai_category_model,'ai_category_at',a.ai_category_at,'ai_category_needs_review',a.ai_category_needs_review);
  expected_search:=lower(public.unaccent(coalesce(a.display_title,a.title,'')||' '||coalesce(a.seo_description,'')||' '||coalesce(a.summary,'')||' '||coalesce(a.category,'')));
  IF f IS DISTINCT FROM l.before_fields OR a.search_text IS DISTINCT FROM expected_search OR a.search_tsv IS DISTINCT FROM to_tsvector('simple',expected_search)
  OR (to_jsonb(a)-ARRAY['category','ai_category_model','ai_category_at','ai_category_needs_review','updated_at','search_text','search_tsv']) IS DISTINCT FROM (to_jsonb(p)-ARRAY['category','ai_category_model','ai_category_at','ai_category_needs_review','updated_at','search_text','search_tsv']) THEN RAISE EXCEPTION 'unexpected_rollback:%',l.show_id; END IF;
  PERFORM public.wave2_refresh_show_category_episode_search_v1(l.show_id);
  UPDATE wave2_audit_private.show_category_15_log SET rolled_back_at=now(),rollback_ref=p_ref WHERE show_id=l.show_id;
  n:=n+1;
 END LOOP;
 IF n<>15 THEN RAISE EXCEPTION 'manifest_count_mismatch'; END IF;
 RETURN jsonb_build_object('outcome','rolled_back_atomic','count',15);
END $$;
REVOKE ALL ON FUNCTION public.wave2_rollback_show_category_15_v1(text) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_rollback_show_category_15_v1(text) TO service_role;
