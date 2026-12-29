-- Owner-requested one verified foreign show only. This is a rollback-only rehearsal.
-- No persistent schema/data/ACL, no provider calls, no commit. Do not remove the deliberate exception.
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='120s';
CREATE TEMP TABLE fp_scope(id uuid primary key) ON COMMIT DROP;
INSERT INTO fp_scope VALUES ('3b0711a3-2aff-45b9-bd12-efe67417e856');
CREATE TEMP TABLE fp_episodes(id uuid primary key) ON COMMIT DROP; -- proved empty
CREATE TEMP VIEW fp_allids AS SELECT id FROM fp_scope UNION ALL SELECT id FROM fp_episodes;
CREATE TEMP TABLE fp_feeds(key text primary key) ON COMMIT DROP;
INSERT INTO fp_feeds VALUES ('https://feeds.megaphone.fm/david-senra'),('http://feeds.megaphone.fm/david-senra');
CREATE TEMP TABLE fp_provider(kind text,key text,PRIMARY KEY(kind,key)) ON COMMIT DROP;
INSERT INTO fp_provider VALUES ('apple_show','1836497887'),('spotify_show','7jVjHrQJCbgruHkhrFi94A');
CREATE TEMP TABLE fp_old_show_ids(id uuid primary key) ON COMMIT DROP;
INSERT INTO fp_old_show_ids SELECT id FROM fp_scope;
CREATE TEMP TABLE fp_videos(key text primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_packs(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_credit_rules(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_host_rules(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_series_rules(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_spec(table_name text primary key,predicate text not null) ON COMMIT DROP;
INSERT INTO fp_spec VALUES
('ai_call_audit','target_id IN (SELECT id FROM pg_temp.fp_allids)'),
('ai_enrichment_jobs','target_id IN (SELECT id FROM pg_temp.fp_allids)'),
('audio_source_repair_audit','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('audio_source_repair_queue','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('award_topic_fixture_audit','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('clean_text_astra_reviews','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('clean_text_legacy_ai_reviews','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('clean_text_legacy_resolutions','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('clean_text_repair_queue','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('ctr_snippet_optimizations','target_id IN (SELECT id FROM pg_temp.fp_allids)'),
('daily_trend_episodes','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_ai_classifications','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_ai_summary_detail_repairs','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_ai_summary_restore_backup','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_ai_summary_restore_failures','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_answer_pilot','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_answers','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_article_candidates','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_best_source_spotify_queue','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_best_source_youtube_queue','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_best_text_source','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_canonical_mappings','alias_episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR alias_podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR canonical_episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR canonical_podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_cards','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_category_overrides','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_chapters','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_chunks','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_clean_text','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_clean_text_candidates','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_clean_text_quarantine','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_clean_text_repair_backups','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_derivation_state','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_embedding_skips','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_embeddings','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_enrichment_pilot_items','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_extracted_topics','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_image_audit','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_ingest_exclusions','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_organization_map','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_podcast_reassignments','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR from_podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR to_podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_public_page_evidence','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_source_change_queue','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_spotify_meta','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_topic_cluster_map','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_topic_map','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_topic_relevance_reviews','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_topic_slug_map','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_transcript_lexical_chunks','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('episode_transcripts','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episode_youtube_links','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('episodes','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('existing_rss_quality_backfill_priority','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('existing_rss_quality_revalidation_log','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('external_transcript_audit','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('foreign_purge_backup_20261013_episodes','podcast_id IN (SELECT id FROM pg_temp.fp_old_show_ids) OR id IN (SELECT id FROM pg_temp.fp_episodes)'),
('hu_v1_cutover_backup_20260529','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('import_rank_public_quality_guard_20260530','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('legacy_editorial_review_apply_log','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('legacy_editorial_review_extension_requeues','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('legacy_editorial_review_items','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('legacy_public_rank_replacement_20260530','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('person_blind_benchmark_items','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_episode_credit_resolutions','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR rule_id IN (SELECT id FROM pg_temp.fp_credit_rules)'),
('person_episode_credit_rules','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('person_episode_mentions','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('person_evidence_packs','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_evidence_references','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_evidence_sample','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_external_sources','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('person_extractor_episode_inputs','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_host_rule_resolutions','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR rule_id IN (SELECT id FROM pg_temp.fp_host_rules)'),
('person_host_rules','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('person_openai_batch_candidate_pool','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_pair_disposition_log','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_pair_dispositions','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_pair_lane_audit','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_podcast_map','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('person_relevance_batch_items','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_relevance_goldens','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_relevance_work','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_role_label_results','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('person_show_credits','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('playback_progress','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('player_events','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_aliases','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_boilerplate_blocks','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_canonical_mappings','alias_podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR canonical_podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_channel_meta','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_charts','podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR (source=''apple'' AND raw_external_id=''1836497887'') OR (source=''spotify'' AND raw_external_id=''7jVjHrQJCbgruHkhrFi94A'') OR substring(btrim(raw_url) from ''(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)'') COLLATE "C"=''7jVjHrQJCbgruHkhrFi94A'' OR substring(btrim(raw_url) from ''(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)'')=''1836497887'''),
('podcast_discovery_leads','known_podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR public.feed_url_key_v1(rss_url) IN (SELECT key FROM pg_temp.fp_feeds) OR apple_id::text IN (SELECT key FROM pg_temp.fp_provider WHERE kind=''apple_show'') OR spotify_id IN (SELECT key FROM pg_temp.fp_provider WHERE kind=''spotify_show'')'),
('podcast_email_subscriptions','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_embedding_failures','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_embeddings','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_language_cleanup_log','podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR public.feed_url_key_v1(rss_url) IN (SELECT key FROM pg_temp.fp_feeds)'),
('podcast_language_review_queue','podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR public.feed_url_key_v1(rss_url) IN (SELECT key FROM pg_temp.fp_feeds)'),
('podcast_outreach_contacts','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_publishers','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_shadow_ranks','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_spotify_snapshots','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_topic_map','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_youtube_candidate_recheck_state','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_youtube_candidates','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_youtube_channel_confirm_log','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcast_youtube_first_party_state','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('prefetch_targets','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('promo_editorial_review_apply_log','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('promo_editorial_review_items','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('rss_url_history','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('search_quality_items','seed_episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('topic_retry_reset_log','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('trendradar_attribution_log','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('trendradar_milestones','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('trendradar_review_audit','target_id IN (SELECT id::text FROM pg_temp.fp_allids)'),
('trendradar_series_rules','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('trendradar_video_inventory','attributed_podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR attributed_episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR youtube_video_id IN (SELECT key FROM pg_temp.fp_videos)'),
('trendradar_video_reviews','podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR rule_id IN (SELECT id FROM pg_temp.fp_series_rules) OR youtube_video_id IN (SELECT key FROM pg_temp.fp_videos)'),
('trendradar_youtube_view_snapshots','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('user_episode_interactions','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('user_episode_marks','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('user_listen_history','episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('user_podcast_follows','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('youtube_episode_pair_claims','podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('youtube_transcript_attempts','episode_id IN (SELECT id FROM pg_temp.fp_episodes) OR podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('podcasts','id IN (SELECT id FROM pg_temp.fp_scope)'),
('pi_feed_staging','public.feed_url_key_v1(rss_url) IN (SELECT key FROM pg_temp.fp_feeds)'),
('discovery_queue','public.feed_url_key_v1(rss_url) IN (SELECT key FROM pg_temp.fp_feeds) OR imported_podcast_id IN (SELECT id FROM pg_temp.fp_scope)'),
('foreign_purge_backup_20261007','id IN (SELECT id FROM pg_temp.fp_old_show_ids)'),
('foreign_purge_backup_20261013_podcasts','id IN (SELECT id FROM pg_temp.fp_old_show_ids)'),
('person_evidence_items','pack_id IN (SELECT id FROM pg_temp.fp_packs)'),
('trendradar_clock_revisions','youtube_video_id IN (SELECT key FROM pg_temp.fp_videos)'),
('trendradar_video_observations','youtube_video_id IN (SELECT key FROM pg_temp.fp_videos)'),
('youtube_caption_cache','youtube_video_id IN (SELECT key FROM pg_temp.fp_videos)'),
('search_query_cache','rerank->''ids'' ?| ARRAY(SELECT id::text FROM pg_temp.fp_episodes) OR rerank->''why'' ?| ARRAY(SELECT id::text FROM pg_temp.fp_episodes)'),
('person_aliases','scope_podcast_id IN (SELECT id FROM pg_temp.fp_scope) OR scope_episode_id IN (SELECT id FROM pg_temp.fp_episodes)'),
('rss_wave2_items','(lane=''episode'' AND target_id IN (SELECT id FROM pg_temp.fp_episodes)) OR (lane=''podcast'' AND target_id IN (SELECT id FROM pg_temp.fp_scope))');
CREATE TEMP TABLE fp_expected(table_name text primary key,n bigint not null,h text not null,delete_order int not null) ON COMMIT DROP;
INSERT INTO fp_expected VALUES
('pi_feed_staging',1,'4af41df227b71f47a87daa83bc0098ff',20),
('podcast_channel_meta',1,'e89ad633f751cf7f8a872edf1281fbad',20),
('podcast_charts',2,'e4df48fd34bc4c1a3bfcda025b76b6df',20),
('podcast_embeddings',1,'5ea6ed13168353c47dc624ae412e0e6d',20),
('podcast_language_review_queue',1,'46ca6cdc80208959239501c88b7ecb91',20),
('podcast_youtube_candidate_recheck_state',1,'7466ca9383e6520b5dc7ddd76fc864e2',20),
('podcast_youtube_candidates',3,'5f11444306eb2c14f4a1bdec341725af',20),
('podcast_youtube_first_party_state',1,'1e09b4c1f90e2f0e19f60ec0b0081975',20),
('podcasts',1,'3644c52b0d202d8c33612ae0d381576e',100);

CREATE TEMP TABLE ff_tables(t text primary key) ON COMMIT DROP;
INSERT INTO ff_tables VALUES ('podcasts'),('pi_feed_staging'),('discovery_queue'),('podcast_discovery_leads'),('podcast_charts'),('podcast_language_review_queue'),('podcast_language_cleanup_log'),('podcast_embeddings'),('podcast_embedding_failures'),('podcast_youtube_candidates'),('rss_url_history'),('ai_enrichment_jobs'),('user_podcast_follows'),('player_events'),('podcast_channel_meta'),('podcast_youtube_candidate_recheck_state'),('podcast_youtube_first_party_state'),('youtube_episode_pair_claims');
CREATE TEMP TABLE ff_snapshot(k text primary key,v text not null) ON COMMIT DROP;

CREATE FUNCTION pg_temp.fp_check_exact_refs(p_after boolean) RETURNS void
LANGUAGE plpgsql SET search_path=public,pg_temp AS $refs$
DECLARE q record; scoped_id uuid; scoped_apple text; scoped_spotify text; pred text; n bigint; test text;
BEGIN
  SELECT id INTO scoped_id FROM pg_temp.fp_scope;
  SELECT key INTO scoped_apple FROM pg_temp.fp_provider WHERE kind='apple_show';
  SELECT key INTO scoped_spotify FROM pg_temp.fp_provider WHERE kind='spotify_show';
  FOR q IN SELECT c.table_name,c.column_name,c.data_type,c.udt_name
    FROM information_schema.columns c JOIN information_schema.tables t
      USING(table_schema,table_name)
    WHERE c.table_schema='public' AND t.table_type='BASE TABLE'
      AND (
        (c.column_name ~ '(^|_)podcast_id$|^target_id$' AND c.data_type IN('uuid','text','character varying'))
        OR (c.column_name IN('rss_url','publisher_feed_url','rss_url_key','rss_url_norm') AND c.data_type IN('text','character varying'))
        OR (c.udt_name='_uuid' AND c.column_name ~ '(podcast|episode|target)_ids$')
        OR (c.column_name IN('spotify_id','spotify_url','apple_url','apple_id') AND c.data_type IN('text','character varying','bigint','integer'))
      ) ORDER BY c.table_name,c.column_name
  LOOP
    -- The one new minimal blocklist row has a feed identity by design, not content.
    IF q.table_name='podcast_feed_blocklist' THEN CONTINUE; END IF;
    SELECT predicate INTO pred FROM pg_temp.fp_spec WHERE table_name=q.table_name;
    IF q.udt_name='_uuid' THEN
      test:=format('%L::uuid=ANY(%I)',scoped_id,q.column_name);
    ELSIF q.column_name='spotify_id' THEN
      test:=format('%I::text COLLATE "C"=%L',q.column_name,scoped_spotify);
    ELSIF q.column_name='apple_id' THEN
      test:=format('%I::text=%L',q.column_name,scoped_apple);
    ELSIF q.column_name='spotify_url' THEN
      test:=format('substring(btrim(%I::text) from %L) COLLATE "C"=%L',q.column_name,'(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)',scoped_spotify);
    ELSIF q.column_name='apple_url' THEN
      test:=format('substring(btrim(%I::text) from %L)=%L',q.column_name,'(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)',scoped_apple);
    ELSIF q.column_name IN('rss_url','publisher_feed_url','rss_url_key','rss_url_norm') THEN
      test:=format('public.feed_url_key_v1(%I) IN (SELECT key FROM pg_temp.fp_feeds) OR %I IN (SELECT key FROM pg_temp.fp_feeds)',q.column_name,q.column_name);
    ELSE
      test:=format('%I=%L::%s',q.column_name,scoped_id,CASE q.data_type WHEN 'uuid' THEN 'uuid' ELSE 'text' END);
    END IF;
    -- Array references are always a separate review. No whole-entity deletion.
    EXECUTE format('SELECT count(*) FROM public.%I WHERE (%s)%s',q.table_name,test,
        CASE WHEN p_after OR pred IS NULL OR q.udt_name='_uuid' THEN ''
          ELSE ' AND NOT COALESCE(('||pred||'),false)' END) INTO n;
    IF n>0 THEN RAISE EXCEPTION 'unexpected direct or mixed reference %.% count=%',q.table_name,q.column_name,n; END IF;
  END LOOP;
END $refs$;


CREATE FUNCTION pg_temp.ff_snapshot_now() RETURNS TABLE(k text,v text)
LANGUAGE plpgsql SET search_path=public,pg_temp AS $snap$
DECLARE q record; n bigint; h text;
BEGIN
  -- Current exact affected rows. Full-row hashes, not exported content.
  FOR q IN SELECT s.table_name,s.predicate FROM fp_spec s ORDER BY s.table_name LOOP
    EXECUTE format('SELECT count(*),md5(coalesce(string_agg(to_jsonb(x)::text,chr(10) ORDER BY to_jsonb(x)::text),'''')) FROM public.%I x WHERE (%s)',q.table_name,q.predicate) INTO n,h;
    k:='scope:'||q.table_name; v:=n::text||':'||h; RETURN NEXT;
  END LOOP;
  FOR q IN SELECT t FROM ff_tables ORDER BY t LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',q.t) INTO n;
    k:='table_count:'||q.t;v:=n::text; RETURN NEXT;
  END LOOP;
  k:='accepted_hu'; SELECT count(*)::text||':'||md5(coalesce(string_agg(id::text||':'||language_decision||':'||is_hungarian::text,',' ORDER BY id),'')) INTO v FROM public.podcasts WHERE language_decision='accept_hungarian'; RETURN NEXT;
  k:='accepted_episode_count'; SELECT count(*)::text INTO v FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE p.language_decision='accept_hungarian'; RETURN NEXT;
  k:='blocks'; SELECT count(*)::text||':'||md5(coalesce(string_agg(md5(to_jsonb(b)::text),',' ORDER BY rss_url_key),'')) INTO v FROM public.podcast_feed_blocklist b; RETURN NEXT;
  k:='target_blocks'; SELECT count(*)::text INTO v FROM public.podcast_feed_blocklist WHERE rss_url_key IN(SELECT key FROM fp_feeds) OR apple_show_key='1836497887' OR spotify_show_key='7jVjHrQJCbgruHkhrFi94A'; RETURN NEXT;
  k:='ledger'; SELECT md5(jsonb_build_array(count(*),sum(greatest(reserved_usd,coalesce(actual_usd,0))))::text) INTO v FROM public.external_ai_budget_ledger; RETURN NEXT;
  k:='jobs'; SELECT jsonb_build_array((SELECT count(*) FROM public.rss_wave2_jobs),(SELECT count(*) FROM public.rss_wave2_items),(SELECT count(*) FROM public.ai_enrichment_jobs))::text INTO v; RETURN NEXT;
  k:='existing_table_acl_rls'; SELECT md5(coalesce(string_agg(concat_ws(':',c.relname,c.relowner::text,coalesce(c.relacl::text,'NULL'),c.relrowsecurity::text,c.relforcerowsecurity::text),',' ORDER BY c.relname),'')) INTO v FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND (c.relname IN(SELECT t FROM ff_tables) OR c.relname IN('episodes','podcast_feed_blocklist','rss_wave2_jobs','rss_wave2_items','external_ai_budget_ledger')); RETURN NEXT;
  k:='existing_policies'; SELECT md5(coalesce(string_agg(concat_ws(':',c.relname,p.polname,p.polcmd::text,p.polpermissive::text,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)),',' ORDER BY c.relname,p.polname),'')) INTO v FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND (c.relname IN(SELECT t FROM ff_tables) OR c.relname IN('episodes','podcast_feed_blocklist','rss_wave2_jobs','rss_wave2_items','external_ai_budget_ledger')); RETURN NEXT;
  k:='existing_triggers'; SELECT md5(coalesce(string_agg(concat_ws(':',c.relname,t.tgname,t.tgenabled::text,pg_get_triggerdef(t.oid)),',' ORDER BY c.relname,t.tgname),'')) INTO v FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND t.tgname<>'zz_r19_david_senra_exact_late_writer_fence' AND (c.relname IN(SELECT t FROM ff_tables) OR c.relname IN('episodes','podcast_feed_blocklist')); RETURN NEXT;
  k:='r19_functions'; SELECT md5(coalesce(string_agg(concat_ws(':',p.proname,p.proowner::text,coalesce(p.proacl::text,'NULL'),pg_get_functiondef(p.oid)),',' ORDER BY p.proname),'')) INTO v FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace WHERE ns.nspname='public' AND p.oid IN('public.skip_blocked_podcast_feed_v1()'::regprocedure,'public.skip_foreign_episode_ingest_v1()'::regprocedure,'public.feed_url_key_v1(text)'::regprocedure); RETURN NEXT;
END $snap$;

DO $before$
DECLARE q record; n bigint; h text;
BEGIN
  IF to_regprocedure('public.r19_david_senra_exact_late_write_fence_v1()') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='zz_r19_david_senra_exact_late_writer_fence') OR to_regclass('public.foreign_show_identity_blocks_v1') IS NOT NULL THEN RAISE EXCEPTION 'existing fence or obsolete provider table; stop'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.skip_blocked_podcast_feed_v1()'::regprocedure) IS DISTINCT FROM '376d32311eda15ed506a98f4871fdd99' OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.skip_foreign_episode_ingest_v1()'::regprocedure) IS DISTINCT FROM 'ade484f6eaa208296f152771c8a98081' OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.feed_url_key_v1(text)'::regprocedure) IS DISTINCT FROM '763c496ea0d0418850822ae692e35538' THEN RAISE EXCEPTION 'deployed R19 drift'; END IF;
  PERFORM 1 FROM public.podcasts WHERE id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid AND language_decision='reject_foreign' AND is_hungarian=false AND language_evidence->'manual_correction'->>'audit_verdict'='foreign_verified' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'owner exact manually verified foreign show scope changed'; END IF;
  INSERT INTO ff_snapshot SELECT * FROM pg_temp.ff_snapshot_now();
  FOR q IN SELECT s.table_name,e.n,e.h FROM fp_spec s LEFT JOIN fp_expected e USING(table_name) LOOP
    IF (SELECT v FROM ff_snapshot WHERE k='scope:'||q.table_name) IS DISTINCT FROM coalesce(q.n,0)::text||':'||coalesce(q.h,md5('')) THEN RAISE EXCEPTION 'scope hash drift before fence %',q.table_name; END IF;
  END LOOP;
  IF (SELECT v FROM ff_snapshot WHERE k='target_blocks')<>'0' THEN RAISE EXCEPTION 'target block already exists'; END IF;
END $before$;

-- BEGIN EXACT INSTALL CANDIDATE (must byte-match the separate reviewed file)
-- Exact David Senra late-writer fence INSTALL CANDIDATE (not a migration).
-- DO NOT execute directly. Rehearse once in a managed rollback-only transaction,
-- compare actual before/after ACL, triggers and all data, then obtain specific
-- release approval and use the supported recorded migration workflow.
-- No data changes, no new table, no role, no blocklist mutation. Fixed exact
-- old UUID and two directly verified feed/Apple/Spotify keys only; no names,
-- publisher domains, channel matches, accepted-HU catalogue or mixed arrays.
CREATE FUNCTION public.r19_david_senra_exact_late_write_fence_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $fence$
BEGIN
  -- Trigger WHEN clause is the complete, exact scope. Other rows never call us.
  -- Return NULL rather than raising an error: a multi-row writer keeps unrelated
  -- rows and no stale target payload or error retry is created by this trigger.
  RETURN NULL;
END $fence$;
REVOKE ALL ON FUNCTION public.r19_david_senra_exact_late_write_fence_v1() FROM PUBLIC,anon,authenticated,readonly_codex;

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcasts FOR EACH ROW
WHEN (NEW.id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid OR public.feed_url_key_v1(NEW.rss_url) IN ('https://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra') OR public.feed_url_key_v1(NEW.publisher_feed_url) IN ('https://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra') OR NEW.spotify_id COLLATE "C"='7jVjHrQJCbgruHkhrFi94A' OR substring(btrim(NEW.spotify_url) from '(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)') COLLATE "C"='7jVjHrQJCbgruHkhrFi94A' OR substring(btrim(NEW.apple_url) from '(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)')='1836497887')
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.pi_feed_staging FOR EACH ROW
WHEN (public.feed_url_key_v1(NEW.rss_url) IN ('https://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra'))
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.discovery_queue FOR EACH ROW
WHEN (NEW.imported_podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid OR public.feed_url_key_v1(NEW.rss_url) IN ('https://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra'))
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_discovery_leads FOR EACH ROW
WHEN (NEW.known_podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid OR public.feed_url_key_v1(NEW.rss_url) IN ('https://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra') OR NEW.apple_id=1836497887 OR NEW.spotify_id COLLATE "C"='7jVjHrQJCbgruHkhrFi94A' OR NEW.lead_key IN ('rss:feeds.megaphone.fm/david-senra','apple:1836497887','spotify:7jVjHrQJCbgruHkhrFi94A') OR (NEW.rss_url IS NULL AND (substring(btrim(NEW.website_url) from '(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)') COLLATE "C"='7jVjHrQJCbgruHkhrFi94A' OR substring(btrim(NEW.website_url) from '(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)')='1836497887')))
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_charts FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid OR (NEW.source='apple' AND NEW.raw_external_id='1836497887') OR (NEW.source='spotify' AND NEW.raw_external_id COLLATE "C"='7jVjHrQJCbgruHkhrFi94A') OR substring(btrim(NEW.raw_url) from '(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)') COLLATE "C"='7jVjHrQJCbgruHkhrFi94A' OR substring(btrim(NEW.raw_url) from '(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)')='1836497887')
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_language_review_queue FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid OR public.feed_url_key_v1(NEW.rss_url) IN ('https://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra'))
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_language_cleanup_log FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid OR public.feed_url_key_v1(NEW.rss_url) IN ('https://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra'))
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_embeddings FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_embedding_failures FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_youtube_candidates FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.rss_url_history FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.ai_enrichment_jobs FOR EACH ROW
WHEN (NEW.target_type='podcast' AND NEW.target_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.user_podcast_follows FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.player_events FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_channel_meta FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_youtube_candidate_recheck_state FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.podcast_youtube_first_party_state FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

CREATE TRIGGER zz_r19_david_senra_exact_late_writer_fence
BEFORE INSERT OR UPDATE ON public.youtube_episode_pair_claims FOR EACH ROW
WHEN (NEW.podcast_id='3b0711a3-2aff-45b9-bd12-efe67417e856'::uuid)
EXECUTE FUNCTION public.r19_david_senra_exact_late_write_fence_v1();

-- END EXACT INSTALL CANDIDATE

DO $after$
DECLARE q record; n bigint; probes integer:=0; actual_hashes jsonb; f_oid oid; changed text;
BEGIN
  SELECT oid INTO f_oid FROM pg_proc WHERE oid=to_regprocedure('public.r19_david_senra_exact_late_write_fence_v1()') AND NOT prosecdef AND md5(prosrc)='8c6d115dc0fa425f5901086ea40902c1';
  IF f_oid IS NULL OR EXISTS(SELECT 1 FROM (VALUES ('anon'),('authenticated'),('readonly_codex')) x(r) WHERE has_function_privilege(x.r,f_oid,'EXECUTE')) OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=f_oid AND a.grantee=0 AND a.privilege_type='EXECUTE') THEN RAISE EXCEPTION 'new exact fence function/ACL mismatch'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname='zz_r19_david_senra_exact_late_writer_fence')<>18 OR EXISTS(SELECT 1 FROM ff_tables x WHERE NOT EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relname=x.t AND t.tgname='zz_r19_david_senra_exact_late_writer_fence' AND t.tgfoid=f_oid AND t.tgenabled='O' AND t.tgqual IS NOT NULL AND t.tgtype=23 AND NOT t.tgisinternal)) THEN RAISE EXCEPTION 'exact trigger set mismatch'; END IF;
  -- Existing positive target rows: stale update must be a no-op (no insertion or deletion).
  FOR q IN SELECT s.table_name,s.predicate,e.n FROM fp_spec s JOIN fp_expected e USING(table_name) LOOP
    EXECUTE format('UPDATE public.%I SET %I=%I WHERE (%s)',q.table_name,CASE q.table_name WHEN 'podcasts' THEN 'id' WHEN 'pi_feed_staging' THEN 'rss_url' WHEN 'podcast_charts' THEN 'raw_external_id' ELSE 'podcast_id' END,CASE q.table_name WHEN 'podcasts' THEN 'id' WHEN 'pi_feed_staging' THEN 'rss_url' WHEN 'podcast_charts' THEN 'raw_external_id' ELSE 'podcast_id' END,q.predicate);
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>0 THEN RAISE EXCEPTION 'late target write survived on %',q.table_name; END IF;
    probes:=probes+1;
  END LOOP;
  SELECT string_agg(coalesce(a.k,b.k),',' ORDER BY coalesce(a.k,b.k)) INTO changed FROM ff_snapshot a FULL OUTER JOIN pg_temp.ff_snapshot_now() b USING(k) WHERE a.v IS DISTINCT FROM b.v;
  IF changed IS NOT NULL THEN RAISE EXCEPTION 'data/ACL/RLS/counter drift after fence %',changed; END IF;
  SELECT jsonb_object_agg(c.relname,md5(pg_get_triggerdef(t.oid))) INTO actual_hashes FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND t.tgname='zz_r19_david_senra_exact_late_writer_fence' AND t.tgfoid=f_oid;
  IF probes<>9 THEN RAISE EXCEPTION 'unexpected positive target probe count'; END IF;
  -- Actual trigger hashes are diagnostics for independent comparison and pinning,
  -- never a reason to skip reviewing the exact definitions against the installer.
  RAISE EXCEPTION 'FOREIGN_DAVID_R19_EXACT_FENCE_REHEARSAL_PASSED_ROLLBACK_REQUIRED shows=1 episodes=0 rows=12 triggers=18 no_op_updates=9 before_after_equal=true actual_trigger_hashes=%',actual_hashes;
END $after$;
ROLLBACK;
