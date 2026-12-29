-- Preparation: source CAS, explicit identities, active-work and cross-podcast guards.
DO $prepare$
DECLARE c record; cnt bigint; sh text; eh text; hh text;
BEGIN
  IF (SELECT count(*) FROM fp_scope) NOT BETWEEN 1 AND 5 OR (SELECT sum(eps) FROM fp_scope)>300 THEN RAISE EXCEPTION 'bounded scope invalid'; END IF;
  FOR c IN SELECT * FROM fp_scope ORDER BY id LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('foreign-show-purge:'||c.id::text,0));
    PERFORM 1 FROM public.podcasts WHERE id=c.id FOR UPDATE;
    PERFORM 1 FROM public.episodes WHERE podcast_id=c.id FOR UPDATE;
    SELECT md5(jsonb_build_array(p.id,p.title,p.description,p.rss_url,p.publisher_feed_url,p.spotify_id,p.apple_url,p.language_decision,p.is_hungarian,p.language_evidence,p.language_rejection_reason)::text) INTO sh
      FROM public.podcasts p WHERE p.id=c.id AND p.language_decision='reject_foreign' AND NOT p.is_hungarian
      AND ((NOT c.prior_manual AND NOT coalesce(p.language_evidence->'manual_correction'->>'preserve_manual_decision'='true',false))
      OR (c.prior_manual AND p.language_evidence->'manual_correction'->>'audit_verdict'='foreign_verified'
      AND p.language_evidence->'manual_correction'->>'verified_decision'='reject_foreign'
      AND p.language_evidence->'manual_correction'->>'reason'='Verified foreign publisher feed and real episode corpus; excluded from HU, retained without deletion under deployed manual-decision and cleanup protection.'));
    SELECT md5(coalesce(jsonb_agg(jsonb_build_array(e.id,e.title,e.description,e.guid,e.published_at,e.episode_url) ORDER BY e.id)::text,'[]')),count(*) INTO eh,cnt FROM public.episodes e WHERE e.podcast_id=c.id;
    SELECT md5(coalesce(jsonb_agg(jsonb_build_array(h.id,h.old_url,h.new_url) ORDER BY h.id)::text,'[]')) INTO hh FROM public.rss_url_history h WHERE h.podcast_id=c.id;
    IF sh IS DISTINCT FROM c.show_hash OR eh IS DISTINCT FROM c.source_hash OR hh IS DISTINCT FROM c.history_hash OR cnt<>c.eps THEN RAISE EXCEPTION 'source/episode/history CAS drift %',c.id; END IF;
  END LOOP;
  INSERT INTO fp_episodes SELECT id FROM public.episodes WHERE podcast_id IN(SELECT id FROM fp_scope);
  IF EXISTS(SELECT 1 FROM public.podcasts p JOIN fp_scope s ON s.id=p.id WHERE nullif(public.feed_url_key_v1(p.rss_url),'') IS NULL) THEN RAISE EXCEPTION 'missing exact feed key'; END IF;
  INSERT INTO fp_feeds SELECT DISTINCT public.feed_url_key_v1(rss_url) FROM public.podcasts WHERE id IN(SELECT id FROM fp_scope);
  INSERT INTO fp_feeds SELECT DISTINCT public.feed_url_key_v1(publisher_feed_url) FROM public.podcasts WHERE id IN(SELECT id FROM fp_scope) AND nullif(public.feed_url_key_v1(publisher_feed_url),'') IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO fp_feeds SELECT DISTINCT public.feed_url_key_v1(v.url) FROM public.rss_url_history h CROSS JOIN LATERAL(VALUES(h.old_url),(h.new_url)) v(url) WHERE h.podcast_id IN(SELECT id FROM fp_scope) AND h.reason IN('http_redirect','itunes_new_feed_url') AND nullif(public.feed_url_key_v1(v.url),'') IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO fp_unverified SELECT DISTINCT h.podcast_id,'history_alias',public.feed_url_key_v1(v.url) FROM public.rss_url_history h CROSS JOIN LATERAL(VALUES(h.old_url),(h.new_url)) v(url) WHERE h.podcast_id IN(SELECT id FROM fp_scope) AND h.reason NOT IN('http_redirect','itunes_new_feed_url') AND nullif(public.feed_url_key_v1(v.url),'') IS NOT NULL AND public.feed_url_key_v1(v.url) NOT IN(SELECT key FROM fp_feeds);
  INSERT INTO fp_provider SELECT 'apple_show',apple_verified FROM fp_scope WHERE apple_verified IS NOT NULL UNION SELECT 'spotify_show',spotify_verified FROM fp_scope WHERE spotify_verified IS NOT NULL;
  INSERT INTO fp_unverified SELECT p.id,'spotify_show',p.spotify_id FROM public.podcasts p JOIN fp_scope s ON s.id=p.id WHERE p.spotify_id IS NOT NULL AND p.spotify_id IS DISTINCT FROM s.spotify_verified;
  INSERT INTO fp_unverified SELECT p.id,'apple_show',substring(p.apple_url from '/id([0-9]+)(?:[/?#]|$)') FROM public.podcasts p JOIN fp_scope s ON s.id=p.id WHERE p.apple_url IS NOT NULL AND substring(p.apple_url from '/id([0-9]+)(?:[/?#]|$)') IS DISTINCT FROM s.apple_verified;
  IF EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id NOT IN(SELECT id FROM fp_scope) AND (public.feed_url_key_v1(p.rss_url) IN(SELECT key FROM fp_feeds) OR public.feed_url_key_v1(p.publisher_feed_url) IN(SELECT key FROM fp_feeds) OR p.spotify_id IN(SELECT key FROM fp_provider WHERE kind='spotify_show') OR substring(p.apple_url from '/id([0-9]+)(?:[/?#]|$)') IN(SELECT key FROM fp_provider WHERE kind='apple_show')))
    OR EXISTS(SELECT 1 FROM public.rss_url_history h WHERE h.podcast_id NOT IN(SELECT id FROM fp_scope) AND (public.feed_url_key_v1(h.old_url) IN(SELECT key FROM fp_feeds) OR public.feed_url_key_v1(h.new_url) IN(SELECT key FROM fp_feeds)))
    OR EXISTS(SELECT 1 FROM public.podcast_feed_blocklist WHERE rss_url_key IN(SELECT key FROM fp_feeds))
    OR EXISTS(SELECT 1 FROM public.foreign_show_identity_blocks_v1 b JOIN fp_provider p ON p.kind=b.identity_kind AND p.key=b.identity_key)
  THEN RAISE EXCEPTION 'shared or preexisting block identity'; END IF;

  -- Fence only the exact scoped work items against concurrent claim. Never pause a whole worker.
  PERFORM 1 FROM public.ai_enrichment_jobs WHERE target_id IN(SELECT id FROM fp_allids) FOR UPDATE;
  PERFORM 1 FROM public.legacy_editorial_review_items WHERE episode_id IN(SELECT id FROM fp_episodes) FOR UPDATE;
  PERFORM 1 FROM public.promo_editorial_review_items WHERE episode_id IN(SELECT id FROM fp_episodes) FOR UPDATE;
  PERFORM 1 FROM public.person_relevance_batch_items WHERE episode_id IN(SELECT id FROM fp_episodes) FOR UPDATE;
  PERFORM 1 FROM public.episode_enrichment_pilot_items WHERE episode_id IN(SELECT id FROM fp_episodes) FOR UPDATE;
  -- Pending/unknown work is never deleted. Terminal accounting jobs remain in place.
  IF EXISTS(SELECT 1 FROM public.ai_enrichment_jobs WHERE target_id IN(SELECT id FROM fp_allids) AND coalesce(status,'unknown') NOT IN('done','failed','cancelled','canceled'))
    OR EXISTS(SELECT 1 FROM public.legacy_editorial_review_items i LEFT JOIN public.legacy_editorial_review_jobs j ON j.id=i.job_id WHERE i.episode_id IN(SELECT id FROM fp_episodes) AND (j.id IS NULL OR coalesce(j.status,'unknown') NOT IN('ingested','aborted','failed','cancelled','canceled') OR j.lease_until>now()))
    OR EXISTS(SELECT 1 FROM public.promo_editorial_review_items i LEFT JOIN public.promo_editorial_review_jobs j ON j.id=i.job_id WHERE i.episode_id IN(SELECT id FROM fp_episodes) AND (j.id IS NULL OR coalesce(j.status,'unknown') NOT IN('ingested','aborted','failed','cancelled','canceled') OR j.lease_until>now()))
    OR EXISTS(SELECT 1 FROM public.person_relevance_batch_items i LEFT JOIN public.person_relevance_batch_jobs j ON j.id=i.job_id WHERE i.episode_id IN(SELECT id FROM fp_episodes) AND (j.id IS NULL OR coalesce(j.status,'unknown') NOT IN('ingested','aborted','failed','cancelled','canceled') OR j.lease_until>now()))
    OR EXISTS(SELECT 1 FROM public.episode_enrichment_pilot_items i LEFT JOIN public.episode_enrichment_pilot_jobs j ON j.id=i.job_id WHERE i.episode_id IN(SELECT id FROM fp_episodes) AND (j.id IS NULL OR coalesce(j.status,'unknown') NOT IN('ingested','aborted','failed','cancelled','canceled') OR j.lease_until>now()))
  THEN RAISE EXCEPTION 'active/pending provider item or lease'; END IF;
  IF EXISTS(SELECT 1 FROM public.podcast_canonical_mappings m WHERE (m.alias_podcast_id IN(SELECT id FROM fp_scope)) <> (m.canonical_podcast_id IN(SELECT id FROM fp_scope)))
    OR EXISTS(SELECT 1 FROM public.episode_canonical_mappings m WHERE (m.alias_episode_id IN(SELECT id FROM fp_episodes)) <> (m.canonical_episode_id IN(SELECT id FROM fp_episodes)))
    OR EXISTS(SELECT 1 FROM public.episode_podcast_reassignments m WHERE (m.episode_id IN(SELECT id FROM fp_episodes) OR m.from_podcast_id IN(SELECT id FROM fp_scope) OR m.to_podcast_id IN(SELECT id FROM fp_scope)) AND NOT coalesce((m.episode_id IN(SELECT id FROM fp_episodes) AND m.from_podcast_id IN(SELECT id FROM fp_scope) AND m.to_podcast_id IN(SELECT id FROM fp_scope)),false))
  THEN RAISE EXCEPTION 'cross-show canonical/reassignment relation'; END IF;
  -- Candidate and rejected links are associations, never foreign video proof.
  INSERT INTO fp_videos SELECT DISTINCT youtube_video_id FROM public.episode_youtube_links WHERE episode_id IN(SELECT id FROM fp_episodes) AND status='confirmed' AND youtube_video_id IS NOT NULL UNION SELECT DISTINCT youtube_video_id FROM public.episodes WHERE id IN(SELECT id FROM fp_episodes) AND youtube_video_id IS NOT NULL;
  IF EXISTS(SELECT 1 FROM public.episodes WHERE id NOT IN(SELECT id FROM fp_episodes) AND youtube_video_id IN(SELECT key FROM fp_videos))
    OR EXISTS(SELECT 1 FROM public.episode_youtube_links WHERE episode_id NOT IN(SELECT id FROM fp_episodes) AND youtube_video_id IN(SELECT key FROM fp_videos))
    OR EXISTS(SELECT 1 FROM public.trendradar_video_inventory WHERE youtube_video_id IN(SELECT key FROM fp_videos) AND ((attributed_episode_id IS NOT NULL AND attributed_episode_id NOT IN(SELECT id FROM fp_episodes)) OR (attributed_podcast_id IS NOT NULL AND attributed_podcast_id NOT IN(SELECT id FROM fp_scope))))
    OR EXISTS(SELECT 1 FROM public.trendradar_video_inventory WHERE (attributed_episode_id IN(SELECT id FROM fp_episodes) OR attributed_podcast_id IN(SELECT id FROM fp_scope)) AND youtube_video_id NOT IN(SELECT key FROM fp_videos))
  THEN RAISE EXCEPTION 'shared or unconfirmed video identity'; END IF;
  INSERT INTO fp_old_show_ids SELECT id FROM fp_scope UNION SELECT id FROM public.foreign_purge_backup_20261007 WHERE public.feed_url_key_v1(rss_url) IN(SELECT key FROM fp_feeds) UNION SELECT id FROM public.foreign_purge_backup_20261013_podcasts WHERE public.feed_url_key_v1(rss_url) IN(SELECT key FROM fp_feeds);
  INSERT INTO fp_packs SELECT id FROM public.person_evidence_packs WHERE episode_id IN(SELECT id FROM fp_episodes);
  INSERT INTO fp_credit_rules SELECT id FROM public.person_episode_credit_rules WHERE podcast_id IN(SELECT id FROM fp_scope);
  INSERT INTO fp_host_rules SELECT id FROM public.person_host_rules WHERE podcast_id IN(SELECT id FROM fp_scope);
  INSERT INTO fp_series_rules SELECT id FROM public.trendradar_series_rules WHERE podcast_id IN(SELECT id FROM fp_scope);
  IF EXISTS(SELECT 1 FROM public.person_episode_credit_resolutions WHERE rule_id IN(SELECT id FROM fp_credit_rules) AND episode_id NOT IN(SELECT id FROM fp_episodes))
    OR EXISTS(SELECT 1 FROM public.person_host_rule_resolutions WHERE rule_id IN(SELECT id FROM fp_host_rules) AND episode_id NOT IN(SELECT id FROM fp_episodes))
    OR EXISTS(SELECT 1 FROM public.trendradar_video_reviews WHERE rule_id IN(SELECT id FROM fp_series_rules) AND podcast_id NOT IN(SELECT id FROM fp_scope))
  THEN RAISE EXCEPTION 'shared rule dependency'; END IF;
  INSERT INTO fp_people_control SELECT p.id,md5(to_jsonb(p)::text) FROM public.people p WHERE p.id IN(
    SELECT person_id FROM public.person_episode_mentions WHERE episode_id IN(SELECT id FROM fp_episodes)
    UNION SELECT person_id FROM public.person_podcast_map WHERE podcast_id IN(SELECT id FROM fp_scope)
    UNION SELECT person_id FROM public.person_show_credits WHERE podcast_id IN(SELECT id FROM fp_scope)
    UNION SELECT person_id FROM public.person_external_sources WHERE podcast_id IN(SELECT id FROM fp_scope) OR episode_id IN(SELECT id FROM fp_episodes)
    UNION SELECT person_id FROM public.person_evidence_packs WHERE episode_id IN(SELECT id FROM fp_episodes));
  INSERT INTO fp_entity_control SELECT 'organizations',o.id,md5(to_jsonb(o)::text) FROM public.organizations o WHERE o.id IN(SELECT organization_id FROM public.episode_organization_map WHERE episode_id IN(SELECT id FROM fp_episodes))
    UNION ALL SELECT 'topics',t.id,md5(to_jsonb(t)::text) FROM public.topics t WHERE t.id IN(SELECT topic_id FROM public.episode_topic_map WHERE episode_id IN(SELECT id FROM fp_episodes) UNION SELECT topic_id FROM public.podcast_topic_map WHERE podcast_id IN(SELECT id FROM fp_scope))
    UNION ALL SELECT 'topic_clusters',t.id,md5(to_jsonb(t)::text) FROM public.topic_clusters t WHERE t.id IN(SELECT cluster_id FROM public.episode_topic_cluster_map WHERE episode_id IN(SELECT id FROM fp_episodes));
END $prepare$;
