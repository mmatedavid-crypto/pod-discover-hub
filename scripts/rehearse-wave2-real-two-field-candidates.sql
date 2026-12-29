-- ROLLBACK-ONLY. Do not run as a committed migration or public release.
-- Two source-reviewed actual candidates; no model/provider requests.
-- Exact current ID, snapshot, old scalar fields, result and clean hash are pinned.
-- Requires external confirmation of live presentation registry and article overlays.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='60s';
DO $qa$
DECLARE m record; i rss_wave2_items; e episodes; a episodes;
  before_row jsonb; d_before jsonb; d_after jsonb; expected jsonb; next_fields jsonb;
  c jsonb; n integer; applied jsonb; undone jsonb; processed integer:=0;
BEGIN
 IF EXISTS(SELECT 1 FROM public.rss_wave2_jobs WHERE status <> 'ingested') THEN
  RAISE EXCEPTION 'wave2_open_jobs';
 END IF;
 FOR m IN SELECT * FROM (VALUES
   ('9f5974a5-bddd-467a-88d2-6e4ac43492b5'::uuid,'abe85a95-c514-440c-a092-a8038f23f04d'::uuid,'ai_summary',
    'f29589a1ce6e4ff9364e0b7fca86456f7d29dc5b86563ad548b647c0ca108d06',
    '8823042a698b480ac0581fbd62edeef6293904ed84c3c0a14530f4c4e0dd8229',
    'c568056f5582fe7845edf584b2fc480fc9b6294c4c6901059fca7bd094fabec6',
    '6f87e81d6f83f551e0d1c9b7c6adfccd120aeadfda87c48f10921b995ac70712'),
   ('3705768d-22dc-4281-9267-2249a9dd2746'::uuid,'1533e552-a341-494e-9377-123ed41e0245'::uuid,'seo_description',
    'e0ddfbb6f62e9d7e01e6c492630c47f18592bf73cd13b30162a8c1a4e04fdeb6',
    '369a59a55d77ad648ef923f6ee25b6bdfb12e3c350e06ad1a6da6485dd994498',
    '5743944767afe1be24a834dc9cc18f36eef6f25c3020269e8644506133b73e83',
    'ecbbf7ea636c88914c54d09d640e37200a0906b8129ff60dbcb1ddf653be40a6')
 ) AS v(id,podcast_id,field,fingerprint,result_sha,old_fields_sha,clean_hash) ORDER BY id
 LOOP
  IF NOT public.lock_legacy_editorial_extension_v1(m.id) THEN RAISE EXCEPTION 'missing_source_or_episode'; END IF;
  SELECT * INTO e FROM public.episodes WHERE id=m.id;
  SELECT * INTO i FROM public.rss_wave2_items WHERE target_id=m.id AND lane='episode' FOR SHARE;
  IF NOT FOUND OR i.status IS DISTINCT FROM 'proposed' OR i.fingerprint IS DISTINCT FROM m.fingerprint
    OR i.snapshot IS DISTINCT FROM public.rss_wave2_input_v1('episode',m.id)
    OR encode(sha256(convert_to(i.result::text,'UTF8')),'hex') IS DISTINCT FROM m.result_sha
    OR e.podcast_id IS DISTINCT FROM m.podcast_id OR e.ai_summary_source IS DISTINCT FROM 'description'
    OR EXISTS(SELECT 1 FROM public.episode_article_candidates WHERE episode_id=m.id)
    OR EXISTS(SELECT 1 FROM public.legacy_editorial_review_apply_log WHERE episode_id=m.id)
    OR EXISTS(SELECT 1 FROM public.promo_editorial_review_apply_log WHERE episode_id=m.id)
    OR EXISTS(SELECT 1 FROM public.ai_enrichment_jobs WHERE target_type='episode' AND target_id=m.id AND status NOT IN('done','failed'))
  THEN RAISE EXCEPTION 'source_proposal_or_protection_changed:%',m.id; END IF;
  before_row:=to_jsonb(e);
  SELECT to_jsonb(d) INTO d_before FROM public.episode_derivation_state d WHERE d.episode_id=m.id;
  expected:=jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source);
  IF encode(sha256(convert_to(expected::text,'UTF8')),'hex') IS DISTINCT FROM m.old_fields_sha THEN
   RAISE EXCEPTION 'old_fields_changed:%',m.id;
  END IF;
  SELECT count(*) INTO n FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'=m.field;
  IF n<>1 THEN RAISE EXCEPTION 'ambiguous_field_proposal:%',m.id; END IF;
  SELECT x INTO c FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'=m.field;
  IF c->>'action' IS DISTINCT FROM 'replace' OR c->>'old_value' IS DISTINCT FROM expected->>m.field
   OR c->>'replacement' IS NULL OR c->>'replacement'=expected->>m.field
   OR position(c->>'evidence' IN (i.snapshot->'source'->>(c->>'evidence_field'))) = 0
  THEN RAISE EXCEPTION 'field_or_evidence_changed:%',m.id; END IF;
  -- Independently reviewed adjustment: the original APUTEST proposal failed
  -- the unchanged production language guard because of English proper names.
  -- The 130-character replacement retains the publisher's chapter topics.
  IF m.id='3705768d-22dc-4281-9267-2249a9dd2746'::uuid THEN
   IF public.is_hungarianish_public_ai_text(c->>'replacement') IS DISTINCT FROM false
    OR position('GTA 6' IN (i.snapshot->'source'->>'description'))=0
    OR position('The Game Awards 2023' IN (i.snapshot->'source'->>'description'))=0
    OR position('KOTOR' IN (i.snapshot->'source'->>'description'))=0
    OR position('Fortnite The Big Bang Event' IN (i.snapshot->'source'->>'description'))=0
   THEN RAISE EXCEPTION 'reviewer_text_source_or_initial_guard_changed'; END IF;
   next_fields:=jsonb_set(expected,ARRAY[m.field],to_jsonb('Az APUTEST Podcast a GTA 6-ról, a 2023-as Game Awards díjátadóról, a KOTOR remake-jéről és a Fortnite Big Bang eseményéről beszél.'::text),false);
  ELSE
   next_fields:=jsonb_set(expected,ARRAY[m.field],to_jsonb(c->>'replacement'),false);
  END IF;
  IF public.is_hungarianish_public_ai_text(next_fields->>m.field) IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'reviewer_replacement_language_guard_failed:%',m.id;
  END IF;
  applied:=public.legacy_editorial_write_fields_preserving_state_v1(m.id,m.clean_hash,expected,next_fields);
  IF applied->>'outcome' IS DISTINCT FROM 'field_local_preserved' THEN RAISE EXCEPTION 'apply_failed:%',m.id; END IF;
  SELECT * INTO a FROM public.episodes WHERE id=m.id;
  IF jsonb_build_object('ai_summary',a.ai_summary,'seo_title',a.seo_title,'seo_description',a.seo_description,'ai_summary_source',a.ai_summary_source) IS DISTINCT FROM next_fields
    OR (to_jsonb(a)-ARRAY[m.field,'updated_at','search_text','search_tsv']) IS DISTINCT FROM (before_row-ARRAY[m.field,'updated_at','search_text','search_tsv'])
  THEN RAISE EXCEPTION 'apply_readback_changed_other_field:%',m.id; END IF;
  undone:=public.legacy_editorial_write_fields_preserving_state_v1(m.id,m.clean_hash,next_fields,expected);
  IF undone->>'outcome' IS DISTINCT FROM 'field_local_preserved' THEN RAISE EXCEPTION 'inverse_failed:%',m.id; END IF;
  SELECT * INTO a FROM public.episodes WHERE id=m.id;
  SELECT to_jsonb(d) INTO d_after FROM public.episode_derivation_state d WHERE d.episode_id=m.id;
  IF (to_jsonb(a)-'updated_at') IS DISTINCT FROM (before_row-'updated_at')
    OR d_after IS DISTINCT FROM d_before
    OR i.snapshot IS DISTINCT FROM public.rss_wave2_input_v1('episode',m.id)
  THEN RAISE EXCEPTION 'inverse_readback_failed:%',m.id; END IF;
  processed:=processed+1;
 END LOOP;
 IF processed<>2 THEN RAISE EXCEPTION 'rehearsal_missing_targets'; END IF;
 -- Deliberate aborted transaction ensures even timestamps are unchanged.
 RAISE EXCEPTION 'WAVE2_REAL_TWO_FIELD_REHEARSAL_PASSED_ROLLBACK_REQUIRED, processed=%',processed;
END $qa$;
ROLLBACK;
