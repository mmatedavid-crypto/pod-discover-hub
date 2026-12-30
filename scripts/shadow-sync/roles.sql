-- New/AI-reviewed mentions plus a rotating UUID slice for sources without updated_at.
-- The surrounding repeatable-read transaction serializes shadow writers.
DECLARE
  x record;
  pr record;
  old_d podiverzum_design.decisions%ROWTYPE;
  old_e podiverzum_design.evidence%ROWTYPE;
  observation podiverzum_design.evidence%ROWTYPE;
  prior_eid uuid;
  payload text;
  did uuid;
  eid uuid;
  change_at timestamptz;
  outcome_new text;
  actor_new text;
  detail_new jsonb;
  evidence_new jsonb;
  locked_new boolean;
  role_new text;
  n_rel int := 0;
  n_dec int := 0;
  n_rev int := 0;
  n_ev int := 0;
  n_obs int := 0;
  n_review int := 0;
  n_seen int := 0;
  prefix text := lpad(to_hex((v_slot % 512) * 8),3,'0');
  lo uuid := (prefix || repeat('0',29))::uuid;
  hi uuid := (lpad(to_hex((v_slot % 512) * 8 + 7),3,'0') || repeat('f',29))::uuid;
BEGIN
  FOR x IN
    WITH src AS MATERIALIZED (
      SELECT m.* FROM public.person_episode_mentions m
      WHERE m.created_at >= now()-interval '36 hours'
         OR m.ai_judged_at >= now()-interval '36 hours'
         OR m.id BETWEEN lo AND hi
    )
    SELECT s.*, r.id AS rid, r.object_id, r.subject_id, r.scope_key, r.role, r.valid_from, r.valid_to
    FROM src s
    JOIN podiverzum_design.episodes ep ON ep.id=s.episode_id AND ep.show_id=s.podcast_id
    JOIN podiverzum_design.people p ON p.id=s.person_id
    JOIN public.episodes e ON e.id=s.episode_id AND e.podcast_id=s.podcast_id
    JOIN public.podcasts sh ON sh.id=s.podcast_id AND sh.language_decision IS DISTINCT FROM 'reject_foreign'
    LEFT JOIN podiverzum_design.relations r ON r.id=s.id
    WHERE NOT EXISTS (SELECT FROM podiverzum_design.exclusions ex
      WHERE ex.key_kind='rss_url_key' AND ex.match_key IN (sh.rss_url_norm, sh.rss_url))
    AND NOT EXISTS (SELECT FROM podiverzum_design.catalog c
      WHERE c.id IN (s.person_id,s.podcast_id,s.episode_id) AND c.retired_at IS NOT NULL)
    ORDER BY r.id IS NULL DESC, s.created_at, s.id
  LOOP
    EXIT WHEN n_dec>=200 OR n_ev>=200;
    n_seen:=n_seen+1;
    role_new:=CASE
      WHEN x.role_type='participant' AND x.mention_type IN ('host','guest','speaker','archival_source','interviewee') THEN x.mention_type
      WHEN x.role_type IN ('participant','mention','subject','production_credit') THEN x.role_type
      WHEN x.mention_type IN ('host','guest','speaker','archival_source','interviewee','subject') THEN x.mention_type
      ELSE 'mention' END;
    IF x.rid IS NOT NULL AND ((x.subject_id,x.object_id,x.role,x.scope_key) IS DISTINCT FROM
      (x.episode_id,x.person_id,role_new,'person_episode_mentions:'||x.mention_type)
      OR x.valid_from IS NOT NULL OR x.valid_to IS NOT NULL) THEN
      n_review:=n_review+1;
      CONTINUE;
    END IF;
    SELECT d.* INTO old_d FROM podiverzum_design.decisions d
    WHERE d.relation_id=x.id AND d.question='publication' AND d.closed_at IS NULL;
    -- The current pair revision, not the initial decision, has veto power.
    SELECT a.disposition, a.updated_at, d.outcome AS shadow_outcome, d.detail->>'disposition' AS shadow_disposition
    INTO pr FROM (VALUES (1)) AS anchor(i)
    LEFT JOIN public.person_pair_dispositions a ON a.person_id=x.person_id AND a.episode_id=x.episode_id
    LEFT JOIN podiverzum_design.relations r ON r.subject_id=x.episode_id AND r.object_id=x.person_id
      AND r.role='*' AND r.scope_key='global' AND r.valid_from IS NULL AND r.valid_to IS NULL
    LEFT JOIN podiverzum_design.decisions d ON d.relation_id=r.id AND d.question='publication' AND d.closed_at IS NULL;
    actor_new:=coalesce(nullif(btrim(x.validation_source),''),'unknown');
    locked_new:=actor_new ~* '^(manual|human)($|[_:])';
    outcome_new:=CASE
      WHEN x.relevance_status='accepted' AND (actor_new='unknown' OR pr.disposition IS NULL) THEN 'needs_review'
      WHEN x.relevance_status='accepted' AND x.role_type='production_credit' THEN 'blocked'
      ELSE x.relevance_status END;
    -- Never promote a role unless the live and shadow pair decisions explicitly agree.
    IF outcome_new='accepted' AND (pr.disposition IS DISTINCT FROM 'decided_accepted'
        OR pr.shadow_outcome IS DISTINCT FROM 'accepted' OR pr.shadow_disposition IS DISTINCT FROM pr.disposition) THEN
      IF old_d.outcome='accepted' AND pr.shadow_outcome IN ('rejected','blocked','needs_review')
         AND pr.shadow_disposition=pr.disposition THEN n_review:=n_review+1; CONTINUE; END IF;
      outcome_new:='needs_review';
      n_review:=n_review+1;
    END IF;
    detail_new:=jsonb_build_object('relevance_status',x.relevance_status,'validation_source',x.validation_source,
      'role_type',x.role_type,'role_confidence',x.role_confidence,'role_reason',x.role_reason,
      'ai_identity_match',x.ai_identity_match,'ai_judged_at',x.ai_judged_at AT TIME ZONE 'UTC');
    evidence_new:=jsonb_build_object('source_evidence',x.source_evidence,'ai_evidence_phrases',x.ai_evidence_phrases);
    -- Do not persist a signed URL or a credential in any evidence or decision path.
    payload:=jsonb_build_array(x.mention_type,x.source,x.evidence,x.confidence,evidence_new,
      x.ai_reason,x.ai_model,actor_new,detail_new)::text;
    IF payload ~* v_bad OR payload ~* '(bearer[[:space:]]|sk-[[:alnum:]_-]{12}|eyJ[[:alnum:]_-]+[.]|"(authorization|password|api[_-]?key|secret|access_token)"[[:space:]]*:)' THEN
      n_review:=n_review+1;
      CONTINUE;
    END IF;
    did:=coalesce(old_d.id,md5('person_episode_mentions:publication:'||x.id)::uuid);
    eid:=CASE WHEN old_d.previous_id IS NULL THEN md5('person_episode_mentions:evidence:'||x.id)::uuid
         ELSE md5('person_episode_mentions:evidence:rev:'||did)::uuid END;
    SELECT ev.* INTO old_e FROM podiverzum_design.evidence ev WHERE ev.id=eid;
    IF old_e.id IS NOT NULL AND (old_e.item_id,old_e.relation_id,old_e.decision_id,old_e.evidence_kind)
         IS DISTINCT FROM (x.podcast_id,x.id,did,'person_episode_mentions') THEN
      n_review:=n_review+1;
      CONTINUE;
    END IF;
    change_at:=coalesce(x.ai_judged_at,x.created_at);
    IF old_d.id IS NOT NULL THEN
      IF old_d.policy_version IS DISTINCT FROM 'legacy:person_episode_mentions' THEN
        n_review:=n_review+1;
        CONTINUE;
      END IF;
      -- Undated edits to still-pending excerpts are observations only. Check the
      -- decision_id index for earlier observations even on reversions to baseline.
      IF old_e.id IS NOT NULL AND old_d.outcome='pending' AND old_d.actor='unknown'
         AND NOT old_d.locked AND NOT locked_new AND x.ai_judged_at IS NULL
         AND (old_d.outcome,old_d.confidence,old_d.reason,old_d.actor,old_d.model,old_d.detail)
           IS NOT DISTINCT FROM (outcome_new,x.final_relevance_score,x.ai_reason,actor_new,x.ai_model,detail_new)
         AND (old_e.raw_label,old_e.source_ref,old_e.confidence,old_e.captured_at,old_e.data->'ai_evidence_phrases')
           IS NOT DISTINCT FROM (x.mention_type,x.source,x.confidence,x.created_at,evidence_new->'ai_evidence_phrases')
         AND ((old_e.excerpt,old_e.data) IS DISTINCT FROM (x.evidence,evidence_new)
           OR EXISTS (SELECT FROM podiverzum_design.evidence o WHERE o.decision_id=did
             AND o.evidence_kind='person_episode_mentions:observation')) THEN
        SELECT o.* INTO observation FROM podiverzum_design.evidence o
        WHERE o.decision_id=did AND o.evidence_kind='person_episode_mentions:observation'
        ORDER BY o.ordinal DESC NULLS LAST, o.id DESC LIMIT 1;
        IF observation.id IS NOT NULL THEN
          IF (observation.item_id,observation.relation_id,observation.raw_label,observation.source_ref,
              observation.confidence,observation.data->>'base_evidence_id')
             IS DISTINCT FROM (x.podcast_id,x.id,x.mention_type,x.source,x.confidence,old_e.id::text)
             OR coalesce(observation.ordinal,0)<1 THEN
            n_review:=n_review+1;
            CONTINUE;
          END IF;
          IF (observation.excerpt,observation.data->'snapshot') IS NOT DISTINCT FROM
             (x.evidence,evidence_new) THEN CONTINUE; END IF;
        END IF;
        prior_eid:=coalesce(observation.id,old_e.id);
        payload:=jsonb_build_array(x.mention_type,x.source,x.evidence,x.confidence,evidence_new)::text;
        INSERT INTO podiverzum_design.evidence(id,item_id,relation_id,decision_id,evidence_kind,ordinal,
          raw_label,source_ref,excerpt,confidence,captured_at,data)
        VALUES(md5('person_episode_mentions:observation:'||did||':'||prior_eid||':'||payload)::uuid,
          x.podcast_id,x.id,did,'person_episode_mentions:observation',coalesce(observation.ordinal,0)+1,
          x.mention_type,x.source,x.evidence,x.confidence,statement_timestamp(),
          jsonb_build_object('snapshot',evidence_new,'source_created_at',x.created_at AT TIME ZONE 'UTC',
            'source_updated_at',NULL,'previous_evidence_id',prior_eid,'base_evidence_id',old_e.id));
        n_obs:=n_obs+1;
        n_ev:=n_ev+1;
        CONTINUE;
      END IF;
      IF (old_d.outcome,old_d.confidence,old_d.reason,old_d.actor,old_d.model,old_d.locked,old_d.detail)
           IS NOT DISTINCT FROM (outcome_new,x.final_relevance_score,x.ai_reason,actor_new,x.ai_model,locked_new,detail_new)
         AND (old_e.id IS NULL OR (old_e.raw_label,old_e.source_ref,old_e.excerpt,old_e.confidence,old_e.captured_at,old_e.data)
           IS NOT DISTINCT FROM (x.mention_type,x.source,x.evidence,x.confidence,x.created_at,evidence_new)) THEN
        IF old_e.id IS NOT NULL THEN CONTINUE; END IF;
        IF old_d.locked OR old_d.actor ~* '^(manual|human)($|[_:])' THEN n_review:=n_review+1; CONTINUE; END IF;
      ELSE
        -- Only a dated machine review may supersede an earlier automatic decision.
        IF old_d.locked OR locked_new OR old_e.id IS NULL
           OR old_d.actor !~ '^(unknown$|ai$|person_openai_|deterministic_)'
           OR actor_new !~ '^(ai$|person_openai_|deterministic_)'
           OR x.ai_judged_at IS NULL OR x.ai_judged_at<=old_d.made_at OR x.ai_judged_at>now() THEN
          n_review:=n_review+1;
          CONTINUE;
        END IF;
        did:=md5('person_episode_mentions:publication:rev:'||old_d.id||':'||extract(epoch from change_at)::text)::uuid;
        eid:=md5('person_episode_mentions:evidence:rev:'||did)::uuid;
        UPDATE podiverzum_design.decisions d SET closed_at=change_at
        WHERE d.id=old_d.id AND d.closed_at IS NULL AND NOT d.locked;
        IF NOT FOUND THEN RAISE EXCEPTION 'Role decision changed concurrently'; END IF;
        n_rev:=n_rev+1;
      END IF;
    ELSIF EXISTS (SELECT FROM podiverzum_design.decisions d WHERE d.id=did) OR old_e.id IS NOT NULL THEN
      n_review:=n_review+1;
      CONTINUE;
    END IF;
    IF x.rid IS NULL THEN
      INSERT INTO podiverzum_design.relations(id,subject_id,object_id,role,scope_key)
      VALUES (x.id,x.episode_id,x.person_id,role_new,'person_episode_mentions:'||x.mention_type)
      ON CONFLICT DO NOTHING;
      IF NOT FOUND THEN n_review:=n_review+1; CONTINUE; END IF;
      n_rel:=n_rel+1;
    END IF;
    IF did IS DISTINCT FROM old_d.id THEN
      INSERT INTO podiverzum_design.decisions(id,relation_id,question,outcome,confidence,reason,actor,model,
        policy_version,reopen_on_change,locked,made_at,detail,previous_id)
      VALUES(did,x.id,'publication',outcome_new,x.final_relevance_score,x.ai_reason,actor_new,x.ai_model,
        'legacy:person_episode_mentions',false,locked_new,change_at,detail_new,old_d.id);
      n_dec:=n_dec+1;
    END IF;
    INSERT INTO podiverzum_design.evidence(id,item_id,relation_id,decision_id,evidence_kind,raw_label,source_ref,
       excerpt,confidence,captured_at,data)
    VALUES(eid,x.podcast_id,x.id,did,'person_episode_mentions',x.mention_type,x.source,
       x.evidence,x.confidence,x.created_at,evidence_new);
    n_ev:=n_ev+1;
  END LOOP;
  v_note:=v_note||jsonb_build_object('role_slot',v_slot%512,'role_seen',n_seen,'role_relations',n_rel,
    'role_decisions',n_dec,'role_revisions',n_rev,'role_evidence',n_ev,'role_observations',n_obs,'role_review',n_review,
    'role_at_limit',n_dec>=200 OR n_ev>=200);
END;
