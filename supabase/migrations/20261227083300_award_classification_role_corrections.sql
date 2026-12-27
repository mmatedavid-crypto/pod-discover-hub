-- Positive role corrections only; negative/ambiguous evidence is never auto-rejected.
-- Service-only, dry run by default. Requires settled complete review job and explicit per-item approval.
CREATE OR REPLACE FUNCTION public.award_classification_quote_role_v1(_pid uuid,_podcast uuid,_name text,_role text,
 _field text,_quote text,_title text,_description text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE q text; f text; prefix text; descriptor text; anchor jsonb;
BEGIN
 IF _role NOT IN('guest','host') OR _field NOT IN('title','rss') OR _quote IS NULL OR length(_quote) NOT BETWEEN 12 AND 320 THEN RETURN NULL; END IF;
 q:=public.person_text_fold_v1(_quote);
 f:=public.person_text_fold_v1(CASE _field WHEN 'title' THEN _title ELSE _description END);
 IF coalesce(q,'')='' OR position(q IN coalesce(f,''))=0 THEN RETURN NULL; END IF;
 prefix:=(CASE _role WHEN 'guest' THEN 'vendeg: ' ELSE 'musorvezeto: ' END)||public.person_text_fold_v1(_name)||', ';
 IF left(q,length(prefix)) IS DISTINCT FROM prefix THEN RETURN NULL; END IF;
 descriptor:=substr(q,length(prefix)+1);
 IF length(descriptor)<6 OR descriptor ~ '[:;|]' THEN RETURN NULL; END IF;
 anchor:=public.person_role_label_anchor_v1(_pid,_podcast,descriptor);
 -- Show-local prior acceptance can be circular for this old AI cohort; require external wiki context.
 IF anchor->>'anchor' IS DISTINCT FROM 'wiki_context' THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('role',_role,'field',_field,'quote',_quote,'normalized_descriptor',descriptor,'identity',anchor);
END $$;
CREATE OR REPLACE FUNCTION public.apply_award_classification_roles_v1(_ref text,_token uuid,_items jsonb,_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE j public.award_classification_review_jobs; it jsonb; m public.person_episode_mentions; pe public.people; e public.episodes;
 d public.person_pair_dispositions; old_json jsonb; new_json jsonb; h jsonb; a jsonb; b jsonb; role text; pair_hash text;
 old_gate jsonb; new_gate jsonb; rep bigint; total bigint; out jsonb:='[]'; audit_id bigint; pid uuid; eid uuid;
BEGIN
 IF _dry_run IS NULL OR jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 25 THEN RAISE EXCEPTION 'bounded explicit role corrections required'; END IF;
 SELECT * INTO j FROM award_classification_review_jobs WHERE ref=_ref AND token=_token AND settled_at IS NOT NULL AND terminal_account->>'complete'='true';
 IF NOT FOUND THEN RAISE EXCEPTION 'classification_not_fully_accounted'; END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
   role:=it->>'role'; h:=it->'db_guard'; pid:=NULL; eid:=NULL;
   IF coalesce(it->>'id','') !~ '^[0-9a-fA-F-]{36} OR it->>'verdict' IS DISTINCT FROM 'change_role'
      OR coalesce(role,'') NOT IN('host','guest') OR (it->>'id')::uuid<>ALL(j.candidate_ids)
      OR it->>'primary_output_sha256' IS DISTINCT FROM j.terminal_account->'primary'->>'output_sha256'
      OR it->>'independent_output_sha256' IS DISTINCT FROM j.terminal_account->'independent'->>'output_sha256'
      OR it->'primary'->>'verdict' IS DISTINCT FROM 'change_role' OR it->'independent'->>'verdict' IS DISTINCT FROM 'change_role'
      OR it->'primary'->>'role' IS DISTINCT FROM role OR it->'independent'->>'role' IS DISTINCT FROM role
   THEN out:=out||jsonb_build_object('id',it->>'id','outcome','unapproved_or_incomplete'); CONTINUE; END IF;
   SELECT m0.person_id,m0.episode_id INTO pid,eid FROM person_episode_mentions m0 WHERE m0.id=(it->>'id')::uuid;
   IF NOT FOUND THEN out:=out||jsonb_build_object('id',it->>'id','outcome','missing'); CONTINUE; END IF;
   PERFORM pg_advisory_xact_lock(hashtext('person_pair:'||pid::text||':'||eid::text));
   SELECT * INTO pe FROM people WHERE id=pid FOR UPDATE;
   SELECT * INTO e FROM episodes WHERE id=eid FOR SHARE;
   SELECT * INTO m FROM person_episode_mentions WHERE id=(it->>'id')::uuid FOR UPDATE;
   PERFORM 1 FROM person_relevance_work w WHERE w.person_id=pid AND w.episode_id=eid FOR UPDATE;
   SELECT * INTO d FROM person_pair_dispositions WHERE person_id=pid AND episode_id=eid FOR UPDATE;
   IF NOT FOUND OR d.disposition IS DISTINCT FROM 'decided_accepted' OR d.decided_by IS DISTINCT FROM 'deterministic:pair-disposition-v5'
      OR m.person_id IS DISTINCT FROM pid OR m.episode_id IS DISTINCT FROM eid
      OR md5(to_jsonb(m)::text) IS DISTINCT FROM h->>'mention_hash' OR md5(to_jsonb(pe)::text) IS DISTINCT FROM h->>'person_hash'
      OR md5(to_jsonb(d)::text) IS DISTINCT FROM h->>'disposition_hash'
      OR md5(jsonb_build_object('title',e.title,'description',e.description)::text) IS DISTINCT FROM h->>'source_hash'
      OR pe.is_public IS DISTINCT FROM true OR coalesce(pe.manually_seeded,false) OR coalesce(pe.manual_approved,false)
      OR coalesce(pe.editorial_priority,false) OR coalesce(pe.identity_ambiguous,false) OR coalesce(pe.duplicate_candidate,false)
      OR coalesce(pe.needs_human_review_identity,false) OR public.person_canonical_identity_id_v1(pid) IS DISTINCT FROM pid
      OR public.person_role_label_block_v1(pid,eid) IS DISTINCT FROM 'pair_decided_or_conflict'
      OR m.relevance_status IS DISTINCT FROM 'accepted' OR m.source IS DISTINCT FROM 'ai_summary'
      OR coalesce(m.validation_source,'') NOT IN('ai','person_openai_batch_v1','person_openai_escalation_v1')
      OR m.ai_identity_match IN('different_person_same_name','substring_false_positive')
      OR (m.mention_type=role AND m.role_type='participant')
   THEN out:=out||jsonb_build_object('id',it->>'id','outcome','stale_protected_or_no_change'); CONTINUE; END IF;
   -- No other pair mention, active lease, host or publisher credit override.
   PERFORM x.id FROM person_episode_mentions x WHERE x.person_id=pid AND x.episode_id=eid ORDER BY x.id FOR UPDATE;
   SELECT md5(jsonb_agg(to_jsonb(x) ORDER BY x.id)::text),count(*) INTO pair_hash,total FROM person_episode_mentions x WHERE x.person_id=pid AND x.episode_id=eid;
   IF pair_hash IS DISTINCT FROM h->>'pair_hash' OR total<>1
      OR EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id=pid AND w.episode_id=eid AND w.lease_until>now())
      OR public.match_person_host_rule_v1(pid,eid) IS NOT NULL
      OR EXISTS(SELECT 1 FROM person_episode_credit_rules cr WHERE cr.active AND cr.podcast_id=e.podcast_id)
   THEN out:=out||jsonb_build_object('id',it->>'id','outcome','pair_conflict'); CONTINUE; END IF;
   a:=public.award_classification_quote_role_v1(pid,e.podcast_id,pe.name,role,it->'primary'->>'evidence_field',it->'primary'->>'quote',e.title,e.description);
   b:=public.award_classification_quote_role_v1(pid,e.podcast_id,pe.name,role,it->'independent'->>'evidence_field',it->'independent'->>'quote',e.title,e.description);
   IF a IS NULL OR b IS NULL THEN out:=out||jsonb_build_object('id',it->>'id','outcome','insufficient_role_identity_evidence'); CONTINUE; END IF;
   -- Check both quotes for repeated footer in the recent 400 episodes.
   SELECT count(*),count(*) FILTER(WHERE x.id<>eid AND
      (position(public.person_text_fold_v1(a->>'quote') IN public.person_text_fold_v1(concat_ws(' ',x.title,x.description)))>0 OR
       position(public.person_text_fold_v1(b->>'quote') IN public.person_text_fold_v1(concat_ws(' ',x.title,x.description)))>0))
   INTO total,rep FROM (SELECT id,title,description FROM episodes WHERE podcast_id=e.podcast_id ORDER BY published_at DESC NULLS LAST LIMIT 400) x;
   IF rep>=3 AND rep::numeric>=0.2*greatest(total,1) THEN out:=out||jsonb_build_object('id',it->>'id','outcome','possible_series_footer'); CONTINUE; END IF;
   SELECT to_jsonb(v) INTO old_gate FROM person_public_episode_links_v1 v WHERE v.person_id=pid AND v.episode_id=eid;
   IF old_gate IS NULL OR old_gate->>'verified' IS DISTINCT FROM 'true' THEN out:=out||jsonb_build_object('id',it->>'id','outcome','not_canonical_public_link'); CONTINUE; END IF;
   IF _dry_run THEN out:=out||jsonb_build_object('id',it->>'id','outcome','ready_role_change','role',role); CONTINUE; END IF;
   old_json:=to_jsonb(m);
   UPDATE person_episode_mentions SET mention_type=role,role_type='participant',
      validation_source='deterministic_award_explicit_role_v1',
      role_reason='Kiadói szerepcímke, két független ellenőrzés és igazolt személyazonosság.',
      source_evidence=coalesce(source_evidence,'{}'::jsonb)||jsonb_build_object('award_classification_role_v1',jsonb_build_object('ref',_ref,'primary',a,'independent',b))
      WHERE id=m.id AND md5(to_jsonb(person_episode_mentions)::text)=h->>'mention_hash' RETURNING to_jsonb(person_episode_mentions) INTO new_json;
   IF NOT FOUND OR new_json->>'mention_type' IS DISTINCT FROM role OR new_json->>'role_type' IS DISTINCT FROM 'participant'
      OR new_json->>'validation_source' IS DISTINCT FROM 'deterministic_award_explicit_role_v1'
      OR (new_json-ARRAY['mention_type','role_type','validation_source','role_reason','source_evidence']) IS DISTINCT FROM (old_json-ARRAY['mention_type','role_type','validation_source','role_reason','source_evidence'])
   THEN RAISE EXCEPTION 'classification_role_write_conflict'; END IF;
   SELECT to_jsonb(v) INTO new_gate FROM person_public_episode_links_v1 v WHERE v.person_id=pid AND v.episode_id=eid;
   IF new_gate->>'page_role' IS DISTINCT FROM 'participant' OR new_gate->>'mention_type' IS DISTINCT FROM role OR new_gate->>'verified' IS DISTINCT FROM 'true'
   THEN RAISE EXCEPTION 'classification_public_gate_mismatch'; END IF;
   INSERT INTO person_pair_lane_audit(lane,action,person_id,episode_id,mention_id,rule_version,before_state,after_state,evidence)
   VALUES('award_classification','role_change',pid,eid,m.id,'award-explicit-role-v1',old_json,new_json,
    jsonb_build_object('ref',_ref,'db_guard',h,'primary',a,'independent',b,'old_public_gate',old_gate,'new_public_gate',new_gate))
    RETURNING id INTO audit_id;
   out:=out||jsonb_build_object('id',it->>'id','outcome','applied','audit_id',audit_id);
 END LOOP;
 RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.undo_award_classification_roles_v1(_ref text,_audit_ids bigint[],_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a public.person_pair_lane_audit; m public.person_episode_mentions; e public.episodes; pe public.people; d public.person_pair_dispositions;
 b jsonb; restored jsonb; gate jsonb; out jsonb:='[]';
BEGIN
 IF _ref IS NULL OR _dry_run IS NULL OR _audit_ids IS NULL OR cardinality(_audit_ids) NOT BETWEEN 1 AND 25 THEN RAISE EXCEPTION 'explicit bounded rollback required'; END IF;
 FOR a IN SELECT * FROM person_pair_lane_audit WHERE id=ANY(_audit_ids) AND lane='award_classification'
   AND action='role_change' AND undone_at IS NULL AND evidence->>'ref'=_ref ORDER BY id DESC LOOP
   PERFORM pg_advisory_xact_lock(hashtext('person_pair:'||a.person_id::text||':'||a.episode_id::text));
   SELECT * INTO pe FROM people WHERE id=a.person_id FOR UPDATE;
   SELECT * INTO e FROM episodes WHERE id=a.episode_id FOR SHARE;
   SELECT * INTO m FROM person_episode_mentions WHERE id=a.mention_id FOR UPDATE;
   PERFORM 1 FROM person_relevance_work w WHERE w.person_id=a.person_id AND w.episode_id=a.episode_id FOR UPDATE;
   SELECT * INTO d FROM person_pair_dispositions WHERE person_id=a.person_id AND episode_id=a.episode_id FOR UPDATE;
   IF NOT FOUND OR to_jsonb(m) IS DISTINCT FROM a.after_state
      OR md5(to_jsonb(pe)::text) IS DISTINCT FROM a.evidence->'db_guard'->>'person_hash'
      OR md5(to_jsonb(d)::text) IS DISTINCT FROM a.evidence->'db_guard'->>'disposition_hash'
      OR md5(jsonb_build_object('title',e.title,'description',e.description)::text) IS DISTINCT FROM a.evidence->'db_guard'->>'source_hash'
      OR (SELECT count(*) FROM person_episode_mentions x WHERE x.person_id=a.person_id AND x.episode_id=a.episode_id)<>1
      OR EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id=a.person_id AND w.episode_id=a.episode_id AND w.lease_until>now())
      OR EXISTS(SELECT 1 FROM person_pair_lane_audit z WHERE z.person_id=a.person_id AND z.episode_id=a.episode_id AND z.id>a.id)
    THEN out:=out||jsonb_build_object('audit_id',a.id,'outcome','stale_skip'); CONTINUE; END IF;
   IF _dry_run THEN out:=out||jsonb_build_object('audit_id',a.id,'outcome','ready_restore'); CONTINUE; END IF;
   b:=a.before_state;
   UPDATE person_episode_mentions SET mention_type=b->>'mention_type',role_type=b->>'role_type',validation_source=b->>'validation_source',
      role_reason=b->>'role_reason',source_evidence=CASE WHEN b->'source_evidence'='null'::jsonb THEN NULL ELSE b->'source_evidence' END
      WHERE id=a.mention_id AND to_jsonb(person_episode_mentions)=a.after_state RETURNING to_jsonb(person_episode_mentions) INTO restored;
   IF NOT FOUND OR restored IS DISTINCT FROM b THEN RAISE EXCEPTION 'classification_exact_rollback_failed'; END IF;
   SELECT to_jsonb(v) INTO gate FROM person_public_episode_links_v1 v WHERE v.person_id=a.person_id AND v.episode_id=a.episode_id;
   IF gate IS DISTINCT FROM a.evidence->'old_public_gate' THEN RAISE EXCEPTION 'classification_rollback_public_gate_mismatch'; END IF;
   UPDATE person_pair_lane_audit SET undone_at=now(),undone_by='award_classification_exact_rollback' WHERE id=a.id;
   INSERT INTO person_pair_lane_audit(lane,action,person_id,episode_id,mention_id,rule_version,before_state,after_state,evidence)
    VALUES('award_classification','undo',a.person_id,a.episode_id,a.mention_id,a.rule_version,a.after_state,b,jsonb_build_object('ref',_ref,'undo_of',a.id));
   out:=out||jsonb_build_object('audit_id',a.id,'outcome','restored');
 END LOOP;
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.award_classification_quote_role_v1(uuid,uuid,text,text,text,text,text,text),
 public.apply_award_classification_roles_v1(text,uuid,jsonb,boolean),public.undo_award_classification_roles_v1(text,bigint[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_award_classification_roles_v1(text,uuid,jsonb,boolean),public.undo_award_classification_roles_v1(text,bigint[],boolean) TO service_role;
 OR it->>'approved' IS DISTINCT FROM 'true' OR it->>'verdict' IS DISTINCT FROM 'change_role'
      OR coalesce(role,'') NOT IN('host','guest') OR (it->>'id')::uuid<>ALL(j.candidate_ids)
      OR it->>'primary_output_sha256' IS DISTINCT FROM j.terminal_account->'primary'->>'output_sha256'
      OR it->>'independent_output_sha256' IS DISTINCT FROM j.terminal_account->'independent'->>'output_sha256'
      OR it->'primary'->>'verdict' IS DISTINCT FROM 'change_role' OR it->'independent'->>'verdict' IS DISTINCT FROM 'change_role'
      OR it->'primary'->>'role' IS DISTINCT FROM role OR it->'independent'->>'role' IS DISTINCT FROM role
   THEN out:=out||jsonb_build_object('id',it->>'id','outcome','unapproved_or_incomplete'); CONTINUE; END IF;
   SELECT m0.person_id,m0.episode_id INTO pid,eid FROM person_episode_mentions m0 WHERE m0.id=(it->>'id')::uuid;
   IF NOT FOUND THEN out:=out||jsonb_build_object('id',it->>'id','outcome','missing'); CONTINUE; END IF;
   PERFORM pg_advisory_xact_lock(hashtext('person_pair:'||pid::text||':'||eid::text));
   SELECT * INTO pe FROM people WHERE id=pid FOR UPDATE;
   SELECT * INTO e FROM episodes WHERE id=eid FOR SHARE;
   SELECT * INTO m FROM person_episode_mentions WHERE id=(it->>'id')::uuid FOR UPDATE;
   PERFORM 1 FROM person_relevance_work w WHERE w.person_id=pid AND w.episode_id=eid FOR UPDATE;
   SELECT * INTO d FROM person_pair_dispositions WHERE person_id=pid AND episode_id=eid FOR UPDATE;
   IF NOT FOUND OR d.disposition IS DISTINCT FROM 'decided_accepted' OR d.decided_by IS DISTINCT FROM 'deterministic:pair-disposition-v5'
      OR m.person_id IS DISTINCT FROM pid OR m.episode_id IS DISTINCT FROM eid
      OR md5(to_jsonb(m)::text) IS DISTINCT FROM h->>'mention_hash' OR md5(to_jsonb(pe)::text) IS DISTINCT FROM h->>'person_hash'
      OR md5(to_jsonb(d)::text) IS DISTINCT FROM h->>'disposition_hash'
      OR md5(jsonb_build_object('title',e.title,'description',e.description)::text) IS DISTINCT FROM h->>'source_hash'
      OR pe.is_public IS DISTINCT FROM true OR coalesce(pe.manually_seeded,false) OR coalesce(pe.manual_approved,false)
      OR coalesce(pe.editorial_priority,false) OR coalesce(pe.identity_ambiguous,false) OR coalesce(pe.duplicate_candidate,false)
      OR coalesce(pe.needs_human_review_identity,false) OR public.person_canonical_identity_id_v1(pid) IS DISTINCT FROM pid
      OR public.person_role_label_block_v1(pid,eid) IS DISTINCT FROM 'pair_decided_or_conflict'
      OR m.relevance_status IS DISTINCT FROM 'accepted' OR m.source IS DISTINCT FROM 'ai_summary'
      OR coalesce(m.validation_source,'') NOT IN('ai','person_openai_batch_v1','person_openai_escalation_v1')
      OR m.ai_identity_match IN('different_person_same_name','substring_false_positive')
      OR (m.mention_type=role AND m.role_type='participant')
   THEN out:=out||jsonb_build_object('id',it->>'id','outcome','stale_protected_or_no_change'); CONTINUE; END IF;
   -- No other pair mention, active lease, host or publisher credit override.
   PERFORM x.id FROM person_episode_mentions x WHERE x.person_id=pid AND x.episode_id=eid ORDER BY x.id FOR UPDATE;
   SELECT md5(jsonb_agg(to_jsonb(x) ORDER BY x.id)::text),count(*) INTO pair_hash,total FROM person_episode_mentions x WHERE x.person_id=pid AND x.episode_id=eid;
   IF pair_hash IS DISTINCT FROM h->>'pair_hash' OR total<>1
      OR EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id=pid AND w.episode_id=eid AND w.lease_until>now())
      OR public.match_person_host_rule_v1(pid,eid) IS NOT NULL
      OR EXISTS(SELECT 1 FROM person_episode_credit_rules cr WHERE cr.active AND cr.podcast_id=e.podcast_id)
   THEN out:=out||jsonb_build_object('id',it->>'id','outcome','pair_conflict'); CONTINUE; END IF;
   a:=public.award_classification_quote_role_v1(pid,e.podcast_id,pe.name,role,it->'primary'->>'evidence_field',it->'primary'->>'quote',e.title,e.description);
   b:=public.award_classification_quote_role_v1(pid,e.podcast_id,pe.name,role,it->'independent'->>'evidence_field',it->'independent'->>'quote',e.title,e.description);
   IF a IS NULL OR b IS NULL THEN out:=out||jsonb_build_object('id',it->>'id','outcome','insufficient_role_identity_evidence'); CONTINUE; END IF;
   -- Check both quotes for repeated footer in the recent 400 episodes.
   SELECT count(*),count(*) FILTER(WHERE x.id<>eid AND
      (position(public.person_text_fold_v1(a->>'quote') IN public.person_text_fold_v1(concat_ws(' ',x.title,x.description)))>0 OR
       position(public.person_text_fold_v1(b->>'quote') IN public.person_text_fold_v1(concat_ws(' ',x.title,x.description)))>0))
   INTO total,rep FROM (SELECT id,title,description FROM episodes WHERE podcast_id=e.podcast_id ORDER BY published_at DESC NULLS LAST LIMIT 400) x;
   IF rep>=3 AND rep::numeric>=0.2*greatest(total,1) THEN out:=out||jsonb_build_object('id',it->>'id','outcome','possible_series_footer'); CONTINUE; END IF;
   SELECT to_jsonb(v) INTO old_gate FROM person_public_episode_links_v1 v WHERE v.person_id=pid AND v.episode_id=eid;
   IF old_gate IS NULL OR old_gate->>'verified' IS DISTINCT FROM 'true' THEN out:=out||jsonb_build_object('id',it->>'id','outcome','not_canonical_public_link'); CONTINUE; END IF;
   IF _dry_run THEN out:=out||jsonb_build_object('id',it->>'id','outcome','ready_role_change','role',role); CONTINUE; END IF;
   old_json:=to_jsonb(m);
   UPDATE person_episode_mentions SET mention_type=role,role_type='participant',
      validation_source='deterministic_award_explicit_role_v1',
      role_reason='Kiadói szerepcímke, két független ellenőrzés és igazolt személyazonosság.',
      source_evidence=coalesce(source_evidence,'{}'::jsonb)||jsonb_build_object('award_classification_role_v1',jsonb_build_object('ref',_ref,'primary',a,'independent',b))
      WHERE id=m.id AND md5(to_jsonb(person_episode_mentions)::text)=h->>'mention_hash' RETURNING to_jsonb(person_episode_mentions) INTO new_json;
   IF NOT FOUND OR new_json->>'mention_type' IS DISTINCT FROM role OR new_json->>'role_type' IS DISTINCT FROM 'participant'
      OR new_json->>'validation_source' IS DISTINCT FROM 'deterministic_award_explicit_role_v1'
      OR (new_json-ARRAY['mention_type','role_type','validation_source','role_reason','source_evidence']) IS DISTINCT FROM (old_json-ARRAY['mention_type','role_type','validation_source','role_reason','source_evidence'])
   THEN RAISE EXCEPTION 'classification_role_write_conflict'; END IF;
   SELECT to_jsonb(v) INTO new_gate FROM person_public_episode_links_v1 v WHERE v.person_id=pid AND v.episode_id=eid;
   IF new_gate->>'page_role' IS DISTINCT FROM 'participant' OR new_gate->>'mention_type' IS DISTINCT FROM role OR new_gate->>'verified' IS DISTINCT FROM 'true'
   THEN RAISE EXCEPTION 'classification_public_gate_mismatch'; END IF;
   INSERT INTO person_pair_lane_audit(lane,action,person_id,episode_id,mention_id,rule_version,before_state,after_state,evidence)
   VALUES('award_classification','role_change',pid,eid,m.id,'award-explicit-role-v1',old_json,new_json,
    jsonb_build_object('ref',_ref,'db_guard',h,'primary',a,'independent',b,'old_public_gate',old_gate,'new_public_gate',new_gate))
    RETURNING id INTO audit_id;
   out:=out||jsonb_build_object('id',it->>'id','outcome','applied','audit_id',audit_id);
 END LOOP;
 RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.undo_award_classification_roles_v1(_ref text,_audit_ids bigint[],_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a public.person_pair_lane_audit; m public.person_episode_mentions; e public.episodes; pe public.people; d public.person_pair_dispositions;
 b jsonb; restored jsonb; gate jsonb; out jsonb:='[]';
BEGIN
 IF _ref IS NULL OR _dry_run IS NULL OR _audit_ids IS NULL OR cardinality(_audit_ids) NOT BETWEEN 1 AND 25 THEN RAISE EXCEPTION 'explicit bounded rollback required'; END IF;
 FOR a IN SELECT * FROM person_pair_lane_audit WHERE id=ANY(_audit_ids) AND lane='award_classification'
   AND action='role_change' AND undone_at IS NULL AND evidence->>'ref'=_ref ORDER BY id DESC LOOP
   PERFORM pg_advisory_xact_lock(hashtext('person_pair:'||a.person_id::text||':'||a.episode_id::text));
   SELECT * INTO pe FROM people WHERE id=a.person_id FOR UPDATE;
   SELECT * INTO e FROM episodes WHERE id=a.episode_id FOR SHARE;
   SELECT * INTO m FROM person_episode_mentions WHERE id=a.mention_id FOR UPDATE;
   PERFORM 1 FROM person_relevance_work w WHERE w.person_id=a.person_id AND w.episode_id=a.episode_id FOR UPDATE;
   SELECT * INTO d FROM person_pair_dispositions WHERE person_id=a.person_id AND episode_id=a.episode_id FOR UPDATE;
   IF NOT FOUND OR to_jsonb(m) IS DISTINCT FROM a.after_state
      OR md5(to_jsonb(pe)::text) IS DISTINCT FROM a.evidence->'db_guard'->>'person_hash'
      OR md5(to_jsonb(d)::text) IS DISTINCT FROM a.evidence->'db_guard'->>'disposition_hash'
      OR md5(jsonb_build_object('title',e.title,'description',e.description)::text) IS DISTINCT FROM a.evidence->'db_guard'->>'source_hash'
      OR (SELECT count(*) FROM person_episode_mentions x WHERE x.person_id=a.person_id AND x.episode_id=a.episode_id)<>1
      OR EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id=a.person_id AND w.episode_id=a.episode_id AND w.lease_until>now())
      OR EXISTS(SELECT 1 FROM person_pair_lane_audit z WHERE z.person_id=a.person_id AND z.episode_id=a.episode_id AND z.id>a.id)
    THEN out:=out||jsonb_build_object('audit_id',a.id,'outcome','stale_skip'); CONTINUE; END IF;
   IF _dry_run THEN out:=out||jsonb_build_object('audit_id',a.id,'outcome','ready_restore'); CONTINUE; END IF;
   b:=a.before_state;
   UPDATE person_episode_mentions SET mention_type=b->>'mention_type',role_type=b->>'role_type',validation_source=b->>'validation_source',
      role_reason=b->>'role_reason',source_evidence=CASE WHEN b->'source_evidence'='null'::jsonb THEN NULL ELSE b->'source_evidence' END
      WHERE id=a.mention_id AND to_jsonb(person_episode_mentions)=a.after_state RETURNING to_jsonb(person_episode_mentions) INTO restored;
   IF NOT FOUND OR restored IS DISTINCT FROM b THEN RAISE EXCEPTION 'classification_exact_rollback_failed'; END IF;
   SELECT to_jsonb(v) INTO gate FROM person_public_episode_links_v1 v WHERE v.person_id=a.person_id AND v.episode_id=a.episode_id;
   IF gate IS DISTINCT FROM a.evidence->'old_public_gate' THEN RAISE EXCEPTION 'classification_rollback_public_gate_mismatch'; END IF;
   UPDATE person_pair_lane_audit SET undone_at=now(),undone_by='award_classification_exact_rollback' WHERE id=a.id;
   INSERT INTO person_pair_lane_audit(lane,action,person_id,episode_id,mention_id,rule_version,before_state,after_state,evidence)
    VALUES('award_classification','undo',a.person_id,a.episode_id,a.mention_id,a.rule_version,a.after_state,b,jsonb_build_object('ref',_ref,'undo_of',a.id));
   out:=out||jsonb_build_object('audit_id',a.id,'outcome','restored');
 END LOOP;
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.award_classification_quote_role_v1(uuid,uuid,text,text,text,text,text,text),
 public.apply_award_classification_roles_v1(text,uuid,jsonb,boolean),public.undo_award_classification_roles_v1(text,bigint[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_award_classification_roles_v1(text,uuid,jsonb,boolean),public.undo_award_classification_roles_v1(text,bigint[],boolean) TO service_role;
