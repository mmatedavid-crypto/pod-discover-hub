-- Operator-only snapshot of a specific machine source transition. Leave the
-- original evidence, every decision, and all scheduled commands intact.
DECLARE
  observed int;
  outstanding int;
BEGIN
  /* pending candidates */
  , eligible AS MATERIALIZED (
    SELECT x.*
    FROM changes x
    JOIN public.episodes ep ON ep.id=x.episode_id AND ep.podcast_id=x.podcast_id
    JOIN public.podcasts sh ON sh.id=x.podcast_id AND sh.language_decision='accept_hungarian'
    JOIN podiverzum_design.episodes de ON de.id=ep.id AND de.show_id=ep.podcast_id
    JOIN podiverzum_design.people pe ON pe.id=x.person_id
    WHERE x.changed AND x.unchanged_decision AND NOT x.has_observation
      AND x.base_source='ai_summary' AND x.source='entity_backfill_v5'
      AND x.created_at<=now() AND x.confidence BETWEEN 0 AND 1 AND x.role_confidence BETWEEN 0 AND 1
      AND x.baseline_score IS DISTINCT FROM x.incoming_score
      AND x.role_type IN ('mention','participant')
      AND NOT EXISTS (SELECT FROM podiverzum_design.approved_roles a WHERE a.relation_id=x.id)
      AND NOT EXISTS (SELECT FROM podiverzum_design.relations pair WHERE pair.subject_id=x.episode_id
        AND pair.object_id=x.person_id AND pair.role='*' AND pair.scope_key='global' AND pair.valid_to IS NULL)
      AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions ex WHERE ex.key_kind='rss_url_key'
        AND ex.match_key IN (sh.rss_url_norm,sh.rss_url))
      AND NOT EXISTS (SELECT FROM podiverzum_design.catalog c
        WHERE c.id IN (x.episode_id,x.podcast_id,x.person_id) AND c.retired_at IS NOT NULL)
      AND NOT EXISTS (SELECT FROM podiverzum_design.evidence e WHERE e.decision_id=x.decision_id
        AND e.evidence_kind IN ('person_episode_mentions:observation','person_episode_mentions:pending_source'))
      AND jsonb_build_array(x.mention_type,x.evidence,x.incoming)::text !~* v_bad
      AND jsonb_build_array(x.mention_type,x.evidence,x.incoming)::text !~*
        '(bearer[[:space:]]|sk-[[:alnum:]_-]{12}|eyJ[[:alnum:]_-]+[.]|"(authorization|password|api[_-]?key|secret|access_token|cookie|session_id)"[[:space:]]*:)'
  ), saved AS (
    INSERT INTO podiverzum_design.evidence(id,item_id,relation_id,decision_id,evidence_kind,ordinal,
      raw_label,source_ref,excerpt,confidence,captured_at,data)
    SELECT md5('person_episode_mentions:pending_source:'||decision_id||':'||baseline_id)::uuid,
      podcast_id,id,decision_id,'person_episode_mentions:pending_source',1,
      mention_type,source,evidence,confidence,statement_timestamp(),
      jsonb_build_object('snapshot',incoming,'role_confidence',incoming_score,'unverified',true,
        'source_created_at',created_at AT TIME ZONE 'UTC','source_updated_at',NULL,
        'previous_evidence_id',baseline_id,'base_evidence_id',baseline_id)
    FROM eligible ORDER BY id LIMIT 20 ON CONFLICT(id) DO NOTHING RETURNING id
  )
  SELECT (SELECT count(*) FROM saved),count(*)-(SELECT count(*) FROM saved)
    INTO observed,outstanding FROM changes
    WHERE (changed OR has_observation) AND (unchanged_decision IS NOT TRUE
      OR NOT has_observation OR matches_observation IS NOT TRUE);
  v_note:=v_note||jsonb_build_object('snapshots_written',observed,'snapshots_review',outstanding,
    'snapshots_at_limit',observed=20,'trigger','manual');
END;
