-- Apply with the Lovable managed migration tool. No source backfill under DDL locks.
-- The live and operator-only paths never share stored vectors or permissions.
SET LOCAL lock_timeout = '2s';

CREATE TABLE public.episode_recent_half_v1 (
  episode_id uuid PRIMARY KEY REFERENCES public.episode_embeddings(episode_id) ON DELETE CASCADE ON UPDATE CASCADE,
  embedding public.halfvec(768) NOT NULL
);
REVOKE ALL ON TABLE public.episode_recent_half_v1 FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
GRANT SELECT ON TABLE public.episode_recent_half_v1 TO service_role, readonly_codex;
ALTER TABLE public.episode_recent_half_v1 ENABLE ROW LEVEL SECURITY;

CREATE TABLE podiverzum_design.episode_vectors_v1 (
  embedding_id uuid PRIMARY KEY REFERENCES podiverzum_design.embeddings(id) ON DELETE CASCADE ON UPDATE CASCADE,
  episode_id uuid UNIQUE NOT NULL REFERENCES podiverzum_design.episodes(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL,
  input_hash text NOT NULL,
  embedding public.halfvec(768) NOT NULL
);
REVOKE ALL ON TABLE podiverzum_design.episode_vectors_v1 FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
ALTER TABLE podiverzum_design.episode_vectors_v1 ENABLE ROW LEVEL SECURITY;
CREATE INDEX episode_vectors_unit_v1 ON podiverzum_design.episode_vectors_v1(unit_id);

-- Same cast as the original recent RPC. Retain the float32 source as authoritative.
CREATE FUNCTION public.maintain_episode_recent_half_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF TG_RELID <> 'public.episode_embeddings'::regclass THEN
    RAISE EXCEPTION 'Unexpected vector source';
  END IF;
  INSERT INTO public.episode_recent_half_v1(episode_id,embedding)
  VALUES (NEW.episode_id,NEW.embedding::public.halfvec(768))
  ON CONFLICT (episode_id) DO UPDATE SET embedding=EXCLUDED.embedding;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.maintain_episode_recent_half_v1() FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
CREATE TRIGGER project_episode_recent_half_v1 AFTER INSERT OR UPDATE OF embedding
ON public.episode_embeddings FOR EACH ROW EXECUTE FUNCTION public.maintain_episode_recent_half_v1();

-- No transcript chunks, podcast vectors or alternate embedding models enter this path.
CREATE FUNCTION podiverzum_design.maintain_episode_vectors_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  target uuid;
BEGIN
  IF NEW.task='episode_search' AND NEW.model='google/gemini-embedding-001' THEN
    SELECT u.item_id INTO target FROM podiverzum_design.search_units u
    WHERE u.id=NEW.unit_id AND u.input_hash=NEW.input_hash AND u.unit_type='episode_embedding'
      AND u.recipe='episode_embeddings' AND u.part_no=0 AND NEW.id=md5('episode_embeddings:'||u.item_id)::uuid
    FOR SHARE;
  END IF;
  IF target IS NOT NULL THEN
    INSERT INTO podiverzum_design.episode_vectors_v1(embedding_id,episode_id,unit_id,input_hash,embedding)
    VALUES (NEW.id,target,NEW.unit_id,NEW.input_hash,NEW.embedding::public.halfvec(768))
    ON CONFLICT (embedding_id) DO UPDATE SET episode_id=EXCLUDED.episode_id,unit_id=EXCLUDED.unit_id,
      input_hash=EXCLUDED.input_hash,embedding=EXCLUDED.embedding;
  ELSIF TG_OP='UPDATE' AND OLD.task='episode_search' THEN
    DELETE FROM podiverzum_design.episode_vectors_v1 WHERE embedding_id=NEW.id;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION podiverzum_design.maintain_episode_vectors_v1() FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
CREATE TRIGGER project_episode_vectors_v1 AFTER INSERT OR UPDATE OF embedding,unit_id,input_hash,task,model
ON podiverzum_design.embeddings FOR EACH ROW EXECUTE FUNCTION podiverzum_design.maintain_episode_vectors_v1();

-- Invalidate on a changed unit even when its replacement vector arrives later.
CREATE FUNCTION podiverzum_design.invalidate_episode_vectors_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  DELETE FROM podiverzum_design.episode_vectors_v1 WHERE unit_id=OLD.id;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION podiverzum_design.invalidate_episode_vectors_v1() FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
CREATE TRIGGER invalidate_episode_vectors_v1 AFTER UPDATE OF item_id,unit_type,part_no,recipe,input_hash
ON podiverzum_design.search_units FOR EACH ROW
WHEN (OLD.unit_type='episode_embedding' AND
  (OLD.item_id,OLD.unit_type,OLD.part_no,OLD.recipe,OLD.input_hash) IS DISTINCT FROM
  (NEW.item_id,NEW.unit_type,NEW.part_no,NEW.recipe,NEW.input_hash))
EXECUTE FUNCTION podiverzum_design.invalidate_episode_vectors_v1();

-- Operator-only exact cosine search for Gemini episode vectors. A null date means full history.
-- Catalog tags and vector readiness do not confer permission to publish any result.
CREATE FUNCTION podiverzum_design.search_episode_vectors_v1(
  p_query public.vector, p_since timestamptz DEFAULT NULL, p_limit integer DEFAULT 60,
  p_exclude_episode uuid DEFAULT NULL, p_exclude_show uuid DEFAULT NULL
) RETURNS TABLE(episode_id uuid, similarity double precision)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp
AS $function$
  WITH query_vector AS MATERIALIZED (
    SELECT p_query::public.halfvec(768) AS vec
    WHERE p_query IS NOT NULL AND public.vector_dims(p_query)=768
  )
  SELECT e.id,1.0-(v.embedding OPERATOR(public.<=>) q.vec) AS similarity
  FROM query_vector q
  JOIN podiverzum_design.episodes e ON e.published_at<=now() AND NOT e.is_placeholder
  JOIN podiverzum_design.shows s ON s.id=e.show_id
  JOIN podiverzum_design.episode_vectors_v1 v ON v.episode_id=e.id
  WHERE (p_since IS NULL OR e.published_at>=p_since)
    AND (p_exclude_episode IS NULL OR e.id<>p_exclude_episode)
    AND (p_exclude_show IS NULL OR e.show_id<>p_exclude_show)
    AND s.language_state='accept_hungarian' AND coalesce(s.status,'') NOT IN ('failed','inactive')
    AND public.l2_norm(q.vec)>0 AND public.l2_norm(v.embedding)>0
  ORDER BY v.embedding OPERATOR(public.<=>) q.vec,e.id
  LIMIT greatest(1,least(coalesce(p_limit,60),200));
$function$;
REVOKE ALL ON FUNCTION podiverzum_design.search_episode_vectors_v1(public.vector,timestamptz,integer,uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
