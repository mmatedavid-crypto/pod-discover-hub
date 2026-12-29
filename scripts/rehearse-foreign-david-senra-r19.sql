-- R19-compatible fixed-source rollback rehearsal; never a migration or live purge.
-- One reviewed David Senra show, zero episodes, 12 rows in nine scoped tables.
-- Run only in managed PostgreSQL transaction; deliberate final exception required.
-- A successful marker is rehearsal evidence only. Do not remove the marker/commit
-- or reuse this fixed scope for another show. A separately reviewed writer-fence,
-- recovery and exact approval/checkpoint plan is required before durable deletion.
BEGIN;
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
CREATE TEMP TABLE fp_fence_expected(table_name text primary key,h text not null) ON COMMIT DROP;
INSERT INTO fp_fence_expected VALUES
('ai_enrichment_jobs','33fcca8df51c36df94e66054b462ea93'),
('discovery_queue','867a234823307153fd2e00dba98f6048'),
('pi_feed_staging','eef38b5527eb3b1fad65c9e2615f0da3'),
('player_events','ca91b50cc61c6d53aa4f94f0b4e79cb8'),
('podcast_channel_meta','a94eeafd29b034c3d7623388d1c6ccff'),
('podcast_charts','db139947093205c68cc43c3b98db397f'),
('podcast_discovery_leads','7e611cc385d29117ed07b11d93de5ce7'),
('podcast_embedding_failures','28bf195f31b5c459e91e30fc5314d0c2'),
('podcast_embeddings','00cf12013320af6034b3592fdd7e6d57'),
('podcast_language_cleanup_log','4ab4e5f2f9a214b8a90bcbc7c8b34e5f'),
('podcast_language_review_queue','1d2be1eceb77cfb1398603c99f30c212'),
('podcast_youtube_candidate_recheck_state','3e113b6af1a2980835f23469021fd354'),
('podcast_youtube_candidates','bd0aa6ce7d46b2aca765382b1e1ec03e'),
('podcast_youtube_first_party_state','3c44c50e1b168292c0a66fb2ad74c97b'),
('podcasts','dcbebbd6f05d37c36c9cf27a53754a75'),
('rss_url_history','c1ffa75562fa61471483de549fd7a6d2'),
('user_podcast_follows','5afd5a2fd5cdcfd6bfc0c943cc2d3e95'),
('youtube_episode_pair_claims','fc8fc53659ec5d6f1fdc1747f954f693');
CREATE TEMP TABLE fp_backup(table_name text,row_data jsonb) ON COMMIT DROP;

-- Reference check expands only table names/typed column names from the catalogue.
-- Never auto-delete a discovered relation. Unknown or mixed reference aborts.
-- This is intentionally restricted to the zero-episode pilot, not generalized.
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

