-- Literary author guard + same-show episode alias checks (migration 0230).
-- Run with supabase--run_sql; everything is rolled back by the final RAISE.
-- Expected result: ERROR "ALL_PASS literary_author_and_same_show_alias" — any other error names the failing check.
-- Uses the real hand-corrected rows and the real same-show mappings; temporary rows exist only inside this transaction.
DO $t$
DECLARE
  show uuid := '6f43ae8a-ff84-4617-b9d2-c8ec73c9d8e3';
  api text := '{}';
  hu text := 'Ebben az adásban a szerző vendégként hosszan mesél a saját könyvéről és annak keletkezéséről.';
  e record; plain record; other record; pair record; mp record; x record; other_show_link record;
  n int; n2 int; r text; stranger uuid; ev jsonb;
BEGIN
  -- ---------- 1) lock rule ----------
  SELECT id, title, guid, ai_summary, seo_title, seo_description, people, mentioned, entity_extraction_evidence AS ev, podcast_id
    INTO e FROM episodes
   WHERE podcast_id = show AND entity_extraction_evidence->>'source' = 'editorial_literary_author_v1'
   ORDER BY id LIMIT 1;
  ASSERT e.id IS NOT NULL, 'T1 needs a real hand-corrected episode';
  ASSERT public.episode_editorial_author_locked_v1(e.ev, e.title, e.guid), 'T1 real row is locked';
  ASSERT public.episode_editorial_author_locked_v1(e.ev, normalize(e.title, NFD), e.guid), 'T1 NFD/NFC title is the same title';
  ASSERT NOT public.episode_editorial_author_locked_v1(e.ev, e.title || ' (új kiadás)', e.guid), 'T1 changed title releases';
  ASSERT NOT public.episode_editorial_author_locked_v1(e.ev, e.title, 'other-guid'), 'T1 changed guid releases';
  ASSERT NOT public.episode_editorial_author_locked_v1(jsonb_set(e.ev, '{source}', '"entity_backfill"'), e.title, e.guid), 'T1 other source is not locked';
  ASSERT NOT public.episode_editorial_author_locked_v1(NULL, e.title, e.guid), 'T1 null evidence';

  -- ---------- 2) pipeline writers cannot rewrite a locked row ----------
  PERFORM set_config('request.jwt.claims', api, true);
  UPDATE episodes SET ai_summary = hu, ai_summary_source = 'description', seo_title = 'A szerző mesél a könyvéről – interjú',
         seo_description = hu, people = ARRAY['Hamis Vendég'], mentioned = ARRAY['Másik Ember'],
         entity_extraction_evidence = '{"source":"entity_backfill","version":5,"person_mentions":[{"name":"Hamis Vendég","role":"speaker"}]}'::jsonb
   WHERE id = e.id;
  SELECT * INTO x FROM episodes WHERE id = e.id;
  ASSERT x.ai_summary IS NOT DISTINCT FROM e.ai_summary AND x.seo_title IS NOT DISTINCT FROM e.seo_title
     AND x.seo_description IS NOT DISTINCT FROM e.seo_description, 'T2 summary/SEO kept against a direct pipeline update';
  ASSERT x.people IS NOT DISTINCT FROM e.people AND x.mentioned IS NOT DISTINCT FROM e.mentioned
     AND x.entity_extraction_evidence = e.ev, 'T2 people/mentioned/evidence kept';
  -- the real writers
  PERFORM public.apply_episode_entities_v1(e.id, NULL,
    '{"people":["Hamis Vendég"],"mentioned":[],"entity_extraction_evidence":{"source":"entity_backfill","version":5}}'::jsonb, 'done', NULL);
  PERFORM public.apply_episode_seo_result_v1(e.id, NULL, 'description',
    jsonb_build_object('seo_title', 'Interjú a szerzővel', 'seo_description', hu, 'ai_summary', hu, 'ai_summary_source', 'description', 'people', ARRAY['Hamis Vendég']));
  SELECT * INTO x FROM episodes WHERE id = e.id;
  ASSERT x.ai_summary IS NOT DISTINCT FROM e.ai_summary AND x.seo_title IS NOT DISTINCT FROM e.seo_title
     AND x.seo_description IS NOT DISTINCT FROM e.seo_description AND x.people IS NOT DISTINCT FROM e.people
     AND x.entity_extraction_evidence = e.ev, 'T2 kept against apply_episode_entities_v1 / apply_episode_seo_result_v1';
  -- unrelated fields still update
  UPDATE episodes SET duration_seconds = 4242 WHERE id = e.id;
  ASSERT (SELECT duration_seconds = 4242 FROM episodes WHERE id = e.id), 'T2 unrelated field still writable';

  -- negative: an uncorrected episode of the same show and an episode of another show are not touched by the guard
  SELECT id INTO plain FROM episodes WHERE podcast_id = show
     AND coalesce(entity_extraction_evidence->>'source', '') <> 'editorial_literary_author_v1' ORDER BY id LIMIT 1;
  IF plain.id IS NOT NULL THEN
    UPDATE episodes SET ai_summary = hu, people = ARRAY['Teszt Ember'] WHERE id = plain.id;
    ASSERT (SELECT ai_summary = hu AND people = ARRAY['Teszt Ember'] FROM episodes WHERE id = plain.id), 'T2 uncorrected episode stays writable';
  END IF;
  SELECT ep.id INTO other FROM episodes ep JOIN podcasts p ON p.id = ep.podcast_id WHERE p.slug = 'portfolio' ORDER BY ep.published_at DESC NULLS LAST LIMIT 1;
  UPDATE episodes SET ai_summary = hu WHERE id = other.id;
  ASSERT (SELECT ai_summary = hu FROM episodes WHERE id = other.id), 'T2 other show stays writable';

  -- ---------- 3) manual correction stays possible ----------
  -- a) explicit opt-in inside an API request
  PERFORM set_config('podiverzum.editorial_author_write', 'on', true);
  UPDATE episodes SET ai_summary = hu WHERE id = e.id;
  ASSERT (SELECT ai_summary = hu FROM episodes WHERE id = e.id), 'T3 opt-in write lands';
  PERFORM set_config('podiverzum.editorial_author_write', '', true);
  -- b) re-stamped editorial evidence
  ev := e.ev || jsonb_build_object('revised_at', now());
  UPDATE episodes SET ai_summary = e.ai_summary, entity_extraction_evidence = ev WHERE id = e.id;
  ASSERT (SELECT ai_summary IS NOT DISTINCT FROM e.ai_summary AND entity_extraction_evidence = ev FROM episodes WHERE id = e.id), 'T3 editorial re-stamp lands';
  -- c) direct database session (no API context)
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE episodes SET seo_title = 'Kézi javítás a szerkesztőtől' WHERE id = e.id;
  ASSERT (SELECT seo_title = 'Kézi javítás a szerkesztőtől' FROM episodes WHERE id = e.id), 'T3 direct session write lands';
  UPDATE episodes SET seo_title = e.seo_title WHERE id = e.id;

  -- ---------- 4) a source change releases the lock ----------
  PERFORM set_config('request.jwt.claims', api, true);
  UPDATE episodes SET title = e.title || ' – új változat' WHERE id = e.id;
  UPDATE episodes SET ai_summary = hu WHERE id = e.id;
  ASSERT (SELECT ai_summary = hu FROM episodes WHERE id = e.id), 'T4 after a title change the row can be re-derived';
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE episodes SET title = e.title, ai_summary = e.ai_summary WHERE id = e.id;

  -- ---------- 5) no machine role row next to a settled author pair ----------
  SELECT m.person_id, m.episode_id, m.podcast_id, m.mention_type, m.role_type, m.relevance_status, m.validation_source
    INTO pair FROM person_episode_mentions m
   WHERE m.validation_source = 'chatgpt_editorial_author_v1' AND m.mention_type = 'author' ORDER BY m.id LIMIT 1;
  ASSERT pair.person_id IS NOT NULL, 'T5 needs a real settled author pair';
  ASSERT pair.role_type = 'mention', 'T5 author pair is a mention, not a participant';
  SELECT count(*) INTO n FROM person_episode_mentions WHERE person_id = pair.person_id AND episode_id = pair.episode_id;
  PERFORM set_config('request.jwt.claims', api, true);
  INSERT INTO person_episode_mentions (person_id, episode_id, podcast_id, mention_type, role_type, confidence, source, relevance_status)
    VALUES (pair.person_id, pair.episode_id, pair.podcast_id, 'guest', 'participant', 0.9, 'title', 'pending'),
           (pair.person_id, pair.episode_id, pair.podcast_id, 'host', 'participant', 0.5, 'rss_author', 'pending'),
           (pair.person_id, pair.episode_id, pair.podcast_id, 'mentioned', 'mention', 0.7, 'ai_summary', 'pending');
  SELECT count(*) INTO n2 FROM person_episode_mentions WHERE person_id = pair.person_id AND episode_id = pair.episode_id;
  ASSERT n2 = n, 'T5 machine guest/host/mention rows are dropped: ' || n || ' -> ' || n2;
  -- extractor-style upsert on the author row itself
  INSERT INTO person_episode_mentions (person_id, episode_id, podcast_id, mention_type, role_type, confidence, source, relevance_status)
    VALUES (pair.person_id, pair.episode_id, pair.podcast_id, 'author', 'participant', 0.9, 'title', 'pending')
    ON CONFLICT (person_id, episode_id, mention_type) DO UPDATE SET role_type = EXCLUDED.role_type, relevance_status = EXCLUDED.relevance_status, validation_source = NULL;
  ASSERT (SELECT role_type = 'mention' AND relevance_status = pair.relevance_status AND validation_source = 'chatgpt_editorial_author_v1'
            FROM person_episode_mentions WHERE person_id = pair.person_id AND episode_id = pair.episode_id AND mention_type = 'author'), 'T5 author row unchanged by an upsert';
  UPDATE person_episode_mentions SET role_type = 'participant', mention_type = 'guest', validation_source = 'ai'
   WHERE person_id = pair.person_id AND episode_id = pair.episode_id AND mention_type = 'author';
  ASSERT EXISTS (SELECT 1 FROM person_episode_mentions WHERE person_id = pair.person_id AND episode_id = pair.episode_id
                  AND mention_type = 'author' AND role_type = 'mention' AND validation_source = 'chatgpt_editorial_author_v1'), 'T5 author role cannot be rewritten by a machine update';
  -- negative: a reviewed row for the same pair, and another person on the same episode, are still accepted
  INSERT INTO person_episode_mentions (person_id, episode_id, podcast_id, mention_type, role_type, confidence, source, relevance_status, validation_source)
    VALUES (pair.person_id, pair.episode_id, pair.podcast_id, 'subject', 'subject', 1, 'manual', 'accepted', 'manual_test');
  ASSERT EXISTS (SELECT 1 FROM person_episode_mentions WHERE person_id = pair.person_id AND episode_id = pair.episode_id AND validation_source = 'manual_test'), 'T5 reviewed row for the same pair is accepted';
  SELECT pe.id INTO stranger FROM people pe
   WHERE pe.is_public AND NOT EXISTS (SELECT 1 FROM person_episode_mentions m WHERE m.person_id = pe.id AND m.episode_id = pair.episode_id)
     AND NOT EXISTS (SELECT 1 FROM person_identity_merge_rules r WHERE r.source_person_id = pe.id)
   ORDER BY pe.id LIMIT 1;
  INSERT INTO person_episode_mentions (person_id, episode_id, podcast_id, mention_type, role_type, confidence, source, relevance_status)
    VALUES (stranger, pair.episode_id, pair.podcast_id, 'mentioned', 'mention', 0.7, 'ai_summary', 'pending');
  ASSERT EXISTS (SELECT 1 FROM person_episode_mentions WHERE person_id = stranger AND episode_id = pair.episode_id), 'T5 other people are not blocked';
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------- 6) same-show alias redirects ----------
  SELECT count(*) INTO n FROM episode_canonical_mappings m WHERE m.status = 'active' AND m.alias_podcast_id = m.canonical_podcast_id AND m.alias_podcast_id = show;
  ASSERT n > 0, 'T6 needs real same-show mappings';
  FOR mp IN SELECT m.*, ae.slug AS ae_slug, ce.slug AS ce_slug, p.slug AS pslug,
                   ae.guid AS ag, ce.guid AS cg, ae.audio_url AS aa, ce.audio_url AS ca, ae.published_at AS ap, ce.published_at AS cp
              FROM episode_canonical_mappings m JOIN episodes ae ON ae.id = m.alias_episode_id
              JOIN episodes ce ON ce.id = m.canonical_episode_id JOIN podcasts p ON p.id = m.alias_podcast_id
             WHERE m.status = 'active' AND m.alias_podcast_id = m.canonical_podcast_id AND m.alias_podcast_id = show LOOP
    ASSERT mp.ag = mp.cg AND mp.ag <> '' AND mp.aa = mp.ca AND mp.ap = mp.cp AND mp.ae_slug <> mp.ce_slug, 'T6 real mapping is a true duplicate: ' || mp.ae_slug;
    SELECT * INTO x FROM public.resolve_podcast_redirect_v1(mp.pslug, mp.ae_slug);
    ASSERT x.redirect_path = '/podcast/' || mp.pslug || '/' || mp.ce_slug AND x.reason = 'same_show_duplicate_episode_alias'
       AND x.canonical_episode_id = mp.canonical_episode_id AND x.canonical_podcast_id = show, 'T6 alias redirects to the kept episode: ' || mp.ae_slug;
    ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1(mp.pslug, mp.ce_slug)), 'T6 kept episode does not redirect: ' || mp.ce_slug;
    ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1(mp.pslug, x.canonical_episode_slug)), 'T6 one hop only';
  END LOOP;
  SELECT m.*, ae.slug AS ae_slug, ce.slug AS ce_slug INTO mp FROM episode_canonical_mappings m
    JOIN episodes ae ON ae.id = m.alias_episode_id JOIN episodes ce ON ce.id = m.canonical_episode_id
   WHERE m.status = 'active' AND m.alias_podcast_id = m.canonical_podcast_id AND m.alias_podcast_id = show ORDER BY m.alias_episode_id LIMIT 1;
  -- negatives: show root, unknown slug, archive URL, another show
  ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1('aludj-el-szepen')), 'T6 show root does not redirect';
  ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1('aludj-el-szepen', 'nincs-ilyen-epizod')), 'T6 unknown slug';
  ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1('aludj-el-szepen', mp.ae_slug, 2025, 1)), 'T6 archive URL is not an episode alias';
  ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1('portfolio', mp.ae_slug)), 'T6 alias of one show does not redirect on another';
  -- cross-show logic unchanged
  SELECT m.alias_podcast_slug, m.alias_episode_slug, m.canonical_podcast_slug, m.canonical_episode_slug INTO other_show_link
    FROM episode_canonical_mappings m JOIN podcast_canonical_mappings pm ON pm.alias_podcast_id = m.alias_podcast_id AND pm.status = 'active'
   WHERE m.status = 'active' AND m.alias_podcast_id <> m.canonical_podcast_id ORDER BY m.alias_episode_id LIMIT 1;
  IF other_show_link.alias_podcast_slug IS NOT NULL THEN
    SELECT * INTO x FROM public.resolve_podcast_redirect_v1(other_show_link.alias_podcast_slug, other_show_link.alias_episode_slug);
    ASSERT x.reason = 'duplicate_episode_alias' AND x.redirect_path = '/podcast/' || other_show_link.canonical_podcast_slug || '/' || other_show_link.canonical_episode_slug, 'T6 cross-show episode alias unchanged';
    SELECT * INTO x FROM public.resolve_podcast_redirect_v1(other_show_link.alias_podcast_slug);
    ASSERT x.reason = 'duplicate_show_alias', 'T6 cross-show show alias unchanged';
  END IF;
  -- a reverted mapping no longer redirects
  UPDATE episode_canonical_mappings SET status = 'reverted' WHERE alias_episode_id = mp.alias_episode_id;
  ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1('aludj-el-szepen', mp.ae_slug)), 'T6 reverted mapping';
  UPDATE episode_canonical_mappings SET status = 'active' WHERE alias_episode_id = mp.alias_episode_id;
  -- a cycle (kept episode mapped back onto its alias) resolves to nothing instead of looping
  INSERT INTO episode_canonical_mappings (alias_episode_id, canonical_episode_id, alias_podcast_id, canonical_podcast_id,
      alias_podcast_slug, alias_episode_slug, canonical_podcast_slug, canonical_episode_slug, match_method, status)
    VALUES (mp.canonical_episode_id, mp.alias_episode_id, show, show, 'aludj-el-szepen', mp.ce_slug, 'aludj-el-szepen', mp.ae_slug, 'exact_guid', 'active');
  ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1('aludj-el-szepen', mp.ae_slug)), 'T6 cycle: alias side';
  ASSERT NOT EXISTS (SELECT 1 FROM public.resolve_podcast_redirect_v1('aludj-el-szepen', mp.ce_slug)), 'T6 cycle: kept side';
  DELETE FROM episode_canonical_mappings WHERE alias_episode_id = mp.canonical_episode_id;

  -- ---------- 7) archive leaves the alias out, keeps the kept episode ----------
  SELECT coalesce(sum(y.episode_count), 0) INTO n FROM public.get_podcast_archive_years_v1(show, 1) y;
  SELECT count(*) INTO n2 FROM episodes ep WHERE ep.podcast_id = show AND ep.published_at IS NOT NULL AND ep.published_at <= now()
     AND ep.is_prefetch_placeholder IS NOT TRUE
     AND NOT EXISTS (SELECT 1 FROM episode_canonical_mappings m WHERE m.alias_episode_id = ep.id AND m.status = 'active' AND m.alias_podcast_id = m.canonical_podcast_id);
  ASSERT n = n2, 'T7 year counts exclude aliases: ' || n || ' vs ' || n2;
  FOR mp IN SELECT m.alias_episode_id, m.canonical_episode_id, extract(year FROM ce.published_at AT TIME ZONE 'UTC')::int AS yr
              FROM episode_canonical_mappings m JOIN episodes ce ON ce.id = m.canonical_episode_id
             WHERE m.status = 'active' AND m.alias_podcast_id = m.canonical_podcast_id AND m.alias_podcast_id = show LOOP
    ev := public.get_podcast_year_archive_page_v1('aludj-el-szepen', mp.yr, 1, 100);
    IF (ev->>'found')::boolean THEN
      ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(ev->'episodes') j WHERE (j->>'id')::uuid = mp.alias_episode_id), 'T7 alias is not on the archive page';
      ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(ev->'episodes') j WHERE (j->>'id')::uuid = mp.canonical_episode_id), 'T7 kept episode is on the archive page';
      ASSERT (ev->>'total_count')::int = (SELECT y.episode_count FROM public.get_podcast_archive_years_v1(show, 1) y WHERE y.year = mp.yr), 'T7 page total matches the year count';
    END IF;
  END LOOP;

  -- ---------- 8) privileges ----------
  ASSERT NOT has_function_privilege('anon', 'public.protect_editorial_author_episode_v1()', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.guard_editorial_author_mention_insert_v1()', 'EXECUTE'), 'T8 trigger functions are not callable';
  ASSERT has_function_privilege('anon', 'public.resolve_podcast_redirect_v1(text,text,integer,integer)', 'EXECUTE'), 'T8 redirect resolver stays public';

  RAISE EXCEPTION 'ALL_PASS literary_author_and_same_show_alias';
END $t$;
