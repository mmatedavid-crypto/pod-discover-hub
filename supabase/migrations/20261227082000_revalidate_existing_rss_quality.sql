-- Migration pending: needs Lovable agent to apply via supabase--migration.
-- A quality-only revalidation of exact historical RSS output. No text changes,
-- no auto enqueue, no historical-derivation claim, no paid requests.
CREATE TABLE IF NOT EXISTS public.existing_rss_quality_revalidation_log (
  batch_id uuid NOT NULL,
  episode_id uuid NOT NULL,
  source_hash text NOT NULL,
  cleaned_sha256 text NOT NULL,
  old_source_type text,
  old_quality_status text,
  old_quality_version text,
  old_quality_reasons text[],
  new_quality_status text NOT NULL,
  new_quality_version text NOT NULL,
  new_quality_reasons text[] NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  rolled_back_at timestamptz,
  PRIMARY KEY(batch_id,episode_id)
);
ALTER TABLE public.existing_rss_quality_revalidation_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.existing_rss_quality_revalidation_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.existing_rss_quality_revalidation_log TO service_role;

CREATE OR REPLACE FUNCTION public.existing_rss_quality_inputs_v1(p_ids uuid[])
RETURNS TABLE(episode_id uuid,raw text,cleaned_text text,cleaner_method text,source_hash text,source_type text,
  quality_status text,quality_version text,quality_reasons text[],ai_summary_source text,
  same_description_count bigint,protected boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT e.id, e.description,c.cleaned_text,c.cleaner_method,c.source_hash,c.source_type,c.quality_status,
    c.quality_version,c.quality_reasons,e.ai_summary_source,
    (SELECT count(*) FROM (SELECT 1 FROM episodes other WHERE other.podcast_id=e.podcast_id AND other.description=e.description LIMIT 3) s),
    (coalesce(e.is_prefetch_placeholder,false)
     OR coalesce(e.entity_extraction_evidence->>'source','')='editorial_literary_author_v1'
     OR coalesce(e.clean_text_status,'') IN ('pending','error')
     OR EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=e.id AND q.resolved_at IS NULL)
     OR EXISTS(SELECT 1 FROM episode_clean_text_repair_backups b WHERE b.episode_id=e.id AND b.rolled_back_at IS NULL))
  FROM (SELECT DISTINCT u.id FROM unnest(coalesce(p_ids,'{}'::uuid[])) u(id) ORDER BY u.id LIMIT 40) ids
  JOIN episodes e ON e.id=ids.id JOIN episode_clean_text c ON c.episode_id=e.id
  WHERE octet_length(coalesce(e.description,''))<=12000 AND octet_length(coalesce(c.cleaned_text,''))<=12000
  ORDER BY e.id