DO $rehearse$
DECLARE sid uuid:='3b0711a3-2aff-45b9-bd12-efe67417e856';
  feed text:='https://feeds.megaphone.fm/david-senra';
  apple_key text:='1836497887'; spotify_key text:='7jVjHrQJCbgruHkhrFi94A';
  q record; col record; n bigint; h text; old_n bigint; old_h text;
  removed bigint:=0; probes int:=0; probe_id uuid; probe record;
  old_accepted text; old_blocks text; old_ledger text; old_jobs text;
  new_accepted text; new_blocks text; new_ledger text; new_jobs text;
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.skip_blocked_podcast_feed_v1()'::regprocedure)
      IS DISTINCT FROM '376d32311eda15ed506a98f4871fdd99'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.skip_foreign_episode_ingest_v1()'::regprocedure)
      IS DISTINCT FROM 'ade484f6eaa208296f152771c8a98081'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.feed_url_key_v1(text)'::regprocedure) IS DISTINCT FROM '763c496ea0d0418850822ae692e35538'
    OR to_regclass('public.foreign_show_identity_blocks_v1') IS NOT NULL
  THEN RAISE EXCEPTION 'R19 deployed guard/source changed'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.r19_david_senra_exact_late_write_fence_v1()') AND NOT prosecdef) IS DISTINCT FROM '8c6d115dc0fa425f5901086ea40902c1' OR EXISTS(SELECT 1 FROM fp_fence_expected e WHERE NOT EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relname=e.table_name AND t.tgname='zz_r19_david_senra_exact_late_writer_fence' AND t.tgenabled='O' AND t.tgfoid=to_regprocedure('public.r19_david_senra_exact_late_write_fence_v1()') AND md5(pg_get_triggerdef(t.oid))=e.h)) THEN RAISE EXCEPTION 'exact late writer fence absent or definition drift'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('foreign-show-purge:'||sid::text,0));
  PERFORM 1 FROM public.podcasts WHERE id=sid FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=sid AND p.language_decision='reject_foreign' AND NOT p.is_hungarian
    AND p.rss_url=feed AND p.publisher_feed_url IS NULL
    AND p.spotify_id=spotify_key
    AND substring(btrim(p.spotify_url) from '(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)')=spotify_key
    AND substring(btrim(p.apple_url) from '(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)')=apple_key
    AND p.language_evidence->'manual_correction'->>'audit_verdict'='foreign_verified'
    AND p.language_evidence->'manual_correction'->>'verified_decision'='reject_foreign'
    AND p.language_evidence->'manual_correction'->'source_evidence'->>'language'='en'
    AND p.language_evidence->'manual_correction'->'source_evidence'->>'final_url'=feed
    AND p.language_evidence->'manual_correction'->>'reason'='Verified foreign publisher feed and real episode corpus; excluded from HU, retained without deletion under deployed manual-decision and cleanup protection.')
    OR EXISTS(SELECT 1 FROM public.episodes WHERE podcast_id=sid)
    OR EXISTS(SELECT 1 FROM public.rss_url_history WHERE podcast_id=sid)
  THEN RAISE EXCEPTION 'verified exact source or zero episode/history scope changed'; END IF;

  IF EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id<>sid AND (
      public.feed_url_key_v1(p.rss_url) IN (SELECT key FROM fp_feeds) OR public.feed_url_key_v1(p.publisher_feed_url) IN (SELECT key FROM fp_feeds)
      OR p.spotify_id COLLATE "C"=spotify_key COLLATE "C"
      OR substring(btrim(p.spotify_url) from '(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)') COLLATE "C"=spotify_key COLLATE "C"
      OR substring(btrim(p.apple_url) from '(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)')=apple_key))
    OR EXISTS(SELECT 1 FROM public.rss_url_history WHERE podcast_id<>sid AND (feed_url_key_v1(old_url) IN (SELECT key FROM fp_feeds) OR feed_url_key_v1(new_url) IN (SELECT key FROM fp_feeds)))
    OR EXISTS(SELECT 1 FROM public.podcast_feed_blocklist WHERE rss_url_key IN (SELECT key FROM fp_feeds) OR spotify_show_key=spotify_key OR apple_show_key=apple_key)
    OR EXISTS(SELECT 1 FROM public.podcast_spotify_snapshots WHERE spotify_id=spotify_key AND podcast_id IS DISTINCT FROM sid)
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261007 WHERE public.feed_url_key_v1(rss_url) IN (SELECT key FROM fp_feeds))
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261013_podcasts WHERE public.feed_url_key_v1(rss_url) IN (SELECT key FROM fp_feeds))
  THEN RAISE EXCEPTION 'shared/prior identity or source history; no change'; END IF;

  IF EXISTS(SELECT 1 FROM public.podcast_charts WHERE podcast_id IS NOT NULL AND podcast_id<>sid AND ((source='apple' AND raw_external_id=apple_key) OR (source='spotify' AND raw_external_id COLLATE "C"=spotify_key) OR substring(btrim(raw_url) from '(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)') COLLATE "C"=spotify_key OR substring(btrim(raw_url) from '(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)')=apple_key)) THEN RAISE EXCEPTION 'shared chart identity'; END IF;

  -- New FK to scoped metadata can reference an internal id invisible to the
  -- direct show-id scan. Abort rather than rely on cascading deletes.
  IF EXISTS(SELECT 1 FROM pg_constraint k JOIN pg_class parent ON parent.oid=k.confrelid
      JOIN pg_namespace pn ON pn.oid=parent.relnamespace
      WHERE k.contype='f' AND pn.nspname='public' AND parent.relname IN(SELECT table_name FROM fp_expected WHERE table_name<>'podcasts'))
  THEN RAISE EXCEPTION 'new incoming FK to scoped metadata; separate reviewed closure'; END IF;
  IF EXISTS(SELECT 1 FROM pg_constraint k JOIN pg_class parent ON parent.oid=k.confrelid JOIN pg_namespace pn ON pn.oid=parent.relnamespace
      JOIN pg_class ch ON ch.oid=k.conrelid JOIN pg_namespace cn ON cn.oid=ch.relnamespace
      WHERE k.contype='f' AND pn.nspname='public' AND parent.relname='podcasts'
      AND (cn.nspname<>'public' OR NOT ch.relname IN(SELECT table_name FROM fp_spec)
        OR cardinality(k.conkey)<>1 OR NOT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=ch.oid AND a.attnum=k.conkey[1] AND a.attname ~ '(^|_)podcast_id$')))
  THEN RAISE EXCEPTION 'unrecognized incoming FK to catalogue; separate reviewed closure'; END IF;

  -- This pilot has no targeted model jobs, even terminal ones. Never delete a
  -- job, queue item, or provider accounting entry merely because it was foreign.
  IF EXISTS(SELECT 1 FROM public.ai_enrichment_jobs WHERE target_id=sid)
    OR EXISTS(SELECT 1 FROM public.rss_wave2_items WHERE target_id=sid)
    OR EXISTS(SELECT 1 FROM public.podcast_youtube_candidate_recheck_state WHERE podcast_id=sid AND claimed_until>now())
    OR EXISTS(SELECT 1 FROM public.podcast_youtube_candidates WHERE podcast_id=sid AND status IS DISTINCT FROM 'candidate')
    OR EXISTS(SELECT 1 FROM public.pi_feed_staging WHERE public.feed_url_key_v1(rss_url) IN (SELECT key FROM fp_feeds) AND (processed IS DISTINCT FROM true OR decision IS DISTINCT FROM 'imported'))
    OR EXISTS(SELECT 1 FROM public.podcast_language_review_queue WHERE podcast_id=sid AND status IS DISTINCT FROM 'pending')
  THEN RAISE EXCEPTION 'scoped job changed, active/confirmed or work state not reviewed'; END IF;

  -- Mixed benchmark/analytics/cache rows are a hold rather than wholesale erase.
  IF EXISTS(SELECT 1 FROM public.search_benchmark_results WHERE top_results::text LIKE '%"'||sid::text||'"%')
    OR EXISTS(SELECT 1 FROM public.search_benchmark_competitors WHERE top_results::text LIKE '%"'||sid::text||'"%')
    OR EXISTS(SELECT 1 FROM public.search_quality_items WHERE results::text LIKE '%"'||sid::text||'"%')
    OR EXISTS(SELECT 1 FROM public.search_query_cache WHERE rerank::text LIKE '%"'||sid::text||'"%' OR understanding::text LIKE '%"'||sid::text||'"%')
    OR EXISTS(SELECT 1 FROM public.search_suggest_cache WHERE suggestions::text LIKE '%"'||sid::text||'"%')
    OR EXISTS(SELECT 1 FROM public.search_events WHERE catalog_anchors::text LIKE '%"'||sid::text||'"%')
  THEN RAISE EXCEPTION 'mixed benchmark/cache reference; separate reviewed cleanup'; END IF;
  -- Exact tokens in shared JSON/cache payloads are holds, never a reason to delete mixed records.
  FOR q IN SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND data_type IN ('json','jsonb','ARRAY') AND table_name IN ('search_benchmark_results','search_benchmark_competitors','search_quality_items','search_query_cache','search_suggest_cache','search_events','pipeline_runner_runs','entity_profiles','org_ai_review_jobs','person_ai_review_jobs','person_enrichment_jobs','podcast_discovery_leads','person_relevance_batch_jobs','ai_call_audit') LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I::text LIKE ANY($1)',q.table_name,q.column_name) INTO n USING ARRAY['%'||sid::text||'%','%feeds.megaphone.fm/david-senra%','%1836497887%','%'||spotify_key||'%'];
    IF n>0 THEN RAISE EXCEPTION 'mixed exact identity JSON/cache reference %.% count=%',q.table_name,q.column_name,n; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM public.podcast_discovery_leads WHERE lead_key IN ('rss:feeds.megaphone.fm/david-senra','apple:1836497887','spotify:7jVjHrQJCbgruHkhrFi94A') OR (rss_url IS NULL AND (substring(btrim(website_url) from '(?i)^https?://open[.]spotify[.]com/(?:intl-[a-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)') COLLATE "C"=spotify_key OR substring(btrim(website_url) from '(?i)^https?://podcasts[.]apple[.]com/(?:[A-Za-z]{2}/)?podcast/(?:[^/?#]+/)?id([0-9]+)(?:[/?#]|$)')=apple_key))) THEN RAISE EXCEPTION 'new exact discovery lead identity'; END IF;
  PERFORM pg_temp.fp_check_exact_refs(false);

  -- Verify all reviewed predicates, not only positive tables. Hashes are entire
  -- scoped rows, not just titles or foreign labels. Lock the actual positive rows.
  FOR q IN SELECT s.*,e.n expected_n,e.h expected_h FROM fp_spec s LEFT JOIN fp_expected e USING(table_name) ORDER BY s.table_name LOOP
    IF q.expected_n IS NOT NULL THEN
      EXECUTE format('INSERT INTO pg_temp.fp_backup SELECT %L,to_jsonb(x) FROM (SELECT * FROM public.%I WHERE (%s) FOR UPDATE) x',q.table_name,q.table_name,q.predicate);
      SELECT count(*),md5(coalesce(string_agg(row_data::text,E'\n' ORDER BY row_data::text),'')) INTO n,h FROM fp_backup WHERE table_name=q.table_name;
      IF n IS DISTINCT FROM q.expected_n OR h IS DISTINCT FROM q.expected_h THEN RAISE EXCEPTION 'planned row hash/count drift %',q.table_name; END IF;
      -- Leases on scoped rows must be expired; inspect only named timestamps.
      FOR col IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=q.table_name AND column_name IN ('lease_until','leased_until','lease_expires_at','claimed_until','locked_until','verify_claimed_until') AND data_type='timestamp with time zone'
      LOOP
        EXECUTE format('SELECT count(*) FROM public.%I WHERE (%s) AND %I>now()',q.table_name,q.predicate,col.column_name) INTO n;
        IF n>0 THEN RAISE EXCEPTION 'active scoped lease %',q.table_name; END IF;
      END LOOP;
    ELSE
      EXECUTE format('SELECT count(*) FROM public.%I WHERE (%s)',q.table_name,q.predicate) INTO n;
      IF n<>0 THEN RAISE EXCEPTION 'unreviewed scoped table % count=%',q.table_name,n; END IF;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM fp_backup)<>12 OR (SELECT count(*) FROM fp_expected)<>9 THEN RAISE EXCEPTION 'fixed canary scope mismatch'; END IF;
  SELECT md5(coalesce(string_agg(id::text||':'||language_decision||':'||is_hungarian::text,',' ORDER BY id),'')) INTO old_accepted FROM public.podcasts WHERE language_decision='accept_hungarian';
  SELECT md5(coalesce(string_agg(md5(to_jsonb(b)::text),',' ORDER BY rss_url_key),'')) INTO old_blocks FROM public.podcast_feed_blocklist b;
  SELECT md5(jsonb_build_array(count(*),sum(greatest(reserved_usd,coalesce(actual_usd,0))))::text) INTO old_ledger FROM public.external_ai_budget_ledger;
  SELECT md5(jsonb_build_array((SELECT count(*) FROM public.rss_wave2_jobs),(SELECT count(*) FROM public.rss_wave2_items),(SELECT count(*) FROM public.ai_enrichment_jobs))::text) INTO old_jobs;

  -- Minimal block row only: exact confirmed feed and provider keys. No title,
  -- content, prior evidence or account identity. Existing rows cannot be rewritten.
  INSERT INTO public.podcast_feed_blocklist(rss_url_key,rss_url,title,reason,blocked_by,spotify_show_key,apple_show_key)
    VALUES(feed,feed,NULL,'verified_foreign_purge_v1',NULL,spotify_key,apple_key),('http://feeds.megaphone.fm/david-senra','http://feeds.megaphone.fm/david-senra',NULL,'verified_foreign_purge_alias_v1',NULL,NULL,NULL);
  FOR q IN SELECT e.*,s.predicate FROM fp_expected e JOIN fp_spec s USING(table_name) ORDER BY delete_order,table_name LOOP
    EXECUTE format('DELETE FROM public.%I WHERE (%s)',q.table_name,q.predicate);
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>q.n THEN RAISE EXCEPTION 'exact scoped DELETE count mismatch %',q.table_name; END IF;
    removed:=removed+n;
  END LOOP;

  PERFORM pg_temp.fp_check_exact_refs(true);
  FOR q IN SELECT * FROM fp_spec ORDER BY table_name LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE (%s)',q.table_name,q.predicate) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'post-delete residue % count=%',q.table_name,n; END IF;
  END LOOP;
  IF removed<>12 OR (SELECT count(*) FROM public.podcast_feed_blocklist WHERE rss_url_key=feed
    AND rss_url=feed AND title IS NULL AND blocked_by IS NULL AND reason='verified_foreign_purge_v1'
    AND spotify_show_key=spotify_key AND apple_show_key=apple_key)<>1 OR (SELECT count(*) FROM public.podcast_feed_blocklist WHERE rss_url_key='http://feeds.megaphone.fm/david-senra' AND rss_url=rss_url_key AND title IS NULL AND blocked_by IS NULL AND reason='verified_foreign_purge_alias_v1' AND apple_show_key IS NULL AND spotify_show_key IS NULL)<>1 THEN RAISE EXCEPTION 'minimal suppression mismatch'; END IF;

  -- Genuine R19 insert trigger must deny all five exact admission forms, not
  -- merely the prior feed spelling. No synthetic row may survive.
  FOR probe IN SELECT * FROM (VALUES
      ('http://feeds.megaphone.fm/david-senra',NULL::text,NULL::text,NULL::text,NULL::text),
      (NULL::text,'http://feeds.megaphone.fm/david-senra',NULL::text,NULL::text,NULL::text),
      (feed,NULL::text,NULL::text,NULL::text,NULL::text),
      (NULL::text,feed,NULL::text,NULL::text,NULL::text),
      (NULL::text,NULL::text,spotify_key,NULL::text,NULL::text),
      (NULL::text,NULL::text,NULL::text,'http://open.spotify.com/intl-hu/show/'||spotify_key||'?si=fixture',NULL::text),
      (NULL::text,NULL::text,NULL::text,NULL::text,'https://podcasts.apple.com/us/podcast/fixture/id'||apple_key||'?i=1')
    ) AS p(rss,publisher,spotify_id,spotify_url,apple_url) LOOP
    probe_id:=gen_random_uuid();
    INSERT INTO public.podcasts(id,title,slug,rss_url,publisher_feed_url,spotify_id,spotify_url,apple_url)
      VALUES(probe_id,'rollback-only blocked identity probe','rollback-only-'||probe_id::text,probe.rss,probe.publisher,probe.spotify_id,probe.spotify_url,probe.apple_url);
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>0 OR EXISTS(SELECT 1 FROM public.podcasts WHERE id=probe_id) THEN RAISE EXCEPTION 'exact provider/feed reimport not blocked'; END IF;
    probes:=probes+1;
  END LOOP;

  INSERT INTO public.podcasts(id,title,slug) VALUES(sid,'rollback-only stale UUID','rollback-only-stale-uuid');
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'late writer guard missing'; END IF;
  probes:=probes+1;
  SELECT md5(coalesce(string_agg(id::text||':'||language_decision||':'||is_hungarian::text,',' ORDER BY id),'')) INTO new_accepted FROM public.podcasts WHERE language_decision='accept_hungarian';
  SELECT md5(coalesce(string_agg(md5(to_jsonb(b)::text),',' ORDER BY rss_url_key),'')) INTO new_blocks FROM public.podcast_feed_blocklist b WHERE rss_url_key NOT IN (SELECT key FROM fp_feeds);
  SELECT md5(jsonb_build_array(count(*),sum(greatest(reserved_usd,coalesce(actual_usd,0))))::text) INTO new_ledger FROM public.external_ai_budget_ledger;
  SELECT md5(jsonb_build_array((SELECT count(*) FROM public.rss_wave2_jobs),(SELECT count(*) FROM public.rss_wave2_items),(SELECT count(*) FROM public.ai_enrichment_jobs))::text) INTO new_jobs;
  IF new_accepted IS DISTINCT FROM old_accepted OR new_blocks IS DISTINCT FROM old_blocks
    OR new_ledger IS DISTINCT FROM old_ledger OR new_jobs IS DISTINCT FROM old_jobs
    OR probes<>8 THEN RAISE EXCEPTION 'unrelated accepted catalogue/blocklist/API state changed'; END IF;
  -- A deliberate exception makes this rehearsal non-committable. External
  -- managed operator MUST repeat the exact before/after hash reads after rollback.
  RAISE EXCEPTION 'FOREIGN_DAVID_SENRA_R19_REHEARSAL_PASSED_ROLLBACK_REQUIRED shows=1 episodes=0 rows=% probes=%',removed,probes;
END $rehearse$;
ROLLBACK;
