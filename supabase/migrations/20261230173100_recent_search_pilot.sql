-- A derived rolling window. All writes originate in the isolated catalog.
-- Old and new data paths keep independent vectors and positional text.
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='22s';
CREATE TABLE podiverzum_design.recent_episode_search_v1 (
  episode_id uuid PRIMARY KEY REFERENCES podiverzum_design.episodes(id) ON DELETE CASCADE,
  show_id uuid NOT NULL,
  published_at timestamptz NOT NULL,
  lexemes tsvector,
  embedding public.halfvec(768)
) WITH (toast_tuple_target=7800);
REVOKE ALL ON podiverzum_design.recent_episode_search_v1 FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
ALTER TABLE podiverzum_design.recent_episode_search_v1 ENABLE ROW LEVEL SECURITY;
CREATE INDEX recent_episode_search_date_v1 ON podiverzum_design.recent_episode_search_v1(published_at);

-- No read privileges in the private schema for any application role.
CREATE FUNCTION podiverzum_design.sync_recent_episode_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp
AS $sync$
DECLARE
  target uuid;
  prev uuid;
BEGIN
  IF TG_RELID='podiverzum_design.episodes'::regclass THEN
    target:=NEW.id;
  ELSIF TG_RELID='podiverzum_design.search_units'::regclass THEN
    IF TG_OP<>'INSERT' AND OLD.unit_type='episode_lexical' THEN prev:=OLD.item_id; END IF;
    IF TG_OP<>'DELETE' AND NEW.unit_type='episode_lexical' THEN target:=NEW.item_id; END IF;
  ELSIF TG_RELID='podiverzum_design.episode_vectors_v1'::regclass THEN
    IF TG_OP<>'INSERT' THEN prev:=OLD.episode_id; END IF;
    IF TG_OP<>'DELETE' THEN target:=NEW.episode_id; END IF;
  ELSE
    RAISE EXCEPTION 'Unexpected recent source';
  END IF;
  IF prev IS NULL AND target IS NULL THEN RETURN NULL; END IF;
  -- Reread both sides in case a unit moved or was invalidated.
  DELETE FROM podiverzum_design.recent_episode_search_v1 c
  WHERE c.episode_id IN (prev,target) AND NOT EXISTS (
    SELECT FROM podiverzum_design.episodes e WHERE e.id=c.episode_id AND e.published_at>=now()-interval '94 days'
  );
  INSERT INTO podiverzum_design.recent_episode_search_v1 AS c(episode_id,show_id,published_at,lexemes,embedding)
  SELECT e.id,e.show_id,e.published_at,u.lexemes,v.embedding FROM podiverzum_design.episodes e
  LEFT JOIN podiverzum_design.search_units u ON u.id=md5('search_units:episodes:'||e.id)::uuid
    AND u.item_id=e.id AND u.unit_type='episode_lexical' AND u.recipe='episodes.search_tsv' AND NOT u.active
  LEFT JOIN podiverzum_design.episode_vectors_v1 v ON v.episode_id=e.id
  WHERE e.id IN (prev,target) AND e.published_at>=now()-interval '94 days'
  ON CONFLICT (episode_id) DO UPDATE SET show_id=excluded.show_id,published_at=excluded.published_at,
    lexemes=excluded.lexemes,embedding=excluded.embedding;
  -- Only discard expired derived copies. Do not remove any source data.
  IF TG_RELID='podiverzum_design.episodes'::regclass AND TG_OP='INSERT' THEN
    DELETE FROM podiverzum_design.recent_episode_search_v1 WHERE episode_id IN (
      SELECT episode_id FROM podiverzum_design.recent_episode_search_v1
      WHERE published_at<now()-interval '94 days' ORDER BY published_at LIMIT 32
    );
  END IF;
  RETURN NULL;
END;
$sync$;
REVOKE ALL ON FUNCTION podiverzum_design.sync_recent_episode_v1() FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
CREATE TRIGGER recent_episode_metadata_v1 AFTER INSERT OR UPDATE OF show_id,published_at ON podiverzum_design.episodes
FOR EACH ROW EXECUTE FUNCTION podiverzum_design.sync_recent_episode_v1();
CREATE TRIGGER recent_episode_terms_v1 AFTER INSERT OR DELETE OR UPDATE OF id,item_id,unit_type,recipe,active,lexemes ON podiverzum_design.search_units
FOR EACH ROW EXECUTE FUNCTION podiverzum_design.sync_recent_episode_v1();
CREATE TRIGGER recent_episode_vector_v1 AFTER INSERT OR DELETE OR UPDATE ON podiverzum_design.episode_vectors_v1
FOR EACH ROW EXECUTE FUNCTION podiverzum_design.sync_recent_episode_v1();

