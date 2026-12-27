-- Durable, zero-cost quality metadata revalidation. No scheduler or active run is created by migration.
-- Uses existing v1 inputs/validator/CAS/rollback. No raw text, transcript, SEO or queue writes in new tables.
CREATE TABLE IF NOT EXISTS public.existing_rss_quality_backfill_runs (
 id uuid PRIMARY KEY, mode text NOT NULL CHECK(mode IN('dry_run','apply')),
 state text NOT NULL CHECK(state IN('running','paused','complete','capped')),
 phase text NOT NULL DEFAULT 'priority' CHECK(phase IN('priority','catalog')),
 priority_cursor integer NOT NULL DEFAULT 0, catalog_cursor uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
 max_rows integer NOT NULL CHECK(max_rows BETWEEN 1 AND 70000),
 processed integer NOT NULL DEFAULT 0, applied integer NOT NULL DEFAULT 0,
 approved_dry_run integer NOT NULL DEFAULT 0, skipped integer NOT NULL DEFAULT 0,
 last_error text, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS only_one_rss_quality_backfill_open ON public.existing_rss_quality_backfill_runs((1))
 WHERE state IN('running','paused');
CREATE TABLE IF NOT EXISTS public.existing_rss_quality_backfill_priority (
 run_id uuid NOT NULL REFERENCES public.existing_rss_quality_backfill_runs(id),
 ordinal integer NOT NULL, episode_id uuid NOT NULL, priority_lane text NOT NULL,
 impressions bigint, PRIMARY KEY(run_id,ordinal), UNIQUE(run_id,episode_id)
);
CREATE TABLE IF NOT EXISTS public.existing_rss_quality_backfill_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES public.existing_rss_quality_backfill_runs(id),
 phase text NOT NULL CHECK(phase IN('priority','catalog')), status text NOT NULL DEFAULT 'claimed' CHECK(status IN('claimed','done')),
 episode_ids uuid[] NOT NULL CHECK(cardinality(episode_ids) BETWEEN 1 AND 40),
 end_ordinal integer,end_cursor uuid, lease_token uuid NOT NULL, lease_until timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 1,outcomes jsonb,applied integer,approved_dry_run integer,skipped integer,
 created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS only_one_rss_quality_batch_claimed ON public.existing_rss_quality_backfill_batches(run_id) WHERE status='claimed';
ALTER TABLE public.existing_rss_quality_backfill_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.existing_rss_quality_backfill_priority ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.existing_rss_quality_backfill_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.existing_rss_quality_backfill_runs,public.existing_rss_quality_backfill_priority,public.existing_rss_quality_backfill_batches FROM PUBLIC,anon,authenticated;

-- Exact SHA and source protection prefilter, NOT approval. v1 pure validation and CAS remain mandatory.
CREATE OR REPLACE FUNCTION public.existing_rss_backfill_candidate_v1(e public.episodes,c public.episode_clean_text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT (c).cleaner_method='deterministic_v4' AND (c).quality_status IS NULL
 AND (e).ai_summary_source='description' AND ((c).source_type IS NULL OR (c).source_type='rss')
 AND octet_length(coalesce((e).description,''))<=12000 AND octet_length(coalesce((c).cleaned_text,''))<=12000
 AND btrim(coalesce((e).description,''))<>'' AND length(btrim(coalesce((c).cleaned_text,'')))>=40
 AND (c).source_hash IN(encode(sha256(convert_to('deterministic_v4::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'),
                      encode(sha256(convert_to('deterministic_v4::rss::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'))
 AND NOT coalesce((e).is_prefetch_placeholder,false)
 AND coalesce((e).entity_extraction_evidence->>'source','')<>'editorial_literary_author_v1'
 AND coalesce((e).clean_text_status,'') NOT IN('pending','error')
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=(e).id AND q.resolved_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_repair_backups b WHERE b.episode_id=(e).id AND b.rolled_back_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM existing_rss_quality_revalidation_log l WHERE l.episode_id=(e).id AND l.rolled_back_at IS NULL)
$$;

CREATE OR REPLACE FUNCTION public.existing_rss_backfill_background_allowed_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT (value->>'enabled')='true' AND coalesce(value->>'incident_mode','false')='false'
                  FROM app_settings WHERE key='background_jobs'),false)
$$;

CREATE OR REPLACE FUNCTION public.start_existing_rss_backfill_v1(_run_id uuid,_mode text,_max_rows integer,_confirm text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='30s' AS $$
DECLARE n integer;
BEGIN
 IF _run_id IS NULL OR coalesce(_mode,'') NOT IN('dry_run','apply') OR _max_rows IS NULL OR _max_rows NOT BETWEEN 1 AND 70000
 OR _confirm IS DISTINCT FROM 'revalidate_existing_rss_quality_only' THEN RAISE EXCEPTION 'explicit bounded quality-only run required'; END IF;
 IF NOT public.existing_rss_backfill_background_allowed_v1() THEN RAISE EXCEPTION 'background jobs blocked'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('existing_rss_quality_backfill_v1',0));
 INSERT INTO existing_rss_quality_backfill_runs(id,mode,state,max_rows) VALUES(_run_id,_mode,'running',_max_rows);
 -- Freeze top 200 actual canonical episode routes by 28-day GSC impressions,
 -- then existing bounded 861 review manifest IDs. Never enqueue editorial work.
 WITH pages AS MATERIALIZED(
 SELECT split_part(page,'/',5) podcast_slug,split_part(page,'/',6) episode_slug,sum(impressions) impressions
 FROM gsc_query_daily WHERE date>=current_date-28 AND page ~ '^https://podiverzum\.hu/podcast/[^/?#]+/[^/?#]+/?$'
 GROUP BY 1,2 ORDER BY impressions DESC,podcast_slug,episode_slug LIMIT 200
 ), gsc AS (
 SELECT e.id,max(pages.impressions)::bigint impressions FROM pages JOIN podcasts p ON p.slug=pages.podcast_slug
 JOIN episodes e ON e.podcast_id=p.id AND e.slug=pages.episode_slug GROUP BY e.id
 ), editorial AS (
 SELECT episode_id,min(ordinal) ordinal FROM legacy_editorial_review_items GROUP BY episode_id ORDER BY min(ordinal),episode_id LIMIT 861
 ), combined AS (
 SELECT id,1 lane,impressions,0 editorial_order FROM gsc
 UNION ALL SELECT episode_id,2,NULL::bigint,ordinal FROM editorial l WHERE NOT EXISTS(SELECT 1 FROM gsc g WHERE g.id=l.episode_id)
 ) INSERT INTO existing_rss_quality_backfill_priority(run_id,ordinal,episode_id,priority_lane,impressions)
 SELECT _run_id,row_number() OVER(ORDER BY lane,impressions DESC NULLS LAST,editorial_order,id)::int,id,
 CASE lane WHEN 1 THEN 'gsc_top_200_28d' ELSE 'legacy_editorial_861' END,impressions FROM combined;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN jsonb_build_object('run_id',_run_id,'state','running','mode',_mode,'priority_count',n,'max_rows',_max_rows);
END $$;

CREATE OR REPLACE FUNCTION public.claim_existing_rss_backfill_batch_v1(_run_id uuid,_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='30s' AS $$
DECLARE r public.existing_rss_quality_backfill_runs; b public.existing_rss_quality_backfill_batches;
 ids uuid[]; last_ord integer; last_uuid uuid; window_end uuid; lim integer;
BEGIN
 IF _run_id IS NULL OR _token IS NULL THEN RAISE EXCEPTION 'run/token required'; END IF;
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run not found'; END IF;
 IF r.state<>'running' THEN RETURN jsonb_build_object('status',r.state); END IF;
 IF NOT public.existing_rss_backfill_background_allowed_v1() THEN RETURN jsonb_build_object('status','background_blocked'); END IF;
 -- Recover the exact previously claimed batch after lease expiry; never advance cursor on uncertainty.
 SELECT * INTO b FROM existing_rss_quality_backfill_batches WHERE run_id=r.id AND status='claimed' FOR UPDATE;
 IF FOUND THEN
   IF b.lease_until>now() THEN RETURN jsonb_build_object('status','busy'); END IF;
   IF b.attempts>=3 THEN
     UPDATE existing_rss_quality_backfill_runs SET state='paused',last_error='three_expired_claims',updated_at=now() WHERE id=r.id;
     RETURN jsonb_build_object('status','paused','reason','three_expired_claims','batch_id',b.id);
   END IF;
   UPDATE existing_rss_quality_backfill_batches SET lease_token=_token,lease_until=now()+interval '3 minutes',attempts=attempts+1
     WHERE id=b.id RETURNING * INTO b;
   RETURN jsonb_build_object('status','claimed','batch_id',b.id,'ids',b.episode_ids,'mode',r.mode,'phase',b.phase,'attempt',b.attempts);
 END IF;
 IF r.processed>=r.max_rows THEN
    UPDATE existing_rss_quality_backfill_runs SET state='capped',updated_at=now() WHERE id=r.id; RETURN jsonb_build_object('status','capped');
 END IF;
 lim:=least(40,r.max_rows-r.processed);
 IF r.phase='priority' THEN
   SELECT array_agg(x.id ORDER BY x.ordinal),max(x.ordinal) INTO ids,last_ord FROM (
    SELECT p.episode_id id,p.ordinal FROM existing_rss_quality_backfill_priority p
    JOIN episodes e ON e.id=p.episode_id JOIN episode_clean_text c ON c.episode_id=e.id
    WHERE p.run_id=r.id AND p.ordinal>r.priority_cursor
      AND c.cleaner_method='deterministic_v4' AND c.quality_status IS NULL AND e.ai_summary_source='description'
      AND public.existing_rss_backfill_candidate_v1(e,c)
    ORDER BY p.ordinal LIMIT lim) x;
   IF ids IS NULL THEN
     UPDATE existing_rss_quality_backfill_runs SET phase='catalog',updated_at=now() WHERE id=r.id;
     r.phase:='catalog';
   END IF;
 END IF;
 IF r.phase='catalog' THEN
   -- A hard index keyset window prevents an unbounded terminal sparse scan.
   WITH key_page AS MATERIALIZED(
     SELECT episode_id FROM episode_clean_text WHERE episode_id>r.catalog_cursor ORDER BY episode_id LIMIT 400
   ), eligible AS MATERIALIZED(
     SELECT c.episode_id id FROM key_page k JOIN episode_clean_text c ON c.episode_id=k.episode_id JOIN episodes e ON e.id=c.episode_id
     WHERE c.cleaner_method='deterministic_v4' AND c.quality_status IS NULL AND e.ai_summary_source='description'
       AND public.existing_rss_backfill_candidate_v1(e,c)
       AND NOT EXISTS(SELECT 1 FROM existing_rss_quality_backfill_priority p WHERE p.run_id=r.id AND p.episode_id=c.episode_id)
     ORDER BY c.episode_id LIMIT lim
   ) SELECT array_agg(x.id ORDER BY x.id),max(x.id::text)::uuid,(SELECT max(k.episode_id::text)::uuid FROM key_page k)
     INTO ids,last_uuid,window_end FROM eligible x;
   IF window_end IS NULL THEN
     UPDATE existing_rss_quality_backfill_runs SET state='complete',updated_at=now() WHERE id=r.id;
     RETURN jsonb_build_object('status','complete');
   END IF;
   IF ids IS NULL THEN
     UPDATE existing_rss_quality_backfill_runs SET catalog_cursor=window_end,updated_at=now() WHERE id=r.id;
     RETURN jsonb_build_object('status','advanced','cursor',window_end);
   END IF;
   IF cardinality(ids)<lim THEN last_uuid:=window_end; END IF;
 END IF;
 INSERT INTO existing_rss_quality_backfill_batches(run_id,phase,episode_ids,end_ordinal,end_cursor,lease_token,lease_until)
 VALUES(r.id,r.phase,ids,last_ord,last_uuid,_token,now()+interval '3 minutes') RETURNING * INTO b;
 RETURN jsonb_build_object('status','claimed','batch_id',b.id,'ids',b.episode_ids,'mode',r.mode,'phase',b.phase,'attempt',b.attempts);
END $$;

-- Existing service-only v1 CAS is invoked under the current lease and explicit run mode.
CREATE OR REPLACE FUNCTION public.apply_existing_rss_backfill_batch_v1(_run_id uuid,_batch_id uuid,_token uuid,_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='90s' AS $$
DECLARE r public.existing_rss_quality_backfill_runs; b public.existing_rss_quality_backfill_batches;
BEGIN
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND OR r.mode<>'apply' OR r.state<>'running' OR NOT public.existing_rss_backfill_background_allowed_v1() THEN RAISE EXCEPTION 'run not authorized or paused'; END IF;
 SELECT * INTO b FROM existing_rss_quality_backfill_batches WHERE id=_batch_id AND run_id=_run_id AND status='claimed' FOR UPDATE;
 IF NOT FOUND OR b.lease_token IS DISTINCT FROM _token OR b.lease_until<=now() THEN RAISE EXCEPTION 'batch lease lost'; END IF;
 IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items)>cardinality(b.episode_ids)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(_items) x WHERE (x->>'episode_id') IS NULL OR (x->>'episode_id')::uuid<>ALL(b.episode_ids))
 OR jsonb_array_length(_items)<>(SELECT count(DISTINCT x->>'episode_id') FROM jsonb_array_elements(_items) x)
 THEN RAISE EXCEPTION 'outside or duplicate claimed IDs'; END IF;
 RETURN public.apply_existing_rss_quality_v1(b.id,_items);
END $$;

CREATE OR REPLACE FUNCTION public.finish_existing_rss_backfill_batch_v1(_run_id uuid,_batch_id uuid,_token uuid,_outcomes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='30s' AS $$
DECLARE r public.existing_rss_quality_backfill_runs; b public.existing_rss_quality_backfill_batches;
 normalized jsonb; actual integer; dry_approved integer; conflict integer; v_processed integer;
BEGIN
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run missing'; END IF;
 SELECT * INTO b FROM existing_rss_quality_backfill_batches WHERE id=_batch_id AND run_id=_run_id FOR UPDATE;
 IF NOT FOUND OR b.lease_token IS DISTINCT FROM _token THEN RAISE EXCEPTION 'batch lease lost'; END IF;
 IF b.status='done' THEN RETURN jsonb_build_object('status','done','applied',b.applied,'approved_dry_run',b.approved_dry_run,'skipped',b.skipped,'already_recorded',true); END IF;
 IF b.lease_until<=now() THEN RAISE EXCEPTION 'batch lease expired'; END IF;
 v_processed:=cardinality(b.episode_ids);
 IF jsonb_typeof(_outcomes) IS DISTINCT FROM 'array' OR jsonb_array_length(_outcomes)<>v_processed
 OR (SELECT count(DISTINCT x->>'episode_id') FROM jsonb_array_elements(_outcomes) x)<>v_processed
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(_outcomes) x WHERE (x->>'episode_id') IS NULL OR (x->>'episode_id')::uuid<>ALL(b.episode_ids)
 OR coalesce(x->>'gate','') NOT IN('protected_or_changed','missing_or_oversized','possibly_show_boilerplate','hash_mismatch','quality_gate_reject',
 'historical_clean_not_reproduced','extract_gate_reject','short_review_only','reproduced_valid_source','input_missing','invalid_id'))
 THEN RAISE EXCEPTION 'missing, duplicate, or invalid outcomes'; END IF;
 -- The immutable v1 audit is the sole applied-count authority, including recovery after timeout.
 SELECT jsonb_agg(jsonb_build_object('episode_id',x->>'episode_id','gate',x->>'gate','status',
   CASE WHEN l.episode_id IS NOT NULL THEN 'applied'
    WHEN x->>'gate'='reproduced_valid_source' AND r.mode='dry_run' THEN 'approved_dry_run'
    WHEN x->>'gate'='reproduced_valid_source' AND r.mode='apply' THEN 'apply_skipped'
    ELSE 'rejected_or_changed' END) ORDER BY x->>'episode_id'),
 count(*) FILTER(WHERE l.episode_id IS NOT NULL),
 count(*) FILTER(WHERE l.episode_id IS NULL AND x->>'gate'='reproduced_valid_source' AND r.mode='dry_run'),
 count(*) FILTER(WHERE l.episode_id IS NULL AND x->>'gate'='reproduced_valid_source' AND r.mode='apply')
 INTO normalized,actual,dry_approved,conflict FROM jsonb_array_elements(_outcomes) x
 LEFT JOIN existing_rss_quality_revalidation_log l ON l.batch_id=b.id AND l.episode_id=(x->>'episode_id')::uuid AND l.rolled_back_at IS NULL;
 IF r.mode='dry_run' AND actual<>0 THEN RAISE EXCEPTION 'unexpected dry-run writes'; END IF;
 UPDATE existing_rss_quality_backfill_batches SET status='done',outcomes=normalized,applied=actual,
  approved_dry_run=dry_approved,skipped=v_processed-actual-dry_approved,completed_at=now() WHERE id=b.id;
 UPDATE existing_rss_quality_backfill_runs SET
  priority_cursor=CASE WHEN b.phase='priority' THEN b.end_ordinal ELSE r.priority_cursor END,
  catalog_cursor=CASE WHEN b.phase='catalog' THEN b.end_cursor ELSE r.catalog_cursor END,
  processed=r.processed+v_processed,applied=r.applied+actual,approved_dry_run=r.approved_dry_run+dry_approved,
  skipped=r.skipped+v_processed-actual-dry_approved,
  state=CASE WHEN conflict>0 OR r.state='paused' THEN 'paused' WHEN r.processed+v_processed>=r.max_rows THEN 'capped' ELSE 'running' END,
  last_error=CASE WHEN conflict>0 THEN 'CAS apply skipped; inspect batch before explicit resume' ELSE r.last_error END,updated_at=now()
 WHERE id=r.id;
 RETURN jsonb_build_object('status',CASE WHEN conflict>0 THEN 'paused' ELSE 'done' END,'applied',actual,'approved_dry_run',dry_approved,
   'skipped',v_processed-actual-dry_approved,'apply_conflict',conflict,'processed',v_processed);
END $$;

CREATE OR REPLACE FUNCTION public.control_existing_rss_backfill_v1(_run_id uuid,_action text,_confirm text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.existing_rss_quality_backfill_runs;
BEGIN
 IF _confirm IS DISTINCT FROM 'revalidate_existing_rss_quality_only' THEN RAISE EXCEPTION 'confirmation required'; END IF;
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run not found'; END IF;
 IF _action='pause' AND r.state='running' THEN UPDATE existing_rss_quality_backfill_runs SET state='paused',last_error='operator_pause',updated_at=now() WHERE id=r.id;
 ELSIF _action='resume' AND r.state='paused' THEN
   IF NOT public.existing_rss_backfill_background_allowed_v1() THEN RAISE EXCEPTION 'background jobs blocked'; END IF;
   IF EXISTS(SELECT 1 FROM existing_rss_quality_backfill_batches b WHERE b.run_id=r.id AND b.status='claimed' AND b.lease_until>now()) THEN RAISE EXCEPTION 'live lease; wait to resume'; END IF;
   UPDATE existing_rss_quality_backfill_batches SET attempts=0 WHERE run_id=r.id AND status='claimed';
   UPDATE existing_rss_quality_backfill_runs SET state='running',last_error=NULL,updated_at=now() WHERE id=r.id;
 ELSIF _action='close' AND r.state='paused' THEN
   IF EXISTS(SELECT 1 FROM existing_rss_quality_backfill_batches b WHERE b.run_id=r.id AND b.status='claimed') THEN RAISE EXCEPTION 'unreconciled batch remains; resume and settle first'; END IF;
   UPDATE existing_rss_quality_backfill_runs SET state='complete',last_error='operator_closed',updated_at=now() WHERE id=r.id;
 ELSE RAISE EXCEPTION 'invalid run control transition'; END IF;
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id;
 RETURN to_jsonb(r);
END $$;

CREATE OR REPLACE FUNCTION public.status_existing_rss_backfill_v1(_run_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT to_jsonb(r)||jsonb_build_object('priority_count',(SELECT count(*) FROM existing_rss_quality_backfill_priority p WHERE p.run_id=r.id),
   'pending_batch',(SELECT jsonb_build_object('id',b.id,'attempts',b.attempts,'lease_until',b.lease_until,'count',cardinality(b.episode_ids)) FROM existing_rss_quality_backfill_batches b WHERE b.run_id=r.id AND b.status='claimed'),
   'gate_counts',(SELECT coalesce(jsonb_object_agg(gate,n),'{}'::jsonb) FROM
     (SELECT x->>'gate' gate,count(*) n FROM existing_rss_quality_backfill_batches b CROSS JOIN LATERAL jsonb_array_elements(coalesce(b.outcomes,'[]'::jsonb)) x
       WHERE b.run_id=r.id GROUP BY 1) q))
 FROM existing_rss_quality_backfill_runs r WHERE r.id=_run_id
$$;

REVOKE ALL ON FUNCTION public.existing_rss_backfill_candidate_v1(public.episodes,public.episode_clean_text),public.existing_rss_backfill_background_allowed_v1(),
 public.start_existing_rss_backfill_v1(uuid,text,integer,text),public.claim_existing_rss_backfill_batch_v1(uuid,uuid),
 public.apply_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),public.finish_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),
 public.control_existing_rss_backfill_v1(uuid,text,text),public.status_existing_rss_backfill_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_existing_rss_backfill_v1(uuid,text,integer,text),public.claim_existing_rss_backfill_batch_v1(uuid,uuid),
 public.apply_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),public.finish_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),
 public.control_existing_rss_backfill_v1(uuid,text,text),public.status_existing_rss_backfill_v1(uuid) TO service_role;
