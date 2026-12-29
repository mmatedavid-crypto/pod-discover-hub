-- R31 ROLLBACK-ONLY REHEARSAL of PR89 (head 817a692c). Never keep. The final statement always raises, so the whole transaction is rolled back.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='300s';
CREATE TEMP TABLE r31_ids ON COMMIT DROP AS SELECT unnest('{262079e0-8b7a-49de-98e6-1f21b79c35e5,2db231a9-860c-48d7-9a2e-e7cd2a925944,4b0ea29e-9e7f-4926-aa87-4f676e83ae38,505c069b-240e-4ad1-ac5d-95f49da1d2fa,6679e53b-5bc5-4de1-92df-0adefd9d7756,71b2778d-7755-4270-8441-9a349ebf4b00,72963dc0-cc92-4be2-9c7e-13481472dab6,c9c424f9-7789-498a-95c0-df22b7ef6eeb,ccf848d8-3ad4-4ffe-af12-8d0c4e3e66a2,d6def681-81f9-4067-8cc1-db3fdf12c73d,d79813e8-4b45-47b7-a8d3-968f8ac56e21,deb3c6d1-9c60-45d8-82ab-cbdbdcfc36ae,e5f4070f-d58b-4d63-82b3-0adb16617e22,f7b55c97-5f8c-4f7b-96af-674c77fb3eea,f8febb5b-caec-4bfb-8d10-265aa16eda9c}'::uuid[]) id;
DO $pre$
BEGIN
 IF to_regclass('wave2_audit_private.show_category_15_log') IS NOT NULL THEN RAISE EXCEPTION 'R31_PRE existing_audit_table'; END IF;
 IF EXISTS(SELECT 1 FROM public.app_settings WHERE key='rss_wave2_show_category_15_controls') THEN RAISE EXCEPTION 'R31_PRE existing_control'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('wave2_show_category_manifest_v1','wave2_show_category_digest_v1','wave2_apply_show_category_15_v1','wave2_rollback_show_category_15_v1','wave2_refresh_show_category_episode_search_v1')) THEN RAISE EXCEPTION 'R31_PRE existing_routines'; END IF;
 -- the 15 selected show rows are held for the length of this rehearsal, so a concurrent feed refresh cannot disturb the comparisons
 PERFORM 1 FROM public.podcasts p JOIN r31_ids t USING(id) ORDER BY p.id FOR UPDATE OF p;
 IF (SELECT count(*) FROM public.podcasts p JOIN r31_ids t USING(id))<>15 THEN RAISE EXCEPTION 'R31_PRE targets_missing'; END IF;
 -- their episodes are held too: the routine under test locks them anyway, and the before/after comparisons need them still
 PERFORM 1 FROM public.episodes e WHERE e.podcast_id IN (SELECT id FROM r31_ids) ORDER BY e.id FOR UPDATE;
END $pre$;
CREATE TEMP TABLE r31_checks(label text) ON COMMIT DROP;
CREATE TEMP TABLE r31_cfg ON COMMIT DROP AS SELECT 2322 expect_eps, false full_mode;
CREATE FUNCTION pg_temp.r31_search(a public.podcasts) RETURNS text LANGUAGE sql AS $h$
 SELECT lower(public.unaccent(coalesce((a).display_title,(a).title,'')||' '||coalesce((a).seo_description,'')||' '||coalesce((a).summary,'')||' '||coalesce((a).category,'')))
$h$;
CREATE TEMP TABLE r31_base ON COMMIT DROP AS
SELECT p.id, to_jsonb(p) full_row,
 public.rss_wave2_input_v1('show',p.id) snap,
 (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='show' AND i.target_id=p.id) item,
 (SELECT to_jsonb(j) FROM public.rss_wave2_jobs j WHERE j.id=(SELECT i.job_id FROM public.rss_wave2_items i WHERE i.lane='show' AND i.target_id=p.id)) job,
 (SELECT coalesce(md5(string_agg(md5(to_jsonb(j)::text),'|' ORDER BY j.id)),'') FROM public.ai_enrichment_jobs j WHERE j.target_type='podcast' AND j.target_id=p.id) aej_md5
FROM public.podcasts p JOIN r31_ids t USING(id);
CREATE TEMP TABLE r31_stale_pre ON COMMIT DROP AS SELECT a.id FROM public.podcasts a JOIN r31_ids t USING(id)
 WHERE a.search_text IS DISTINCT FROM pg_temp.r31_search(a) OR a.search_tsv IS DISTINCT FROM to_tsvector('simple',pg_temp.r31_search(a));
CREATE TEMP TABLE r31_ebase ON COMMIT DROP AS SELECT e.id, e.podcast_id, to_jsonb(e) full_row FROM public.episodes e WHERE e.podcast_id IN (SELECT id FROM r31_ids);
CREATE UNIQUE INDEX r31_ebase_id ON r31_ebase(id);
ANALYZE r31_ebase;
-- the live episode search formula, with the show title and category passed in
CREATE FUNCTION pg_temp.r31_esearch(e public.episodes,p_title text,p_cat text) RETURNS text LANGUAGE sql AS $h$
 SELECT lower(public.unaccent(coalesce((e).display_title,(e).title,'')||' '||coalesce((e).ai_summary,'')||' '||coalesce((e).summary,'')||' '||coalesce(array_to_string((e).topics,' '),'')||' '||coalesce(array_to_string((e).people,' '),'')||' '||coalesce(array_to_string((e).companies,' '),'')||' '||coalesce(array_to_string((e).ingredients,' '),'')||' '||coalesce(array_to_string((e).tickers,' '),'')||' '||coalesce(p_title,'')||' '||coalesce(p_cat,'')))
$h$;
-- names of episode fields that differ from the baseline
CREATE FUNCTION pg_temp.r31_eps_diff() RETURNS text LANGUAGE sql AS $h$
 SELECT coalesce(string_agg(DISTINCT kv.key,',' ORDER BY kv.key),'') FROM (SELECT to_jsonb(e) j, b.full_row FROM public.episodes e JOIN r31_ebase b USING(id) OFFSET 0) q, LATERAL jsonb_each(q.full_row) kv WHERE q.j->kv.key IS DISTINCT FROM kv.value
$h$;
-- number of baseline episodes equal to now when the named fields are left out; -1 when the set of episodes itself changed
CREATE FUNCTION pg_temp.r31_eps_nu(p_drop text[]) RETURNS integer LANGUAGE sql AS $h$
 SELECT CASE WHEN (SELECT count(*) FROM public.episodes e WHERE e.podcast_id IN (SELECT id FROM r31_ids))<>(SELECT count(*) FROM r31_ebase) THEN -1
  ELSE (SELECT count(*)::integer FROM public.episodes e JOIN r31_ebase b USING(id) WHERE (to_jsonb(e)-p_drop) IS NOT DISTINCT FROM (b.full_row-p_drop) AND e.podcast_id=b.podcast_id) END
