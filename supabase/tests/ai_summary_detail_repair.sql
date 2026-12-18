-- Detail repair checks (run with supabase--run_sql; everything is rolled back by the final RAISE).
-- Expected result: ERROR "ALL_PASS ai_summary_detail_repair" — any other error names the failing check.
DO $t$
DECLARE
  w text := 'Ez egy hosszabb magyar mondat, amely az epizód tartalmát foglalja össze részletesen. ';
  old_s text; new_s text; pod uuid; e uuid; h text; r text; n int;
BEGIN
  old_s := btrim(repeat(w, 3));
  new_s := btrim(repeat(w, 4)) || ' A vendég Minta Mária volt.';
  SELECT id INTO pod FROM podcasts WHERE slug = 'portfolio';
  INSERT INTO episodes (podcast_id, title, slug, published_at, ai_summary, seo_title, seo_description)
    VALUES (pod, 'Teszt részletező javítás', 'test-sdr-' || gen_random_uuid(), now(), old_s, 'Cím', 'Leírás') RETURNING id INTO e;
  INSERT INTO episode_clean_text (episode_id, source_hash, cleaned_text, cleaner_method) VALUES (e, 'test', repeat(w, 20), 'deterministic_v4_test');
  SELECT public.clean_text_content_hash(cleaned_text) INTO h FROM episode_clean_text WHERE episode_id = e;

  -- 1) Guards: source version, expected text, unusable new text.
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, 'other', old_s, new_s) = 'skip_source_changed', 'T1 wrong version';
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, NULL, old_s, new_s) = 'skip_source_changed', 'T1 no version';
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, h, 'más szöveg', new_s) = 'skip_summary_changed', 'T1 wrong expected';
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, h, old_s, old_s) = 'skip_new_not_usable', 'T1 unchanged';
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, h, old_s, 'Rövid.') = 'skip_new_not_usable', 'T1 too short';
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, h, old_s, btrim(repeat(w, 4)) || '…') = 'skip_new_not_usable', 'T1 cut';
  ASSERT (SELECT ai_summary = old_s FROM episodes WHERE id = e), 'T1 nothing written';

  -- 2) Protected state is never touched.
  IF EXISTS (SELECT 1 FROM episode_derivation_state WHERE episode_id = e) THEN
    UPDATE episode_derivation_state SET seo_status = 'blocked' WHERE episode_id = e;
    ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, h, old_s, new_s) = 'skip_protected_state', 'T2 protected';
    UPDATE episode_derivation_state SET seo_status = 'current', seo_hash = h WHERE episode_id = e;
  END IF;

  -- 3) Apply: only the summary changes, the before-text is kept, a second repair is refused.
  r := public.apply_episode_summary_detail_repair_v1(e, NULL, h, old_s, new_s);
  ASSERT r = 'detail_repaired', 'T3 apply: ' || r;
  ASSERT (SELECT ai_summary = new_s AND seo_title = 'Cím' AND seo_description = 'Leírás' FROM episodes WHERE id = e), 'T3 only summary changed';
  ASSERT (SELECT before_summary = old_s AND after_summary = new_s AND used_hash = h AND undone_at IS NULL
          FROM episode_ai_summary_detail_repairs WHERE episode_id = e), 'T3 audit row';
  ASSERT NOT EXISTS (SELECT 1 FROM episode_derivation_state WHERE episode_id = e AND (seo_status <> 'current' OR seo_hash <> h)), 'T3 state kept';
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, h, new_s, new_s || ' Még egy mondat.') = 'skip_already_repaired', 'T3 once only';

  -- 4) Undo restores the exact old text; a later edit is not overwritten by undo.
  r := public.undo_episode_summary_detail_repair_v1(e);
  ASSERT r = 'undone' AND (SELECT ai_summary = old_s FROM episodes WHERE id = e), 'T4 undo: ' || r;
  ASSERT public.undo_episode_summary_detail_repair_v1(e) = 'skip_no_repair', 'T4 undo twice';
  r := public.apply_episode_summary_detail_repair_v1(e, NULL, h, old_s, new_s);
  ASSERT r = 'detail_repaired', 'T4 re-apply after undo: ' || r;
  UPDATE episodes SET ai_summary = 'Időközben más írta át ezt az összefoglalót.' WHERE id = e;
  ASSERT public.undo_episode_summary_detail_repair_v1(e) = 'skip_summary_changed', 'T4 undo must not overwrite a newer text';

  -- 5) Transcript-based episodes are out of scope.
  UPDATE episodes SET ai_summary = old_s, ai_summary_source = 'transcript' WHERE id = e;
  UPDATE episode_ai_summary_detail_repairs SET undone_at = now() WHERE episode_id = e AND undone_at IS NULL;
  ASSERT public.apply_episode_summary_detail_repair_v1(e, NULL, h, old_s, new_s) = 'skip_transcript_based', 'T5 transcript';

  -- 6) Access: service role only.
  ASSERT NOT has_function_privilege('anon', 'public.apply_episode_summary_detail_repair_v1(uuid,uuid,text,text,text)', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.enqueue_ai_summary_detail_repair_v1(integer,integer)', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.undo_episode_summary_detail_repair_v1(uuid)', 'EXECUTE')
     AND NOT has_table_privilege('anon', 'public.episode_ai_summary_detail_repairs', 'SELECT')
     AND NOT has_table_privilege('authenticated', 'public.episode_ai_summary_detail_repairs', 'SELECT'), 'T6 grants';

  RAISE EXCEPTION 'ALL_PASS ai_summary_detail_repair';
END $t$;
