-- TEMPORARY rehearsal. Always ends in a deliberate exception: nothing is kept.
SET LOCAL lock_timeout='4s';
LOCK TABLE public.episodes, public.podcasts, public.episode_cards IN ACCESS EXCLUSIVE MODE;
CREATE TEMP TABLE rh14(k text primary key, v jsonb) ON COMMIT DROP;

CREATE FUNCTION pg_temp.rh_view() RETURNS jsonb LANGUAGE sql AS $h$
 SELECT jsonb_build_object('cols',(SELECT jsonb_agg(attname||':'||atttypid::regtype::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.episode_answers_public'::regclass AND attnum>0 AND NOT attisdropped),
  'acl',(SELECT relacl::text FROM pg_class WHERE oid='public.episode_answers_public'::regclass),'opts',(SELECT coalesce(reloptions::text,'') FROM pg_class WHERE oid='public.episode_answers_public'::regclass),
  'owner',(SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.episode_answers_public'::regclass),'rows',(SELECT count(*) FROM public.episode_answers_public))$h$;
CREATE FUNCTION pg_temp.rh_time(warm boolean) RETURNS jsonb LANGUAGE plpgsql AS $h$
DECLARE qs text[]; j json; i int; tm jsonb:='{}'; BEGIN
 qs := ARRAY(SELECT jsonb_array_elements_text(v) FROM rh14 WHERE k='qs');
 SET LOCAL ROLE anon;
 FOR i IN 1..array_length(qs,1) LOOP
   IF warm THEN EXECUTE 'EXPLAIN (ANALYZE, FORMAT JSON) '||qs[i] INTO j; END IF;
   EXECUTE 'EXPLAIN (ANALYZE, FORMAT JSON) '||qs[i] INTO j;
   tm := tm || jsonb_build_object('q'||i, jsonb_build_array(round((j->0->>'Execution Time')::numeric,2),round((j->0->>'Planning Time')::numeric,2),j->0->'Plan'->>'Node Type'));
 END LOOP;
 RESET ROLE; RETURN tm; END $h$;
DO $pre$ DECLARE P uuid; S text; BEGIN
 SELECT id INTO P FROM public.podcasts WHERE slug='partizan';
 SELECT slug INTO S FROM public.episodes WHERE podcast_id=P AND published_at IS NOT NULL ORDER BY published_at DESC LIMIT 1;
 INSERT INTO rh14 VALUES('qs',to_jsonb(ARRAY[
  $$SELECT * FROM public.podcasts WHERE slug='partizan'$$,
  format('SELECT * FROM public.episodes WHERE podcast_id=%L AND slug=%L',P,S),
  format('SELECT id,title,slug,published_at FROM public.episodes WHERE podcast_id=%L ORDER BY published_at DESC LIMIT 30',P),
  format('SELECT count(*) FROM public.episodes WHERE podcast_id=%L',P),
  'SELECT * FROM public.episode_cards ORDER BY published_at DESC NULLS LAST LIMIT 50',
  format('SELECT * FROM public.episode_cards WHERE podcast_id=%L ORDER BY published_at DESC NULLS LAST LIMIT 50',P),
  $$SELECT id,slug,title FROM public.podcasts WHERE rank_label IN ('S','A') ORDER BY podiverzum_rank DESC NULLS LAST LIMIT 50$$,
  'SELECT c.episode_id,c.title,p.slug FROM public.episode_cards c JOIN public.podcasts p ON p.id=c.podcast_id ORDER BY c.published_at DESC NULLS LAST LIMIT 50',
  'SELECT count(*) FROM public.episode_cards',
  'SELECT count(*) FROM public.episodes']));
 INSERT INTO rh14 VALUES('view',pg_temp.rh_view()),('t_before',pg_temp.rh_time(true));
END $pre$;

-- Restrictive policies apply in addition to old permissive public reads. Admin
-- moderation is preserved; service_role and readonly_codex remain unaffected.
CREATE POLICY catalogue_hu_podcasts_select_v1 ON public.podcasts AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING ((is_hungarian AND language_decision='accept_hungarian') OR (SELECT public.has_role(auth.uid(),'admin'::public.app_role)));
CREATE POLICY catalogue_hu_episodes_select_v1 ON public.episodes AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=episodes.podcast_id AND p.is_hungarian AND p.language_decision='accept_hungarian')
 OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY catalogue_hu_cards_select_v1 ON public.episode_cards AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=episode_cards.podcast_id AND p.is_hungarian AND p.language_decision='accept_hungarian')
 OR public.has_role(auth.uid(),'admin'::public.app_role));

-- Security-definer views bypass table RLS: answer snippets need the same live parent gate.
CREATE OR REPLACE VIEW public.episode_answers_public AS
SELECT a.id,a.episode_id,a.anchor,a."position",a.question,a.answer,a.speaker,a.start_sec,a.end_sec,
 a.timestamp_status,a.youtube_video_id,a.sensitive_domain,a.content_version,p.pilot_group
FROM public.episode_answers a
JOIN public.episode_answer_pilot p ON p.episode_id=a.episode_id AND p.pilot_group='treatment'
JOIN public.app_settings s ON s.key='episode_answers_pilot'
WHERE a.status='published' AND a.content_version=COALESCE(s.value->>'content_version','qa-v1')
 AND COALESCE((s.value->>'enabled')::boolean,false)
 AND EXISTS(SELECT 1 FROM public.episodes e JOIN public.podcasts sh ON sh.id=e.podcast_id
   WHERE e.id=a.episode_id AND sh.is_hungarian AND sh.language_decision='accept_hungarian');


SET LOCAL statement_timeout='20s';
DO $post$
DECLARE res jsonb:='{}'; fails text[]:='{}'; t0 timestamptz:=clock_timestamp(); pa bigint; pt bigint; ea bigint; et bigint; ca bigint; ct bigint; n bigint; n2 bigint; n3 bigint;
 fp uuid; fe uuid; up uuid; ue uuid; acc uuid; acc_eps bigint; adm uuid; v0 jsonb; v1 jsonb;
BEGIN
 SELECT count(*) FILTER (WHERE is_hungarian AND language_decision='accept_hungarian'), count(*) INTO pa,pt FROM public.podcasts;
 SELECT count(*) FILTER (WHERE p.is_hungarian AND p.language_decision='accept_hungarian'), count(*) INTO ea,et FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id;
 SELECT count(*) FILTER (WHERE p.is_hungarian AND p.language_decision='accept_hungarian'), count(*) INTO ca,ct FROM public.episode_cards e JOIN public.podcasts p ON p.id=e.podcast_id;
 SELECT p.id,(SELECT e.id FROM public.episodes e WHERE e.podcast_id=p.id ORDER BY e.id LIMIT 1) INTO fp,fe FROM public.podcasts p WHERE language_decision='reject_foreign' AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p.id) ORDER BY p.id LIMIT 1;
 SELECT p.id,(SELECT e.id FROM public.episodes e WHERE e.podcast_id=p.id ORDER BY e.id LIMIT 1) INTO up,ue FROM public.podcasts p WHERE language_decision='review_uncertain' AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p.id) ORDER BY p.id LIMIT 1;
 SELECT id INTO acc FROM public.podcasts p WHERE language_decision='accept_hungarian' AND coalesce(language,'') NOT ILIKE 'hu%' AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=p.id) ORDER BY id LIMIT 1;
 SELECT count(*) INTO acc_eps FROM public.episodes WHERE podcast_id=acc;
 SELECT user_id INTO adm FROM public.user_roles WHERE role='admin' LIMIT 1;
 res := jsonb_build_object('expected',jsonb_build_array(pa,pt,ea,et,ca,ct),'policies',(SELECT jsonb_agg(tablename||'.'||policyname||' '||permissive||' '||cmd||' '||roles::text ORDER BY tablename,policyname) FROM pg_policies WHERE schemaname='public' AND tablename IN ('podcasts','episodes','episode_cards')));

 SET LOCAL ROLE anon;
 SELECT count(*) INTO n FROM public.podcasts; SELECT count(*) INTO n2 FROM public.episodes; SELECT count(*) INTO n3 FROM public.episode_cards;
 res := res || jsonb_build_object('anon_counts',jsonb_build_array(n,n2,n3));
 IF n<>pa OR n2<>ea OR n3<>ca THEN fails := fails || 'anon totals differ from accepted totals'::text; END IF;
 SELECT (SELECT count(*) FROM public.podcasts WHERE id IN (fp,up)) + (SELECT count(*) FROM public.episodes WHERE id IN (fe,ue)) + (SELECT count(*) FROM public.episode_cards WHERE episode_id IN (fe,ue)) + (SELECT count(*) FROM public.episodes WHERE podcast_id IN (fp,up)) + (SELECT count(*) FROM public.episode_cards WHERE podcast_id IN (fp,up)) INTO n;
 IF n<>0 THEN fails := fails || ('anon sees foreign/uncertain rows: '||n); END IF;
 SELECT count(*) INTO n FROM public.podcasts WHERE id=acc; SELECT count(*) INTO n2 FROM public.episodes WHERE podcast_id=acc; SELECT count(*) INTO n3 FROM public.episode_cards WHERE podcast_id=acc;
 IF n<>1 OR n2<>acc_eps OR n3<>acc_eps THEN fails := fails || ('accepted non-HU-label show hidden: '||n||'/'||n2||'/'||n3||' of '||acc_eps); END IF;
 SELECT count(*) INTO n FROM public.episode_answers_public;
 RESET ROLE;
 res := res || jsonb_build_object('anon_answers',n,'acc_eps',acc_eps);

 PERFORM set_config('request.jwt.claims',json_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 SELECT count(*) INTO n FROM public.podcasts; SELECT count(*) INTO n2 FROM public.episodes WHERE id IN (fe,ue);
 RESET ROLE;
 IF n<>pa OR n2<>0 THEN fails := fails || ('signed-in non-admin sees '||n||'/'||n2); END IF;

 PERFORM set_config('request.jwt.claims',json_build_object('sub',adm,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 SELECT count(*) INTO n FROM public.podcasts; SELECT count(*) INTO n2 FROM public.episodes WHERE id IN (fe,ue); SELECT count(*) INTO n3 FROM public.episode_cards WHERE episode_id IN (fe,ue);
 RESET ROLE; PERFORM set_config('request.jwt.claims','',true);
 res := res || jsonb_build_object('admin',jsonb_build_array(n,n2,n3));
 IF n<>pt OR n2<>2 OR n3<>2 THEN fails := fails || 'admin visibility reduced'::text; END IF;

 SET LOCAL ROLE service_role; SELECT count(*) INTO n FROM public.podcasts; RESET ROLE;
 IF n<>pt THEN fails := fails || 'service_role visibility reduced'::text; END IF;
 SET LOCAL ROLE readonly_codex; SELECT count(*) INTO n FROM public.podcasts; RESET ROLE;
 res := res || jsonb_build_object('readonly_codex_podcasts',n);

 v0 := (SELECT v FROM rh14 WHERE k='view'); v1 := pg_temp.rh_view();
 IF v0 IS DISTINCT FROM v1 THEN fails := fails || 'answers view shape/grants/rows changed'::text; END IF;
 res := res || jsonb_build_object('view',v1,'t_before',(SELECT v FROM rh14 WHERE k='t_before'),'t_after',pg_temp.rh_time(false));
 RAISE EXCEPTION 'ROLLED_BACK_REHEARSAL_R2 fails=% ms=% res=%', to_jsonb(fails), round(extract(epoch from clock_timestamp()-t0)*1000), res;
END $post$;