$h$;
-- episodes of any other show written by the given transaction ids
CREATE FUNCTION pg_temp.r31_out_eps(p_xids text[]) RETURNS integer LANGUAGE sql AS $h$
 SELECT count(*)::integer FROM public.episodes e WHERE e.xmin::text=ANY(p_xids) AND e.podcast_id NOT IN (SELECT id FROM r31_ids)
$h$;
-- stored episode proposals of these episodes and their live review input
CREATE TEMP TABLE r31_einputs ON COMMIT DROP AS SELECT i.target_id id, i.job_id, to_jsonb(i) item, public.rss_wave2_input_v1('episode',i.target_id) snap
 FROM public.rss_wave2_items i WHERE i.lane='episode' AND i.target_id IN (SELECT id FROM r31_ebase);
CREATE FUNCTION pg_temp.r31_einputs_same() RETURNS boolean LANGUAGE sql AS $h$
 SELECT NOT EXISTS(SELECT 1 FROM r31_einputs b WHERE (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='episode' AND i.target_id=b.id AND i.job_id=b.job_id) IS DISTINCT FROM b.item
   OR public.rss_wave2_input_v1('episode',b.id) IS DISTINCT FROM b.snap)
  AND (SELECT count(*) FROM public.rss_wave2_items i WHERE i.lane='episode' AND i.target_id IN (SELECT id FROM r31_ebase))=(SELECT count(*) FROM r31_einputs)
$h$;
CREATE FUNCTION pg_temp.r31_eps() RETURNS text LANGUAGE sql AS $h$
 SELECT coalesce((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e WHERE e.podcast_id IN (SELECT id FROM r31_ids)),'0')
$h$;
CREATE FUNCTION pg_temp.r31_side() RETURNS text LANGUAGE sql AS $h$
 SELECT md5(
  coalesce((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(x)::text),'|' ORDER BY md5(to_jsonb(x)::text))) FROM public.podcast_topic_map x WHERE x.podcast_id IN (SELECT id FROM r31_ids)),'0')||'/'||
  coalesce((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(x)::text),'|' ORDER BY md5(to_jsonb(x)::text))) FROM public.person_podcast_map x WHERE x.podcast_id IN (SELECT id FROM r31_ids)),'0')||'/'||
  coalesce((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(x)::text),'|' ORDER BY md5(to_jsonb(x)::text))) FROM public.podcast_publishers x WHERE x.podcast_id IN (SELECT id FROM r31_ids)),'0')||'/'||
  coalesce((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(x)::text),'|' ORDER BY md5(to_jsonb(x)::text))) FROM public.podcast_aliases x WHERE x.podcast_id IN (SELECT id FROM r31_ids)),'0')||'/'||
  coalesce((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(x)::text),'|' ORDER BY md5(to_jsonb(x)::text))) FROM public.podcast_embeddings x WHERE x.podcast_id IN (SELECT id FROM r31_ids)),'0')||'/'||
  coalesce((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(c)::text),'|' ORDER BY md5(to_jsonb(c)::text))) FROM public.categories c),'0'))
$h$;
-- rows written by the given transaction id outside the 15 selected shows, their episodes, their audit rows and the one control row
CREATE FUNCTION pg_temp.r31_own(p_xid text) RETURNS integer LANGUAGE sql AS $h$
 SELECT ((SELECT count(*) FROM public.episode_ingest_exclusions x WHERE x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_cards x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_clean_text x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_derivation_state x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_embeddings x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_topic_map x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_extracted_topics x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_organization_map x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.person_episode_mentions x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_best_text_source x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_ai_classifications x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_topic_cluster_map x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_youtube_links x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.episode_spotify_meta x WHERE x.episode_id IN (SELECT id FROM r31_ebase) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.rss_wave2_items i WHERE i.lane='episode' AND i.target_id IN (SELECT id FROM r31_ebase) AND i.xmin::text=p_xid)
 +(SELECT count(*) FROM public.ai_enrichment_jobs j WHERE j.target_type='episode' AND j.target_id IN (SELECT id FROM r31_ebase) AND j.kind<>'r31_synthetic' AND j.xmin::text=p_xid)
 +(SELECT count(*) FROM public.ai_enrichment_jobs j WHERE j.target_type='podcast' AND j.target_id IN (SELECT id FROM r31_ids) AND j.kind<>'r31_synthetic' AND j.xmin::text=p_xid)
 +(SELECT count(*) FROM public.podcast_topic_map x WHERE x.podcast_id IN (SELECT id FROM r31_ids) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.person_podcast_map x WHERE x.podcast_id IN (SELECT id FROM r31_ids) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.podcast_publishers x WHERE x.podcast_id IN (SELECT id FROM r31_ids) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.podcast_aliases x WHERE x.podcast_id IN (SELECT id FROM r31_ids) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.podcast_embeddings x WHERE x.podcast_id IN (SELECT id FROM r31_ids) AND x.xmin::text=p_xid)
 +(SELECT count(*) FROM public.categories c WHERE c.xmin::text=p_xid)
 +(SELECT count(*) FROM public.rss_wave2_items i WHERE i.lane='show' AND i.target_id IN (SELECT id FROM r31_ids) AND i.xmin::text=p_xid)
 +(SELECT count(*) FROM public.rss_wave2_jobs j WHERE j.xmin::text=p_xid)
 +(SELECT count(*) FROM public.podcasts p WHERE p.id NOT IN (SELECT id FROM r31_ids) AND p.xmin::text=p_xid)
 +(SELECT count(*) FROM public.app_settings s WHERE s.key<>'rss_wave2_show_category_15_controls' AND s.xmin::text=p_xid))::integer
$h$;
CREATE FUNCTION pg_temp.r31_eps_stale() RETURNS integer LANGUAGE sql AS $h$
 SELECT count(*)::integer FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE e.podcast_id IN (SELECT id FROM r31_ids)
  AND (e.search_text IS DISTINCT FROM lower(public.unaccent(coalesce(e.display_title,e.title,'')||' '||coalesce(e.ai_summary,'')||' '||coalesce(e.summary,'')||' '||coalesce(array_to_string(e.topics,' '),'')||' '||coalesce(array_to_string(e.people,' '),'')||' '||coalesce(array_to_string(e.companies,' '),'')||' '||coalesce(array_to_string(e.ingredients,' '),'')||' '||coalesce(array_to_string(e.tickers,' '),'')||' '||coalesce(p.display_title,p.title,'')||' '||coalesce(p.category,''))) OR e.search_tsv IS DISTINCT FROM to_tsvector('simple',e.search_text))
