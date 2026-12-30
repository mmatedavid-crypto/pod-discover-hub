-- Keep recent positional tsvectors together. No raw text, transcript, or change of ranking.
-- Warm separately in bounded batches. Never hold DDL locks during backfill.
SET LOCAL lock_timeout='2s';
CREATE TABLE public.episode_recent_lex_v1 (
  episode_id uuid PRIMARY KEY REFERENCES public.episodes(id) ON UPDATE CASCADE ON DELETE CASCADE,
  published_at timestamptz NOT NULL,
  lexemes tsvector
) WITH (toast_tuple_target=7800);
REVOKE ALL ON TABLE public.episode_recent_lex_v1 FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
GRANT SELECT ON TABLE public.episode_recent_lex_v1 TO service_role, readonly_codex;
ALTER TABLE public.episode_recent_lex_v1 ENABLE ROW LEVEL SECURITY;
CREATE INDEX episode_recent_lex_date_v1 ON public.episode_recent_lex_v1(published_at DESC);

CREATE FUNCTION public.maintain_episode_recent_lex_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF TG_RELID <> 'public.episodes'::regclass THEN
    RAISE EXCEPTION 'Unexpected lexical source';
  END IF;
  IF NEW.published_at IS NULL OR NEW.published_at < now()-interval '400 days' THEN
    IF TG_OP='UPDATE' AND NEW.published_at IS DISTINCT FROM OLD.published_at THEN
      DELETE FROM public.episode_recent_lex_v1 WHERE episode_id=NEW.id;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at
    AND NEW.search_tsv IS NOT DISTINCT FROM OLD.search_tsv THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.episode_recent_lex_v1(episode_id,published_at,lexemes)
  VALUES (NEW.id,NEW.published_at,NEW.search_tsv)
  ON CONFLICT (episode_id) DO UPDATE SET published_at=EXCLUDED.published_at,lexemes=EXCLUDED.lexemes;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.maintain_episode_recent_lex_v1() FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
-- Read the final tsvector, including changes made by BEFORE triggers on other columns.
CREATE TRIGGER project_episode_recent_lex_v1 AFTER INSERT OR UPDATE
ON public.episodes FOR EACH ROW EXECUTE FUNCTION public.maintain_episode_recent_lex_v1();

-- Same private eligibility and cosine order. Avoid random reads on a full-catalog request.
CREATE OR REPLACE FUNCTION podiverzum_design.search_episode_vectors_v1(
  p_query public.vector, p_since timestamptz DEFAULT NULL, p_limit integer DEFAULT 60,
  p_exclude_episode uuid DEFAULT NULL, p_exclude_show uuid DEFAULT NULL
) RETURNS TABLE(episode_id uuid, similarity double precision)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp
AS $function$
  WITH query_vector AS MATERIALIZED (
    SELECT p_query::public.halfvec(768) AS vec
    WHERE p_query IS NOT NULL AND public.vector_dims(p_query)=768
  ), eligible AS NOT MATERIALIZED (
    SELECT e.id,e.published_at FROM podiverzum_design.episodes e
    JOIN podiverzum_design.shows s ON s.id=e.show_id
    WHERE e.published_at<=now() AND NOT e.is_placeholder
      AND (p_exclude_episode IS NULL OR e.id<>p_exclude_episode)
      AND (p_exclude_show IS NULL OR e.show_id<>p_exclude_show)
      AND s.language_state='accept_hungarian' AND coalesce(s.status,'') NOT IN ('failed','inactive')
  ), distances AS (
    -- Read the vector heap sequentially for full history, avoid one random lookup per episode.
    SELECT e.id,v.embedding OPERATOR(public.<=>) (SELECT vec FROM query_vector) AS distance
    FROM eligible e
    JOIN (SELECT episode_id,embedding FROM podiverzum_design.episode_vectors_v1 OFFSET 0) v ON v.episode_id=e.id
    WHERE p_since IS NULL AND public.l2_norm((SELECT vec FROM query_vector))>0 AND public.l2_norm(v.embedding)>0
    UNION ALL
    -- Keep indexed access for bounded windows.
    SELECT e.id,v.embedding OPERATOR(public.<=>) q.vec AS distance
    FROM eligible e JOIN podiverzum_design.episode_vectors_v1 v ON v.episode_id=e.id
    CROSS JOIN query_vector q
    WHERE p_since IS NOT NULL AND e.published_at>=p_since AND public.l2_norm(q.vec)>0 AND public.l2_norm(v.embedding)>0
  )
  SELECT id,1.0-distance AS similarity FROM distances ORDER BY distance,id
  LIMIT greatest(1,least(coalesce(p_limit,60),200));
$function$;