-- The current cron dispatch must have exactly one fresh and successful completion.
-- Read bounded run history. Do not fall back to a prior receipt after a failed dispatch.
CREATE FUNCTION podiverzum_design.recent_catalog_ready_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp
AS $ready$
  WITH history AS MATERIALIZED (
    SELECT jobid,runid,status,start_time,end_time FROM cron.job_run_details ORDER BY runid DESC LIMIT 1000
  ), last_job AS (
    SELECT h.* FROM cron.job j JOIN history h ON h.jobid=j.jobid
    WHERE j.database=current_database() AND j.username=current_user AND j.active
      AND j.jobname='podiverzum-shadow-catalog-v4' AND md5(j.command)='5192a8b2150a54d6da977d09159b907a'
    ORDER BY h.runid DESC LIMIT 1
  )
  SELECT count(*)=1 AND coalesce(bool_and(r.state='completed' AND r.summary->>'review'='0'
    AND r.summary->>'at_limit'='false' AND coalesce(r.summary->>'trigger','cron')='cron'
    AND r.finished_at>=r.started_at AND r.finished_at BETWEEN now()-interval '20 minutes' AND now()),false)
  FROM last_job j JOIN podiverzum_design.runs r ON r.run_type='shadow_catalog_v4'
    AND r.started_at>=j.start_time AND r.finished_at<=j.end_time
  WHERE j.status='succeeded' AND j.end_time<=now() AND j.start_time>=now()-interval '20 minutes';
$ready$;
REVOKE ALL ON FUNCTION podiverzum_design.recent_catalog_ready_v1() FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;

-- Candidate rows only. The edge must verify every position against the authoritative request.
-- No query strings, text or embeddings are returned or recorded here.
CREATE FUNCTION public.search_episodes_recent_pilot_v1(q text,q_embedding public.vector,p_since timestamptz)
RETURNS TABLE(episode_id uuid,score numeric,lex_rank integer,sem_rank integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET lock_timeout='100ms'
AS $pilot$
BEGIN
  IF q IS NULL OR length(q)>1200 OR p_since IS NULL
    OR p_since NOT BETWEEN now()-interval '2160 hours 60 seconds' AND now()-interval '2160 hours'+interval '60 seconds'
    OR q_embedding IS NULL OR public.vector_dims(q_embedding)<>768 THEN
    RETURN;
  END IF;
  IF NOT podiverzum_design.recent_catalog_ready_v1() OR public.l2_norm(q_embedding::public.halfvec(768))<=0 THEN
    RETURN;
  END IF;
  RETURN QUERY
  WITH authorized AS MATERIALIZED (
    SELECT e.id FROM public.podcasts p JOIN public.episodes e ON e.podcast_id=p.id
    WHERE e.published_at BETWEEN p_since AND now()+interval '1 day'
      AND p.language ILIKE 'hu%' AND (p.featured OR p.rss_status IS NULL OR p.rss_status NOT IN ('failed','inactive'))
  ), input AS MATERIALIZED (
    SELECT websearch_to_tsquery('simple',public.unaccent(q)) terms, q_embedding::public.halfvec(768) vec
  ), pool AS MATERIALIZED (
    SELECT v.episode_id AS id,v.lexemes,v.embedding
    FROM podiverzum_design.recent_episode_search_v1 v
    JOIN podiverzum_design.shows s ON s.id=v.show_id
    JOIN authorized a ON a.id=v.episode_id
    WHERE v.published_at BETWEEN p_since AND now()+interval '1 day'
      AND s.language ILIKE 'hu%' AND (s.featured OR s.status IS NULL OR s.status NOT IN ('failed','inactive'))
  ), lexical AS (
    SELECT d.id,ts_rank_cd(d.lexemes,(SELECT terms FROM input)) r
    FROM pool d WHERE d.lexemes @@ (SELECT terms FROM input)
    ORDER BY r DESC,d.id LIMIT 200
  ), nearest AS (
    SELECT d.id,d.embedding OPERATOR(public.<=>) (SELECT vec FROM input) distance
    FROM pool d WHERE d.embedding IS NOT NULL ORDER BY distance,d.id LIMIT 200
  ), l AS (SELECT id,row_number() OVER (ORDER BY r DESC,id) rk FROM lexical),
  s AS (SELECT id,row_number() OVER (ORDER BY distance,id) rk FROM nearest)
  SELECT coalesce(l.id,s.id) AS episode_id,
         (0.45*coalesce(1.0/(60+l.rk),0)+0.55*coalesce(1.0/(60+s.rk),0))::numeric AS score,
         coalesce(l.rk,0)::int AS lex_rank, coalesce(s.rk,0)::int AS sem_rank
  FROM l FULL JOIN s USING(id) ORDER BY 2 DESC,1 LIMIT 60;
END;
$pilot$;
REVOKE ALL ON FUNCTION public.search_episodes_recent_pilot_v1(text,public.vector,timestamptz) FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
GRANT EXECUTE ON FUNCTION public.search_episodes_recent_pilot_v1(text,public.vector,timestamptz) TO service_role;

-- Catalog reads the recent deterministic decisions twice and the pilot checks one dispatch.
-- Keep these builds last, inside a short lock budget.
CREATE INDEX shadow_core_receipts_v1 ON podiverzum_design.runs(started_at DESC)
  WHERE run_type='shadow_catalog_v4';
CREATE INDEX shadow_pair_change_v1 ON public.person_pair_dispositions(updated_at)
  WHERE decided_by IN ('deterministic:pair-disposition-v5','deterministic:show_host_rule');