$h$;
CREATE FUNCTION pg_temp.r31_wave() RETURNS text LANGUAGE sql AS $h$
 SELECT md5(string_agg(key||':'||md5(value::text),'|' ORDER BY key)) FROM public.app_settings WHERE (key LIKE 'rss_wave2_%' OR key='promo_editorial_review_controls') AND key<>'rss_wave2_show_category_15_controls'
$h$;
CREATE TEMP TABLE r31_pre ON COMMIT DROP AS SELECT
 (SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p')) other_fns,
 (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') fn_n,
 (SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private') priv_acl,
 (SELECT string_agg(c.relname||'='||coalesce(c.relacl::text,''),';' ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='wave2_audit_private' AND c.relkind='r') priv_tables,
 (SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) FROM public.podcasts p JOIN r31_ids t USING(id)) shows_md5,
 pg_temp.r31_eps() eps_md5, pg_temp.r31_side() side_md5, pg_temp.r31_wave() wave_md5, pg_temp.r31_eps_stale() eps_stale,
 (SELECT count(*)::text||':'||coalesce(md5(string_agg(md5(to_jsonb(a)::text),'|' ORDER BY a.job_id)),'') FROM wave2_audit_private.zero_cost_40_log a) r30_md5,
 (SELECT count(*) FROM wave2_audit_private.title_bulk_log) title_n,
 (SELECT count(*) FROM wave2_audit_private.field_canary_log) canary_n;
CREATE FUNCTION pg_temp.r31_ok(p_cond boolean,p_label text) RETURNS void LANGUAGE plpgsql AS $h$
BEGIN
 IF p_cond IS NOT TRUE THEN RAISE EXCEPTION 'R31_FAIL %',p_label; END IF;
 INSERT INTO r31_checks VALUES(p_label);
END $h$;
-- Runs setup + one call inside a savepoint, reads a probe, then always undoes the savepoint.
CREATE FUNCTION pg_temp.r31_with(p_setup text[],p_call text,p_probe text) RETURNS text LANGUAGE plpgsql AS $h$
DECLARE v_r text; v_p text; v_s text;
BEGIN
 BEGIN
  IF p_setup IS NOT NULL THEN FOREACH v_s IN ARRAY p_setup LOOP EXECUTE v_s; END LOOP; END IF;
  BEGIN
   EXECUTE p_call INTO v_r;
   v_r:='OK:'||coalesce(v_r,'<null>');
  EXCEPTION WHEN OTHERS THEN v_r:='ERR:'||SQLERRM;
  END;
  EXECUTE p_probe INTO v_p;
  RAISE EXCEPTION USING ERRCODE='R31RB', MESSAGE=v_r||' ['||v_p||']';
 EXCEPTION WHEN SQLSTATE 'R31RB' THEN RETURN SQLERRM;
 END;
END $h$;
-- ===== EXACT PR89 MIGRATION BYTES FOLLOW (blob a5270a1215c0c6e4ccaa0419fef3b7c5b78aeb66) =====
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
-- ===== END OF EXACT MIGRATION BYTES; REHEARSAL CHECKS FOLLOW =====
DO $test$
DECLARE
 v_x text; v_j jsonb; v_q record; v_dg text; v_orig text:=current_setting('role'); v_runner text:=current_user;
 v_ref constant text:='rollback_rehearsal_only';
 v_key constant text:='rss_wave2_show_category_15_controls';
 v_scope constant text:='wave2_show_category_15_v1';
 v_model constant text:='gpt-6.2-sol:source_review';
 v_allowed constant text[]:=ARRAY['category','ai_category_model','ai_category_at','ai_category_needs_review','updated_at','search_text','search_tsv'];
 v_tbl constant regclass:='wave2_audit_private.show_category_15_log'::regclass;
 v_ids uuid[]; v_first uuid; v_second uuid; v_mid uuid; v_last uuid;
 v_fns regprocedure[]; v_good jsonb; v_ctl text; v_probe text; v_pre record; v_n integer; v_other text; v_keys text; v_md_a text; v_md_b text; v_srch text;
 v_xid text; v_xid2 text; v_top text:=pg_current_xact_id()::xid::text; v_upd integer; v_other_show uuid; v_ep uuid;
 v_full boolean; v_exp integer; v_ekeys text; v_xep uuid; v_n_last integer; v_gt uuid; v_n_gt integer; v_ein integer;
 v_snap_null integer; v_side_moved boolean; v_eps_stale_applied integer; v_stale_pre text;
 v_apply constant text:=$q$SELECT public.wave2_apply_show_category_15_v1('rollback_rehearsal_only',false)::text$q$;
 v_rb constant text:=$q$SELECT public.wave2_rollback_show_category_15_v1('r31_rollback')::text$q$;
 v_aij constant text:=$q$INSERT INTO public.ai_enrichment_jobs(kind,target_type,target_id,input_hash,status) VALUES('r31_synthetic',%L,%L,'r31_rollback_only',%L)$q$;
BEGIN
 SELECT * INTO v_pre FROM r31_pre;
 SELECT expect_eps,full_mode INTO v_exp,v_full FROM r31_cfg;
 SELECT array_agg(id ORDER BY id) INTO v_ids FROM r31_ids;
 v_first:=v_ids[1]; v_second:=v_ids[2]; v_mid:=v_ids[8]; v_last:=v_ids[15];
 SELECT count(*) INTO v_n_last FROM r31_ebase WHERE podcast_id=v_last;
 v_gt:=CASE WHEN v_full THEN v_last ELSE v_second END;
 SELECT count(*) INTO v_n_gt FROM r31_ebase WHERE podcast_id=v_gt;
 SELECT count(*) INTO v_ein FROM r31_einputs;
 SELECT coalesce(string_agg(id::text,',' ORDER BY id),'') INTO v_stale_pre FROM r31_stale_pre;
 v_fns:=ARRAY['public.wave2_show_category_manifest_v1()'::regprocedure,'public.wave2_show_category_digest_v1()'::regprocedure,'public.wave2_apply_show_category_15_v1(text,boolean)'::regprocedure,'public.wave2_rollback_show_category_15_v1(text)'::regprocedure,'public.wave2_refresh_show_category_episode_search_v1(uuid)'::regprocedure];
 v_probe:=$q$SELECT (SELECT count(*) FROM wave2_audit_private.show_category_15_log WHERE rolled_back_at IS NULL)::text||'/'||(SELECT count(*) FROM public.podcasts p JOIN public.wave2_show_category_manifest_v1() m ON m.id=p.id WHERE p.category=m.new_category)::text||'/'||(SELECT count(*) FROM public.podcasts p JOIN public.wave2_show_category_manifest_v1() m ON m.id=p.id WHERE p.category=m.old_category)::text||'/'||pg_temp.r31_eps_stale()::text$q$;

 -- A. structure and access after the migration
 PERFORM pg_temp.r31_ok(array_length(v_ids,1)=15 AND (SELECT count(*) FROM r31_base WHERE snap IS NOT NULL AND item IS NOT NULL AND job IS NOT NULL)=15,'a01_15_targets_present_with_live_source_snapshot');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM pg_proc p WHERE p.oid=ANY(v_fns::oid[]) AND NOT p.prosecdef AND p.proowner::regrole::text=v_runner AND EXISTS(SELECT 1 FROM unnest(p.proconfig) c WHERE replace(c,' ','')='search_path=public,pg_temp'))=5,'a02_five_routines_invoker_fixed_search_path');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM unnest(v_fns) f, unnest(ARRAY['anon','authenticated','readonly_codex','public']) o WHERE has_function_privilege(o,f::oid,'EXECUTE'))
   AND NOT EXISTS(SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid=ANY(v_fns::oid[]) AND a.grantee::regrole::text NOT IN (v_runner,'service_role'))
   AND NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=ANY(v_fns::oid[]) AND p.proacl IS NULL),'a03_no_execute_public_anon_auth_readonly_codex');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM unnest(v_fns) f WHERE NOT has_function_privilege('service_role',f::oid,'EXECUTE')),'a04_service_role_execute');
 PERFORM pg_temp.r31_ok(has_table_privilege('service_role',v_tbl,'SELECT') AND has_table_privilege('service_role',v_tbl,'INSERT') AND has_table_privilege('service_role',v_tbl,'UPDATE')
   AND NOT has_table_privilege('service_role',v_tbl,'DELETE') AND NOT has_table_privilege('service_role',v_tbl,'TRUNCATE'),'a05_audit_table_service_select_insert_update_only');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','readonly_codex','public']) o, unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) pr WHERE has_table_privilege(o,v_tbl,pr))
   AND NOT EXISTS(SELECT 1 FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid=v_tbl AND a.grantee::regrole::text NOT IN (v_runner,'service_role')),'a06_audit_table_no_other_access');
 PERFORM pg_temp.r31_ok((SELECT relrowsecurity FROM pg_class WHERE oid=v_tbl) AND NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=v_tbl),'a07_audit_rls_on_no_policy');
 PERFORM pg_temp.r31_ok((SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private') IS NOT DISTINCT FROM v_pre.priv_acl
   AND (SELECT string_agg(c.relname||'='||coalesce(c.relacl::text,''),';' ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='wave2_audit_private' AND c.relkind='r' AND c.oid<>v_tbl) IS NOT DISTINCT FROM v_pre.priv_tables,'a08_private_schema_and_other_audit_tables_unchanged');
 SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) INTO v_other FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prokind IN ('f','p') AND NOT (p.oid=ANY(v_fns::oid[]));
 PERFORM pg_temp.r31_ok(v_other=v_pre.other_fns AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')=v_pre.fn_n+5,'a09_other_public_functions_unchanged');
 v_dg:=public.wave2_show_category_digest_v1();
 PERFORM pg_temp.r31_ok(v_dg ~ '^[0-9a-f]{64}$' AND v_dg=(SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY m.id)::text,'UTF8')),'hex') FROM public.wave2_show_category_manifest_v1() m),'a10_digest_formula');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.wave2_show_category_manifest_v1())=15 AND (SELECT count(DISTINCT m.id) FROM public.wave2_show_category_manifest_v1() m JOIN r31_ids t USING(id))=15
   AND NOT EXISTS(SELECT 1 FROM public.wave2_show_category_manifest_v1() m WHERE m.old_category=m.new_category OR nullif(btrim(m.new_category),'') IS NULL),'a11_manifest_is_the_15_distinct_shows_each_with_one_new_category');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.wave2_show_category_manifest_v1() m JOIN r31_base b USING(id)
   WHERE b.full_row->>'category'=m.old_category AND b.full_row->'ai_category_needs_review'='true'::jsonb AND b.full_row->>'ai_category_model' LIKE 'google/gemini-%' AND b.full_row->>'language_decision'='accept_hungarian' AND b.full_row->>'rss_status'='active'
   AND b.item->'snapshot'=b.snap AND b.item->>'status'='proposed' AND b.item->>'fingerprint'=m.fingerprint AND encode(sha256(convert_to((b.item->'result')::text,'UTF8')),'hex')=m.result_sha AND b.job->>'status'='ingested'
   AND jsonb_array_length(b.item->'result'->'corrections')=1 AND b.item->'result'->'corrections'->0->>'field'='category' AND b.item->'result'->'corrections'->0->>'action'='replace'
   AND b.item->'result'->'corrections'->0->>'old_value'=m.old_category AND b.item->'result'->'corrections'->0->>'replacement'=m.new_category AND b.aej_md5 IS NOT NULL)=15,'a12_manifest_matches_live_rows_source_snapshot_and_returned_result');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM public.wave2_show_category_manifest_v1() m WHERE NOT EXISTS(SELECT 1 FROM public.podcasts p WHERE p.category=m.new_category AND p.id<>ALL(v_ids))),'a13_every_new_category_is_already_used_by_other_shows');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.target_type='podcast' AND j.target_id=ANY(v_ids) AND j.status NOT IN ('done','failed')),'a14_no_active_enrichment_on_targets');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key=v_key) AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log)=0
   AND (SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) FROM public.podcasts p JOIN r31_ids t USING(id))=v_pre.shows_md5,'a15_migration_wrote_no_control_log_or_show');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM r31_ebase)=v_exp AND (SELECT count(DISTINCT podcast_id) FROM r31_ebase)=15 AND v_pre.eps_stale=0
   AND NOT EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=ANY(v_ids) AND public.episode_ingest_excluded_v1(to_jsonb(e)))
   AND NOT EXISTS(SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.target_type='episode' AND j.target_id IN (SELECT id FROM r31_ebase) AND j.status NOT IN ('done','failed')),'a16_expected_episode_count_none_out_of_date_none_excluded_no_active_episode_work:'||(SELECT count(*) FROM r31_ebase)::text);

 -- B. default off
 v_x:=pg_temp.r31_with(NULL,v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:apply_not_authorized [0/0/15/0]','b01_default_off:'||v_x);
 v_x:=pg_temp.r31_with(NULL,$q$SELECT public.wave2_apply_show_category_15_v1('rollback_rehearsal_only',NULL)::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:invalid_dry_run [0/0/15/0]','b02_null_dry_run:'||v_x);
 v_x:=pg_temp.r31_with(NULL,$q$SELECT public.wave2_rollback_show_category_15_v1('')::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:rollback_ref_required [0/0/15/0]','b03_rollback_blank_ref:'||v_x);
 v_x:=pg_temp.r31_with(NULL,v_rb,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:no_complete_active_batch [0/0/15/0]','b04_rollback_without_batch:'||v_x);
 PERFORM set_config('role','service_role',true);
 IF current_user IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'R31_FAIL role_not_service:%',current_user; END IF;
 v_j:=public.wave2_apply_show_category_15_v1(v_ref,true);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_j=jsonb_build_object('outcome','eligible_no_write','count',15,'manifest_sha',v_dg),'b05_dry_run_eligible_15_as_service_role_without_control:'||v_j::text);
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM wave2_audit_private.show_category_15_log)=0
   AND (SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) FROM public.podcasts p JOIN r31_ids t USING(id))=v_pre.shows_md5,'b06_dry_run_wrote_nothing');
 PERFORM set_config('role','service_role',true);
 v_n:=public.wave2_refresh_show_category_episode_search_v1(v_first);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_n=0 AND pg_temp.r31_eps()=v_pre.eps_md5,'b07_search_refresh_alone_as_service_role_changes_nothing_when_category_is_unchanged:'||v_n::text);
 v_x:=pg_temp.r31_with(NULL,$q$SELECT public.wave2_refresh_show_category_episode_search_v1('00000000-0000-4000-8000-000000000031')::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:show_missing_search_refresh [0/0/15/0]','b08_search_refresh_unknown_show_refused:'||v_x);

 -- C. control must be exact (the full set runs only in the local run; it passed live unchanged in the previous rehearsal)
 v_good:=jsonb_build_object('enabled',true,'scope',v_scope,'approval_ref',v_ref,'manifest_sha',v_dg,'expires_at',now()+interval '9 minutes');
 v_ctl:=format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,v_good::text);
 IF v_full THEN
 FOR v_q IN SELECT * FROM (VALUES
   ('disabled'::text,v_good||'{"enabled":false}'::jsonb),
   ('enabled_missing',v_good-'enabled'::text),
   ('wrong_scope',v_good||'{"scope":"wave2_title_bulk_50_v1"}'::jsonb),
   ('scope_missing',v_good-'scope'::text),
   ('other_approval',v_good||'{"approval_ref":"Sentinel_d77c39af0ca881918543dba00036cc84"}'::jsonb),
   ('approval_missing',v_good-'approval_ref'::text),
   ('wrong_digest',v_good||jsonb_build_object('manifest_sha',repeat('0',64))),
   ('other_release_digest',v_good||jsonb_build_object('manifest_sha','522a70ce4554279db449889742eea9f9de0c456e4c8257b7c4fc2304712405aa')),
   ('digest_missing',v_good-'manifest_sha'::text),
   ('digest_uppercase',v_good||jsonb_build_object('manifest_sha',upper(v_dg))),
   ('expired',v_good||jsonb_build_object('expires_at',now()-interval '1 second')),
   ('expires_now',v_good||jsonb_build_object('expires_at',now())),
   ('expires_missing',v_good-'expires_at'::text),
   ('expires_null',v_good||'{"expires_at":null}'::jsonb),
   ('expires_in_16_minutes',v_good||jsonb_build_object('expires_at',now()+interval '16 minutes')),
   ('expires_in_15_minutes_1s',v_good||jsonb_build_object('expires_at',now()+interval '15 minutes 1 second')),
   ('expires_in_1_day',v_good||jsonb_build_object('expires_at',now()+interval '1 day'))) w(label,val) LOOP
  v_x:=pg_temp.r31_with(ARRAY[format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,v_q.val::text)],v_apply,v_probe);
  PERFORM pg_temp.r31_ok(v_x='ERR:apply_not_authorized [0/0/15/0]','c_control_'||v_q.label||':'||v_x);
 END LOOP;
 v_x:=pg_temp.r31_with(ARRAY[v_ctl],$q$SELECT public.wave2_apply_show_category_15_v1('wrong',false)::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:apply_not_authorized [0/0/15/0]','c18_wrong_approval_argument:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl],$q$SELECT public.wave2_apply_show_category_15_v1(NULL,false)::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:apply_not_authorized [0/0/15/0]','c19_null_approval_argument:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,(v_good||'{"approval_ref":""}'::jsonb)::text)],$q$SELECT public.wave2_apply_show_category_15_v1('',false)::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:apply_not_authorized [0/0/15/0]','c20_blank_approval_both_sides:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl],$q$SELECT public.wave2_apply_show_category_15_v1('rollback_rehearsal_only',NULL)::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:invalid_dry_run [0/0/15/0]','c21_null_dry_run_with_control:'||v_x);
 END IF;

 -- D. a conflict on one selected show stops the whole batch, nothing partial
 IF v_full THEN
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format(v_aij,'podcast',v_first,'pending')],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:other_work_pending:'||v_first||' [0/0/15/0]','d01_pending_job_first:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format(v_aij,'podcast',v_last,'pending')],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:other_work_pending:'||v_last||' [0/0/15/0]','d02_later_pending_job_last_after_14_writes:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format(v_aij,'podcast',v_mid,'running')],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:other_work_pending:'||v_mid||' [0/0/15/0]','d03_running_job_mid:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_jobs SET status='submitted' WHERE id=(SELECT job_id FROM public.rss_wave2_items WHERE lane='show' AND target_id=%L)$q$,v_last)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x ~ ('^ERR:source_or_proposal_changed:[0-9a-f-]{36} \[0/0/15/0\]$'),'d04_own_job_not_ingested:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_items SET result=result||'{"r31":1}'::jsonb WHERE lane='show' AND target_id=%L$q$,v_second)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:source_or_proposal_changed:'||v_second||' [0/0/15/0]','d05_returned_result_changed:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_items SET status='stale' WHERE lane='show' AND target_id=%L$q$,v_mid)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:source_or_proposal_changed:'||v_mid||' [0/0/15/0]','d06_proposal_marked_stale_mid:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_items SET fingerprint=repeat('0',64) WHERE lane='show' AND target_id=%L$q$,v_last)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:source_or_proposal_changed:'||v_last||' [0/0/15/0]','d07_late_changed_proposal_fingerprint_last_after_14_writes:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.podcasts SET title=coalesce(title,'')||' r31' WHERE id=%L$q$,v_last)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:source_or_proposal_changed:'||v_last||' [0/0/15/'||v_n_last||']','d08_late_changed_source_last_after_14_writes:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.podcasts SET category='Arts' WHERE id=%L$q$,v_last)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:show_changed:'||v_last||' [0/0/14/'||v_n_last||']','d09_late_changed_category_last_after_14_writes:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.podcasts SET ai_category_needs_review=false WHERE id=%L$q$,v_mid)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:show_changed:'||v_mid||' [0/0/15/0]','d10_review_flag_cleared_mid:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$UPDATE public.podcasts SET ai_category_model='manual:editor' WHERE id=%L$q$,v_second)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:show_changed:'||v_second||' [0/0/15/0]','d11_category_set_by_other_source:'||v_x);
 END IF;
 -- representative late conflict: the first show and all its episodes are already written when the second show is refused
 SELECT e.id INTO v_xep FROM public.episodes e WHERE e.podcast_id=v_second AND e.guid IS NOT NULL ORDER BY e.published_at ASC NULLS LAST,e.id LIMIT 1;
 v_x:=pg_temp.r31_with(ARRAY[v_ctl,format($q$INSERT INTO public.episode_ingest_exclusions(podcast_id,guid) SELECT e.podcast_id,e.guid FROM public.episodes e WHERE e.id=%L$q$,v_xep)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_xep IS NOT NULL AND v_x='ERR:excluded_episode_search_refresh [0/0/15/0]','d11b_excluded_episode_on_second_show_stops_batch_after_first_show_and_its_episodes_were_written:'||v_x);
 PERFORM pg_temp.r31_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) FROM public.podcasts p JOIN r31_ids t USING(id))=v_pre.shows_md5
   AND NOT EXISTS(SELECT 1 FROM r31_base b WHERE (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='show' AND i.target_id=b.id) IS DISTINCT FROM b.item)
   AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log)=0 AND NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key=v_key)
   AND pg_temp.r31_eps()=v_pre.eps_md5 AND (SELECT count(*) FROM public.episode_ingest_exclusions x WHERE x.podcast_id=ANY(v_ids))=0,'d12_all_15_shows_and_all_their_episodes_byte_identical_after_failures');

 -- E. unrelated active work must not block
 SELECT p.id INTO v_other_show FROM public.podcasts p WHERE p.id<>ALL(v_ids) ORDER BY p.id LIMIT 1;
 SELECT e.id INTO v_ep FROM public.episodes e WHERE e.podcast_id=v_first AND e.id NOT IN (SELECT id FROM r31_einputs) ORDER BY e.id LIMIT 1;
 EXECUTE format(v_aij,'podcast',v_other_show,'pending');
 IF v_ep IS NOT NULL THEN EXECUTE format(v_aij,'episode',v_ep,'pending'); END IF;

 -- F. scoped temporary control, real atomic write of the 15
 INSERT INTO public.app_settings(key,value) VALUES(v_key,v_good);
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_apply_show_category_15_v1(v_ref,true);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_j=jsonb_build_object('outcome','eligible_no_write','count',15,'manifest_sha',v_dg),'e01_dry_run_eligible_15_with_unrelated_active_work:'||v_j::text);
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_apply_show_category_15_v1(v_ref,false);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_j=jsonb_build_object('outcome','applied_atomic','count',15,'manifest_sha',v_dg),'f01_applied_atomic_15:'||v_j::text);
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.podcasts p JOIN public.wave2_show_category_manifest_v1() m USING(id) JOIN r31_base b USING(id)
   WHERE p.category=m.new_category AND p.category=b.item->'result'->'corrections'->0->>'replacement' AND p.category<>(b.full_row->>'category') AND p.ai_category_model=v_model AND p.ai_category_needs_review=false AND p.ai_category_at=now())=15,'f02_all_15_have_the_returned_category_and_review_closed');
 SELECT string_agg(DISTINCT k,',' ORDER BY k) INTO v_keys FROM public.podcasts p JOIN r31_base b USING(id), LATERAL jsonb_object_keys(b.full_row) k WHERE to_jsonb(p)->k IS DISTINCT FROM b.full_row->k;
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM regexp_split_to_table(v_keys,',') s WHERE s<>ALL(v_allowed)) AND v_keys LIKE '%category%'
   AND (SELECT count(*) FROM public.podcasts p JOIN r31_base b USING(id) WHERE (to_jsonb(p)-v_allowed)=(b.full_row-v_allowed) AND (to_jsonb(p)-v_allowed)<>'{}'::jsonb)=15,'f03_no_other_show_field_changed:'||coalesce(v_keys,''));
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.podcasts a JOIN r31_base b USING(id) WHERE a.search_text=pg_temp.r31_search(a) AND a.search_tsv=to_tsvector('simple',pg_temp.r31_search(a))
   AND a.search_text LIKE '%'||lower(public.unaccent(a.category)) AND a.search_text IS DISTINCT FROM (b.full_row->>'search_text'))=15,'f04_visible_search_fields_derived_from_new_category');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM r31_base b WHERE (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='show' AND i.target_id=b.id) IS DISTINCT FROM b.item
     OR (SELECT to_jsonb(j) FROM public.rss_wave2_jobs j WHERE j.id=(b.item->>'job_id')::uuid) IS DISTINCT FROM b.job
     OR (SELECT coalesce(md5(string_agg(md5(to_jsonb(j)::text),'|' ORDER BY j.id)),'') FROM public.ai_enrichment_jobs j WHERE j.target_type='podcast' AND j.target_id=b.id) IS DISTINCT FROM b.aej_md5),'f05_proposals_jobs_and_enrichment_rows_unchanged');
 SELECT p.xmin::text INTO v_xid FROM public.podcasts p WHERE p.id=v_first;
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.podcasts p JOIN r31_ids t USING(id) WHERE p.xmin::text=v_xid)=15 AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log l WHERE l.xmin::text=v_xid)=15,'f06_writer_transaction_identified_on_all_15');
 PERFORM pg_temp.r31_ok(pg_temp.r31_own(v_xid)=0,'f07_no_episode_entity_category_proposal_job_other_show_or_other_setting_written:'||pg_temp.r31_own(v_xid)::text);
 PERFORM pg_temp.r31_ok(pg_temp.r31_wave() IS NOT DISTINCT FROM v_pre.wave_md5,'f08_other_wave2_and_promo_settings_unchanged');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM wave2_audit_private.show_category_15_log)=15 AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log l JOIN r31_base b ON b.id=l.show_id JOIN public.wave2_show_category_manifest_v1() m ON m.id=l.show_id JOIN public.podcasts p ON p.id=l.show_id
   WHERE l.before_fields=jsonb_build_object('category',b.full_row->'category','ai_category_model',b.full_row->'ai_category_model','ai_category_at',b.full_row->'ai_category_at','ai_category_needs_review',b.full_row->'ai_category_needs_review')
   AND l.after_fields=jsonb_build_object('category',p.category,'ai_category_model',p.ai_category_model,'ai_category_at',p.ai_category_at,'ai_category_needs_review',p.ai_category_needs_review)
   AND l.after_fields->>'category'=m.new_category AND l.before_fields->>'category'=m.old_category
   AND l.source_fingerprint=m.fingerprint AND l.result_sha=m.result_sha AND l.approval_ref=v_ref AND l.manifest_sha=v_dg AND l.applied_at=now() AND l.rolled_back_at IS NULL AND l.rollback_ref IS NULL)=15,'f09_15_audit_rows_exact_before_after_source_and_approval');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.episodes e JOIN r31_ebase b USING(id) JOIN public.podcasts p ON p.id=e.podcast_id JOIN public.wave2_show_category_manifest_v1() m ON m.id=e.podcast_id
   WHERE e.search_text=pg_temp.r31_esearch(e,coalesce(p.display_title,p.title),m.new_category) AND p.category=m.new_category AND e.search_tsv=to_tsvector('simple',e.search_text)
   AND e.search_text IS DISTINCT FROM (b.full_row->>'search_text') AND right(e.search_text,length(lower(public.unaccent(m.new_category))))=lower(public.unaccent(m.new_category)))=v_exp,'f13_every_episode_search_rebuilt_with_the_new_show_category');
 PERFORM pg_temp.r31_ok(pg_temp.r31_eps_stale()=0,'f14_zero_out_of_date_episode_search_while_applied:'||pg_temp.r31_eps_stale()::text);
 v_ekeys:=pg_temp.r31_eps_diff();
 PERFORM pg_temp.r31_ok(v_ekeys='search_text,search_tsv,updated_at' AND pg_temp.r31_eps_nu(ARRAY['search_text','search_tsv','updated_at'])=v_exp
   AND (SELECT count(*) FROM public.episodes e JOIN r31_ebase b USING(id) WHERE e.xmin::text=v_xid AND e.updated_at=now())=v_exp,'f15_only_derived_search_fields_and_update_time_changed_on_episodes:'||v_ekeys);
 IF v_full THEN PERFORM pg_temp.r31_ok(pg_temp.r31_out_eps(ARRAY[v_xid])=0,'f16_no_episode_of_any_other_show_written'); END IF;
 PERFORM pg_temp.r31_ok(pg_temp.r31_einputs_same(),'f17_episode_proposals_and_review_input_unchanged_while_applied:'||v_ein::text);
 SELECT count(*) INTO v_snap_null FROM r31_ids t WHERE public.rss_wave2_input_v1('show',t.id) IS NULL;
 v_eps_stale_applied:=pg_temp.r31_eps_stale();
 SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) INTO v_md_a FROM public.podcasts p JOIN r31_ids t USING(id);
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_apply_show_category_15_v1(v_ref,false);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_j=jsonb_build_object('outcome','already_processed','count',15,'manifest_sha',v_dg),'f10_repeat_apply_idempotent:'||v_j::text);
 v_j:=public.wave2_apply_show_category_15_v1(v_ref,true);
 PERFORM pg_temp.r31_ok(v_j->>'outcome'='already_processed','f11_repeat_dry_run_already_processed:'||v_j::text);
 PERFORM pg_temp.r31_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) FROM public.podcasts p JOIN r31_ids t USING(id))=v_md_a
   AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log WHERE rolled_back_at IS NULL)=15,'f12_repeats_changed_nothing');

 -- G. inverse refuses when anything moved, never partial
 -- later edit on a show that is not the first: the shows before it and their episodes are already restored when it is refused
 v_x:=pg_temp.r31_with(ARRAY[format($q$UPDATE public.podcasts SET category='Arts' WHERE id=%L$q$,v_gt)],v_rb,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:later_edit_preserved:'||v_gt||' [15/14/0/'||v_n_gt||']','g01_stale_later_category_edit_blocks_whole_undo_after_earlier_inverses_'||CASE WHEN v_full THEN 'last' ELSE 'second' END||':'||v_x);
 IF v_full THEN
 v_x:=pg_temp.r31_with(ARRAY[format($q$UPDATE public.podcasts SET ai_category_model='manual:editor' WHERE id=%L$q$,v_first)],v_rb,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:later_edit_preserved:'||v_first||' [15/15/0/0]','g02_later_edit_on_first_blocks_undo:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[format(v_aij,'podcast',v_mid,'pending')],v_rb,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:later_edit_preserved:'||v_mid||' [15/15/0/0]','g03_later_pending_job_blocks_undo:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[format($q$UPDATE wave2_audit_private.show_category_15_log SET manifest_sha='r31_other' WHERE show_id=%L$q$,v_first)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:partial_or_overlapping_history [15/15/0/0]','g04_partial_history_blocks_apply:'||v_x);
 v_x:=pg_temp.r31_with(ARRAY[format($q$UPDATE wave2_audit_private.show_category_15_log SET manifest_sha='r31_other' WHERE show_id=%L$q$,v_first)],v_rb,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:no_complete_active_batch [15/15/0/0]','g05_partial_history_blocks_undo:'||v_x);
 END IF;
 v_x:=pg_temp.r31_with(ARRAY[format($q$UPDATE public.app_settings SET value=value||'{"enabled":false}'::jsonb WHERE key=%L$q$,v_key)],v_apply,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:apply_not_authorized [15/15/0/0]','g06_disabled_control_refuses_even_repeat:'||v_x);
 v_x:=pg_temp.r31_with(NULL,$q$SELECT public.wave2_rollback_show_category_15_v1(NULL)::text$q$,v_probe);
 PERFORM pg_temp.r31_ok(v_x='ERR:rollback_ref_required [15/15/0/0]','g07_rollback_null_ref:'||v_x);
 PERFORM pg_temp.r31_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) FROM public.podcasts p JOIN r31_ids t USING(id))=v_md_a
   AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log WHERE rolled_back_at IS NULL)=15
   AND pg_temp.r31_eps_stale()=0 AND pg_temp.r31_eps_nu(ARRAY['search_text','search_tsv','updated_at'])=v_exp,'g08_applied_state_identical_after_refusals');

 -- H. inverse
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_rollback_show_category_15_v1('r31_rollback');
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_j=jsonb_build_object('outcome','rolled_back_atomic','count',15),'h01_rolled_back_atomic_15:'||v_j::text);
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.podcasts p JOIN r31_base b USING(id) WHERE (to_jsonb(p)-ARRAY['updated_at','search_text','search_tsv']) IS NOT DISTINCT FROM (b.full_row-ARRAY['updated_at','search_text','search_tsv']))=15,'h02_all_15_rows_restored_exact_except_update_time_and_derived_search');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM public.podcasts a JOIN r31_ids t USING(id) WHERE a.search_text=pg_temp.r31_search(a) AND a.search_tsv=to_tsvector('simple',pg_temp.r31_search(a)))=15,'h03_all_15_search_fields_equal_live_formula_after_inverse');
 SELECT coalesce(string_agg(p.id::text,',' ORDER BY p.id),'') INTO v_srch FROM public.podcasts p JOIN r31_base b USING(id) WHERE to_jsonb(p)->'search_text' IS DISTINCT FROM b.full_row->'search_text' OR to_jsonb(p)->'search_tsv' IS DISTINCT FROM b.full_row->'search_tsv';
 PERFORM pg_temp.r31_ok(v_srch=v_stale_pre,'h04_search_fields_differ_from_before_only_where_already_out_of_date:['||v_srch||'] vs ['||v_stale_pre||']');
 PERFORM pg_temp.r31_ok(NOT EXISTS(SELECT 1 FROM r31_base b WHERE public.rss_wave2_input_v1('show',b.id) IS DISTINCT FROM b.snap
     OR (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='show' AND i.target_id=b.id) IS DISTINCT FROM b.item
     OR (SELECT to_jsonb(j) FROM public.rss_wave2_jobs j WHERE j.id=(b.item->>'job_id')::uuid) IS DISTINCT FROM b.job
     OR (SELECT coalesce(md5(string_agg(md5(to_jsonb(j)::text),'|' ORDER BY j.id)),'') FROM public.ai_enrichment_jobs j WHERE j.target_type='podcast' AND j.target_id=b.id) IS DISTINCT FROM b.aej_md5),'h05_source_snapshots_fingerprints_proposals_and_jobs_as_before');
 PERFORM pg_temp.r31_ok((SELECT count(*) FROM wave2_audit_private.show_category_15_log l JOIN r31_base b ON b.id=l.show_id
   WHERE l.rolled_back_at=now() AND l.rollback_ref='r31_rollback' AND l.approval_ref=v_ref AND l.manifest_sha=v_dg
   AND l.before_fields=jsonb_build_object('category',b.full_row->'category','ai_category_model',b.full_row->'ai_category_model','ai_category_at',b.full_row->'ai_category_at','ai_category_needs_review',b.full_row->'ai_category_needs_review')
   AND l.after_fields->>'ai_category_model'=v_model)=15 AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log)=15,'h06_15_audit_rows_marked_rolled_back_history_kept');
 SELECT p.xmin::text INTO v_xid2 FROM public.podcasts p WHERE p.id=v_first;
 PERFORM pg_temp.r31_ok(pg_temp.r31_own(v_xid)=0 AND pg_temp.r31_own(v_xid2)=0 AND pg_temp.r31_wave() IS NOT DISTINCT FROM v_pre.wave_md5,'h07_nothing_else_written_by_apply_or_inverse');
 PERFORM pg_temp.r31_ok(pg_temp.r31_eps_nu(ARRAY['updated_at'])=v_exp AND pg_temp.r31_eps_diff()='updated_at','h11_every_episode_restored_exact_except_update_time:'||pg_temp.r31_eps_diff());
 PERFORM pg_temp.r31_ok(pg_temp.r31_eps_stale()=0,'h12_zero_out_of_date_episode_search_after_inverse:'||pg_temp.r31_eps_stale()::text);
 PERFORM pg_temp.r31_ok(pg_temp.r31_out_eps(ARRAY[v_xid,v_xid2])=0,'h13_no_episode_of_any_other_show_written_by_apply_or_inverse');
 PERFORM pg_temp.r31_ok(pg_temp.r31_einputs_same(),'h14_episode_proposals_and_review_input_as_before:'||v_ein::text);
 SELECT count(*) INTO v_upd FROM public.podcasts p JOIN r31_base b USING(id) WHERE to_jsonb(p)->'updated_at' IS DISTINCT FROM b.full_row->'updated_at';
 SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) INTO v_md_b FROM public.podcasts p JOIN r31_ids t USING(id);
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_rollback_show_category_15_v1('r31_rollback_again');
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_j=jsonb_build_object('outcome','already_rolled_back','count',15),'h08_second_rollback_idempotent:'||v_j::text);
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_apply_show_category_15_v1(v_ref,false);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r31_ok(v_j->>'outcome'='already_processed','h09_reapply_after_rollback_writes_nothing:'||v_j::text);
 PERFORM pg_temp.r31_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(p)::text),'|' ORDER BY p.id)) FROM public.podcasts p JOIN r31_ids t USING(id))=v_md_b
   AND (SELECT count(*) FROM wave2_audit_private.show_category_15_log WHERE rollback_ref='r31_rollback')=15,'h10_state_identical_after_idempotent_calls');

 -- I. nothing else moved
 v_side_moved:=pg_temp.r31_side() IS DISTINCT FROM v_pre.side_md5;
 PERFORM pg_temp.r31_ok((SELECT count(*)::text||':'||coalesce(md5(string_agg(md5(to_jsonb(a)::text),'|' ORDER BY a.job_id)),'') FROM wave2_audit_private.zero_cost_40_log a)=v_pre.r30_md5
   AND (SELECT count(*) FROM wave2_audit_private.title_bulk_log)=v_pre.title_n AND (SELECT count(*) FROM wave2_audit_private.field_canary_log)=v_pre.canary_n,'i01_earlier_audit_logs_unchanged');
 SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) INTO v_other FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prokind IN ('f','p') AND NOT (p.oid=ANY(v_fns::oid[]));
 PERFORM pg_temp.r31_ok(v_other=v_pre.other_fns AND current_setting('role')=v_orig AND current_user=v_runner,'i02_other_functions_and_role_unchanged_at_end');
 SELECT count(*) INTO v_n FROM r31_checks;
 RAISE EXCEPTION 'WAVE2_EXACT_SHOW_CATEGORY_15_REHEARSAL_PASSED_ROLLBACK_REQUIRED checks=% mode=% processed=15 rolled_back=15 episodes=% digest=% runner=% exec_role=service_role show_changed_keys=% episode_changed_keys=% pre_shows=% pre_episodes=% stale_show_search_before=[%] show_update_time_moved=% review_input_null_while_applied=% episode_proposals_checked=% related_tables_moved_by_others=% episode_search_out_of_date_before=% while_applied=% after_inverse=%',
   v_n,CASE WHEN v_full THEN 'full' ELSE 'live_reduced' END,v_exp,v_dg,v_runner,v_keys,v_ekeys,v_pre.shows_md5,v_pre.eps_md5,v_stale_pre,v_upd,v_snap_null,v_ein,v_side_moved,v_pre.eps_stale,v_eps_stale_applied,pg_temp.r31_eps_stale();
END $test$;
