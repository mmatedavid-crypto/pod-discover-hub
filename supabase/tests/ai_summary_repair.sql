-- Summary repair checks (run with supabase--run_sql; everything is rolled back by the final RAISE).
-- Expected result: ERROR "ALL_PASS ..." — any other error names the failing check.
DO $t$
DECLARE
  w text := 'Ez egy hosszabb magyar mondat, amely az epizód tartalmát foglalja össze részletesen. ';
  full_emoji text; cut_emoji text; pod uuid; e uuid; j uuid; r text; res jsonb; n int; h text;
BEGIN
  -- 1) UTF-16 exact cut: same vectors as src/test/summaryAndEpisodeImage.test.tsx (md5 from the original JS).
  ASSERT md5(public.seo_legacy_trim_280_v2(repeat(w, 5))) = '6a71bebce200be1a368bb5786d3785a2', 'T1 plain';
  ASSERT md5(public.seo_legacy_trim_280_v2('🎧🎙️ ' || repeat(w, 5))) = 'd778fc7484e9206e91714ef5ac5530f0', 'T1 emoji early';
  full_emoji := repeat('🎧 műsor ', 20) || repeat(w, 3);
  cut_emoji := public.seo_legacy_trim_280_v2(full_emoji);
  ASSERT md5(cut_emoji) = '3b40297410112e75ffad22b77e0a6823' AND length(cut_emoji) = 252 AND public.utf16_length_v1(cut_emoji) = 272, 'T1 emoji many';
  ASSERT public.seo_legacy_trim_280_v1(full_emoji) <> cut_emoji, 'T1 character-count cut should differ';
  ASSERT md5(public.seo_legacy_trim_280_v2(E'Első\u00a0rész\u2003második ' || repeat(w, 5))) = '98886f4701e179da308d62df22fdcdbf', 'T1 nbsp';
  ASSERT public.seo_legacy_trim_280_v2(repeat('x', 279) || '😀 folytatás következik még') IS NULL, 'T1 split pair must give no proof';

  -- 2) Restore of an emoji summary (missed by the character-count check), untracked episode.
  SELECT id INTO pod FROM podcasts WHERE slug = 'portfolio';
  INSERT INTO episodes (podcast_id, title, slug, published_at, ai_summary, seo_title, seo_description)
    VALUES (pod, 'Teszt összefoglaló', 'test-sr-' || gen_random_uuid(), now(), cut_emoji, 'Cím', 'Leírás') RETURNING id INTO e;
  INSERT INTO ai_enrichment_jobs (kind, target_type, target_id, input_hash, status, completed_at, result)
    VALUES ('seo_episode', 'episode', e, 'test-sr', 'done', now(), jsonb_build_object('parsed', jsonb_build_object('ai_summary', full_emoji))) RETURNING id INTO j;
  r := public.restore_truncated_ai_summary_v1(e, j);
  ASSERT r LIKE 'restored_%', 'T2 restore: ' || r;
  ASSERT (SELECT ai_summary = public.js_normalize_ws_v1(full_emoji) AND seo_title = 'Cím' AND seo_description = 'Leírás' FROM episodes WHERE id = e), 'T2 fields';
  ASSERT public.restore_truncated_ai_summary_v1(e, j) = 'skip_not_truncated', 'T2 repeat';
  r := public.undo_ai_summary_restore_v1(e);
  ASSERT r = 'undone' AND (SELECT ai_summary = cut_emoji FROM episodes WHERE id = e), 'T2 undo: ' || r;

  -- 3) A failure is recorded with its id and reason, is not counted as finished, and is retried.
  UPDATE ai_enrichment_jobs SET result = jsonb_build_object('parsed', jsonb_build_object('ai_summary', full_emoji)) WHERE id = j;
  INSERT INTO episode_ai_summary_restore_failures (episode_id, job_id, sqlstate, error, transient) VALUES (e, j, '40P01', 'deadlock detected', true);
  UPDATE app_settings SET value = value || jsonb_build_object('cursor', 'ffffffff-ffff-ffff-ffff-ffffffffffff') WHERE key = 'ai_summary_restore_progress';
  res := public.restore_truncated_ai_summaries_batch_v1(10);
  ASSERT (res->>'retried')::int >= 1 AND (res->>'unresolved_failures')::int = 0, 'T3 retry: ' || res::text;
  ASSERT (SELECT resolved_at IS NOT NULL AND resolution LIKE 'restored_%' FROM episode_ai_summary_restore_failures WHERE episode_id = e), 'T3 resolved';
  ASSERT (SELECT ai_summary = public.js_normalize_ws_v1(full_emoji) FROM episodes WHERE id = e), 'T3 restored on retry';
  INSERT INTO episode_ai_summary_restore_failures (episode_id, sqlstate, error, attempts) VALUES (gen_random_uuid(), 'P0001', 'x', 6);
  res := public.restore_truncated_ai_summaries_batch_v1(10);
  ASSERT (res->>'done')::boolean = false AND (res->>'scan_exhausted')::boolean AND (res->>'unresolved_failures')::int = 1, 'T3 unresolved must block done: ' || res::text;

  -- 4) Narrow regeneration: expected-text and clean-text version CAS, protected states untouched.
  INSERT INTO episodes (podcast_id, title, slug, published_at, ai_summary, seo_title, seo_description)
    VALUES (pod, 'Teszt javítás', 'test-sr-' || gen_random_uuid(), now(), cut_emoji, 'Cím2', 'Leírás2') RETURNING id INTO e;
  INSERT INTO episode_clean_text (episode_id, source_hash, cleaned_text, cleaner_method) VALUES (e, 'test', repeat(w, 4), 'deterministic_v4_test');
  SELECT public.clean_text_content_hash(cleaned_text) INTO h FROM episode_clean_text WHERE episode_id = e;
  ASSERT public.apply_episode_summary_repair_v1(e, NULL, 'other-version', cut_emoji, repeat(w, 6)) = 'skip_source_changed', 'T4 wrong version';
  ASSERT public.apply_episode_summary_repair_v1(e, NULL, NULL, cut_emoji, repeat(w, 6)) = 'skip_source_changed', 'T4 no version';
  ASSERT public.apply_episode_summary_repair_v1(e, NULL, h, 'valami más…', repeat(w, 6)) = 'skip_summary_changed', 'T4 wrong expected';
  ASSERT public.apply_episode_summary_repair_v1(e, NULL, h, cut_emoji, left(repeat(w, 6), 300) || '…') = 'skip_new_not_better', 'T4 still shortened';
  IF EXISTS (SELECT 1 FROM episode_derivation_state WHERE episode_id = e) THEN
    UPDATE episode_derivation_state SET seo_status = 'blocked' WHERE episode_id = e;
    ASSERT public.apply_episode_summary_repair_v1(e, NULL, h, cut_emoji, repeat(w, 6)) = 'skip_protected_state', 'T4 protected';
    UPDATE episode_derivation_state SET seo_status = 'current', seo_hash = h WHERE episode_id = e;
  END IF;
  r := public.apply_episode_summary_repair_v1(e, NULL, h, cut_emoji, repeat(w, 6));
  ASSERT r = 'regenerated', 'T4 apply: ' || r;
  ASSERT (SELECT ai_summary = btrim(repeat(w, 6)) AND seo_title = 'Cím2' AND seo_description = 'Leírás2' FROM episodes WHERE id = e), 'T4 only summary changed';
  ASSERT (SELECT tier = 'regenerated' AND before_summary = cut_emoji FROM episode_ai_summary_restore_backup WHERE episode_id = e), 'T4 backup';
  ASSERT NOT EXISTS (SELECT 1 FROM episode_derivation_state WHERE episode_id = e AND (seo_status <> 'current' OR seo_hash <> h)), 'T4 state kept';
  ASSERT public.apply_episode_summary_repair_v1(e, NULL, h, cut_emoji, repeat(w, 7)) = 'skip_summary_changed', 'T4 repeat';
  r := public.undo_ai_summary_restore_v1(e);
  ASSERT r = 'undone' AND (SELECT ai_summary = cut_emoji FROM episodes WHERE id = e), 'T4 undo: ' || r;

  RAISE EXCEPTION 'ALL_PASS ai_summary_repair';
END $t$;