$$;
REVOKE ALL ON FUNCTION public.existing_rss_quality_inputs_v1(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.existing_rss_quality_inputs_v1(uuid[]) TO service_role;

-- The only caller is the admin edge function's pure deterministic gate. It
-- sends hashes and verdict, never new content. All DB inputs are checked
-- under row locks and conflicts abstain. No direct source or derived writes.
CREATE OR REPLACE FUNCTION public.apply_existing_rss_quality_v1(p_batch_id uuid,p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE it jsonb; e public.episodes%ROWTYPE; c public.episode_clean_text%ROWTYPE;
  v_raw text; v_clean_hash text; v_new_reasons text[]; v_prior_reasons text[];
  applied uuid[]:='{}'; skipped uuid[]:='{}'; ep uuid;
BEGIN
  IF p_batch_id IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items)>40 THEN
    RAISE EXCEPTION 'expected batch_id and at most 40 items';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('existing_rss_quality_revalidation_v1',0));
  FOR it IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'episode_id' LOOP
    ep := (it->>'episode_id')::uuid;
    BEGIN
      SELECT * INTO e FROM episodes WHERE id=ep FOR UPDATE NOWAIT;
      IF NOT FOUND THEN skipped:=array_append(skipped,ep); CONTINUE; END IF;
      SELECT * INTO c FROM episode_clean_text WHERE episode_id=ep FOR UPDATE NOWAIT;
      IF NOT FOUND THEN skipped:=array_append(skipped,ep); CONTINUE; END IF;
      v_raw:=btrim(coalesce(e.description,''));
      v_clean_hash:=encode(sha256(convert_to(coalesce(c.cleaned_text,''),'UTF8')),'hex');
      v_prior_reasons:=CASE WHEN jsonb_typeof(it->'expected_quality_reasons')='array'
        THEN ARRAY(SELECT jsonb_array_elements_text(it->'expected_quality_reasons')) ELSE NULL END;
      IF coalesce(e.is_prefetch_placeholder,false) OR coalesce(e.entity_extraction_evidence->>'source','')='editorial_literary_author_v1'
        OR e.ai_summary_source IS DISTINCT FROM 'description' OR coalesce(e.clean_text_status,'') IN ('pending','error')
        OR c.cleaner_method IS DISTINCT FROM 'deterministic_v4' OR c.quality_status IS NOT NULL
        OR (c.source_type IS NOT NULL AND c.source_type<>'rss') OR c.source_type IS DISTINCT FROM (it->>'expected_source_type')
        OR c.quality_version IS DISTINCT FROM (it->>'expected_quality_version') OR c.quality_reasons IS DISTINCT FROM v_prior_reasons
        OR c.source_hash IS NULL OR c.source_hash IS DISTINCT FROM (it->>'expected_source_hash')
        OR v_clean_hash IS DISTINCT FROM (it->>'expected_cleaned_sha256') OR v_raw='' OR octet_length(v_raw)>12000
        OR octet_length(coalesce(c.cleaned_text,''))>12000 OR length(btrim(coalesce(c.cleaned_text,'')))<40
        OR encode(sha256(convert_to(v_raw,'UTF8')),'hex') IS DISTINCT FROM (it->>'expected_raw_sha256')
        OR c.source_hash NOT IN (encode(sha256(convert_to('deterministic_v4::'||v_raw,'UTF8')),'hex'),encode(sha256(convert_to('deterministic_v4::rss::'||v_raw,'UTF8')),'hex'))
        OR (it->>'verdict') IS NULL OR (it->>'verdict') NOT IN ('valid','valid_short')
        OR (it->>'quality_version') IS DISTINCT FROM 'clean_text_quality_v1'
        OR (SELECT count(*) FROM (SELECT 1 FROM episodes other WHERE other.podcast_id=e.podcast_id AND other.description=e.description LIMIT 3) s)>=3
        OR EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=ep AND q.resolved_at IS NULL)
        OR EXISTS(SELECT 1 FROM episode_clean_text_repair_backups b WHERE b.episode_id=ep AND b.rolled_back_at IS NULL)
        OR EXISTS(SELECT 1 FROM existing_rss_quality_revalidation_log l WHERE l.episode_id=ep AND l.rolled_back_at IS NULL)
      THEN skipped:=array_append(skipped,ep); CONTINUE; END IF;
      v_new_reasons:=ARRAY(SELECT jsonb_array_elements_text(coalesce(it->'quality_reasons','[]'::jsonb)))||ARRAY['exact_current_rss_hash_and_deterministic_reproduction'];
      INSERT INTO existing_rss_quality_revalidation_log(batch_id,episode_id,source_hash,cleaned_sha256,old_source_type,old_quality_status,old_quality_version,
        old_quality_reasons,new_quality_status,new_quality_version,new_quality_reasons)
      VALUES(p_batch_id,ep,c.source_hash,v_clean_hash,c.source_type,c.quality_status,c.quality_version,c.quality_reasons,
        it->>'verdict',it->>'quality_version',v_new_reasons);
      UPDATE episode_clean_text SET source_type='rss',quality_status=it->>'verdict',
        quality_version=it->>'quality_version',quality_reasons=v_new_reasons WHERE episode_id=ep;
      applied:=array_append(applied,ep);
    EXCEPTION WHEN lock_not_available OR unique_violation THEN skipped:=array_append(skipped,ep);
    END;
  END LOOP;
  RETURN jsonb_build_object('applied',cardinality(applied),'applied_ids',applied,'skipped',cardinality(skipped),'skipped_ids',skipped,'batch_id',p_batch_id);
END $$;
REVOKE ALL ON FUNCTION public.apply_existing_rss_quality_v1(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_existing_rss_quality_v1(uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.rollback_existing_rss_quality_v1(p_batch_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.existing_rss_quality_revalidation_log%ROWTYPE; n integer:=0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('existing_rss_quality_revalidation_v1',0));
  FOR b IN SELECT * FROM existing_rss_quality_revalidation_log WHERE batch_id=p_batch_id AND rolled_back_at IS NULL ORDER BY episode_id FOR UPDATE LOOP
    UPDATE episode_clean_text c SET source_type=b.old_source_type,quality_status=b.old_quality_status,
      quality_version=b.old_quality_version,quality_reasons=b.old_quality_reasons
      WHERE c.episode_id=b.episode_id AND c.cleaner_method='deterministic_v4' AND c.source_hash=b.source_hash
      AND encode(sha256(convert_to(coalesce(c.cleaned_text,''),'UTF8')),'hex')=b.cleaned_sha256
      AND c.source_type='rss' AND c.quality_status=b.new_quality_status AND c.quality_version=b.new_quality_version
      AND c.quality_reasons IS NOT DISTINCT FROM b.new_quality_reasons;
    IF FOUND THEN
      UPDATE existing_rss_quality_revalidation_log SET rolled_back_at=now() WHERE batch_id=b.batch_id AND episode_id=b.episode_id;
      n:=n+1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('rolled_back',n,'batch_id',p_batch_id);
END $$;
REVOKE ALL ON FUNCTION public.rollback_existing_rss_quality_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_existing_rss_quality_v1(uuid) TO service_role;
