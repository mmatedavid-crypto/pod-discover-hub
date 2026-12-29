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

