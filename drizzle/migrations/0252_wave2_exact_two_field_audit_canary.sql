-- Default-off, two independently source-reviewed real fields only.
-- No content changes from this migration. No provider calls or new paid work.
CREATE SCHEMA wave2_audit_private;
REVOKE ALL ON SCHEMA wave2_audit_private FROM PUBLIC;
GRANT USAGE ON SCHEMA wave2_audit_private TO service_role;
CREATE TABLE wave2_audit_private.field_canary_log (
 episode_id uuid PRIMARY KEY,
 field_name text NOT NULL CHECK(field_name IN ('ai_summary','seo_description')),
 source_fingerprint text NOT NULL,
 result_sha text NOT NULL,
 clean_hash text NOT NULL,
 before_fields jsonb NOT NULL,
 after_fields jsonb NOT NULL,
 after_fingerprint text NOT NULL,
 before_derivation jsonb,
 original_ai_enriched_at timestamptz,
 approval_ref text NOT NULL,
 reviewer_ref text NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT now(),
 rolled_back_at timestamptz,
 rollback_ref text
);
ALTER TABLE wave2_audit_private.field_canary_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE wave2_audit_private.field_canary_log FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE wave2_audit_private.field_canary_log TO service_role;
-- No anonymous/authenticated functions or data access. Service role is the
-- existing privileged scheduler/admin path, direct PostgreSQL access unchanged.

CREATE OR REPLACE FUNCTION public.wave2_apply_exact_two_canary_v1(p_episode uuid,p_approval_ref text)
RETURNS text LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $fn$
DECLARE m record; i rss_wave2_items; e episodes; c jsonb; n integer;
  expected jsonb; next_fields jsonb; w jsonb; after_input jsonb; d_before jsonb; ctl jsonb;
BEGIN
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_exact_two_canary_controls';
 IF ctl->>'enabled' IS DISTINCT FROM 'true' OR ctl->>'scope' IS DISTINCT FROM 'wave2_real_two_v1'
 OR nullif(btrim(p_approval_ref),'') IS NULL OR ctl->>'approval_ref' IS DISTINCT FROM p_approval_ref
 OR ctl->>'reviewer_ref' IS DISTINCT FROM 'pr82_86df6a2f_actual_rollback_source_review'
 OR coalesce((ctl->>'expires_at')::timestamptz,'-infinity'::timestamptz) <= now()
 THEN RETURN 'apply_not_authorized'; END IF;
 SELECT * INTO m FROM (VALUES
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
 ) v(id,podcast_id,field,fingerprint,result_sha,old_fields_sha,clean_hash) WHERE id=p_episode;
 IF NOT FOUND THEN RETURN 'not_exact_canary'; END IF;
 IF NOT lock_legacy_editorial_extension_v1(p_episode) THEN RETURN 'missing_source'; END IF;
 IF EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id=p_episode) THEN RETURN 'already_processed'; END IF;
 IF EXISTS(SELECT 1 FROM rss_wave2_jobs WHERE status<>'ingested') THEN RETURN 'wave2_open_jobs'; END IF;
 SELECT * INTO i FROM rss_wave2_items WHERE target_id=p_episode AND lane='episode' FOR SHARE;
 IF NOT FOUND OR i.status IS DISTINCT FROM 'proposed' OR i.fingerprint IS DISTINCT FROM m.fingerprint
 OR i.snapshot IS DISTINCT FROM rss_wave2_input_v1('episode',p_episode)
 OR encode(sha256(convert_to(i.result::text,'UTF8')),'hex') IS DISTINCT FROM m.result_sha
 THEN RETURN 'source_or_proposal_changed'; END IF;
 SELECT * INTO e FROM episodes WHERE id=p_episode;
 IF e.podcast_id IS DISTINCT FROM m.podcast_id OR e.ai_summary_source IS DISTINCT FROM 'description'
 OR EXISTS(SELECT 1 FROM episode_article_candidates WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=p_episode AND status NOT IN('done','failed'))
 THEN RETURN 'protected_or_concurrent_work'; END IF;
 expected:=jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source);
 IF encode(sha256(convert_to(expected::text,'UTF8')),'hex') IS DISTINCT FROM m.old_fields_sha THEN RETURN 'old_fields_changed'; END IF;
 SELECT count(*) INTO n FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'=m.field;
 IF n<>1 THEN RETURN 'ambiguous_field_proposal'; END IF;
 SELECT x INTO c FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'=m.field;
 IF c->>'action' IS DISTINCT FROM 'replace' OR c->>'old_value' IS DISTINCT FROM expected->>m.field
 OR c->>'replacement' IS NULL OR c->>'replacement'=expected->>m.field
 OR coalesce(position(c->>'evidence' IN (i.snapshot->'source'->>(c->>'evidence_field'))),0)=0
 THEN RETURN 'field_or_evidence_changed'; END IF;
 IF p_episode='3705768d-22dc-4281-9267-2249a9dd2746'::uuid THEN
  IF is_hungarianish_public_ai_text(c->>'replacement') IS DISTINCT FROM false
   OR position('GTA 6' IN (i.snapshot->'source'->>'description'))=0
   OR position('The Game Awards 2023' IN (i.snapshot->'source'->>'description'))=0
   OR position('KOTOR' IN (i.snapshot->'source'->>'description'))=0
   OR position('Fortnite The Big Bang Event' IN (i.snapshot->'source'->>'description'))=0
  THEN RETURN 'reviewer_text_source_changed'; END IF;
  next_fields:=jsonb_set(expected,ARRAY[m.field],to_jsonb('Az APUTEST Podcast a GTA 6-ról, a 2023-as Game Awards díjátadóról, a KOTOR remake-jéről és a Fortnite Big Bang eseményéről beszél.'::text),false);
 ELSE
  next_fields:=jsonb_set(expected,ARRAY[m.field],to_jsonb(c->>'replacement'),false);
 END IF;
 IF is_hungarianish_public_ai_text(next_fields->>m.field) IS DISTINCT FROM true THEN RETURN 'language_guard'; END IF;
 SELECT to_jsonb(d) INTO d_before FROM episode_derivation_state d WHERE d.episode_id=p_episode;
 w:=legacy_editorial_write_fields_preserving_state_v1(p_episode,m.clean_hash,expected,next_fields);
 IF w->>'outcome' IS DISTINCT FROM 'field_local_preserved' THEN RAISE EXCEPTION 'apply_failed'; END IF;
 after_input:=rss_wave2_input_v1('episode',p_episode);
 IF after_input IS NULL OR after_input->'source' IS DISTINCT FROM i.snapshot->'source'
 OR after_input->'current'->>m.field IS DISTINCT FROM next_fields->>m.field
 OR after_input->>'fingerprint' IS NULL OR after_input->>'fingerprint'=i.fingerprint THEN RAISE EXCEPTION 'apply_readback'; END IF;
 INSERT INTO wave2_audit_private.field_canary_log(episode_id,field_name,source_fingerprint,result_sha,clean_hash,before_fields,after_fields,after_fingerprint,before_derivation,original_ai_enriched_at,approval_ref,reviewer_ref)
 VALUES(p_episode,m.field,i.fingerprint,m.result_sha,m.clean_hash,expected,next_fields,after_input->>'fingerprint',d_before,e.ai_enriched_at,p_approval_ref,ctl->>'reviewer_ref');
 RETURN 'applied_field_local_audited';
END $fn$;
REVOKE ALL ON FUNCTION public.wave2_apply_exact_two_canary_v1(uuid,text) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_apply_exact_two_canary_v1(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.wave2_rollback_exact_two_canary_v1(p_episode uuid,p_rollback_ref text)
RETURNS text LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $fn$
DECLARE b wave2_audit_private.field_canary_log; e episodes; live jsonb; d_current jsonb; w jsonb;
BEGIN
 IF nullif(btrim(p_rollback_ref),'') IS NULL THEN RETURN 'rollback_ref_required'; END IF;
 IF NOT lock_legacy_editorial_extension_v1(p_episode) THEN RETURN 'missing_source'; END IF;
 SELECT * INTO b FROM wave2_audit_private.field_canary_log WHERE episode_id=p_episode AND rolled_back_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN 'no_active_log'; END IF;
 SELECT * INTO e FROM episodes WHERE id=p_episode;
 SELECT to_jsonb(d) INTO d_current FROM episode_derivation_state d WHERE d.episode_id=p_episode;
 live:=rss_wave2_input_v1('episode',p_episode);
 IF live IS NULL OR live->>'fingerprint' IS DISTINCT FROM b.after_fingerprint
 OR jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source) IS DISTINCT FROM b.after_fields
 OR d_current IS DISTINCT FROM b.before_derivation OR e.ai_enriched_at IS DISTINCT FROM b.original_ai_enriched_at
 OR EXISTS(SELECT 1 FROM episode_article_candidates WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=p_episode AND status NOT IN('done','failed'))
 THEN RETURN 'later_edit_or_source_preserved'; END IF;
 w:=legacy_editorial_write_fields_preserving_state_v1(p_episode,b.clean_hash,b.after_fields,b.before_fields);
 IF w->>'outcome' IS DISTINCT FROM 'field_local_preserved'
 OR rss_wave2_input_v1('episode',p_episode)->>'fingerprint' IS DISTINCT FROM b.source_fingerprint
 THEN RAISE EXCEPTION 'rollback_readback_failed'; END IF;
 UPDATE wave2_audit_private.field_canary_log SET rolled_back_at=now(),rollback_ref=p_rollback_ref WHERE episode_id=p_episode;
 RETURN 'rolled_back_field_local_audited';
END $fn$;
REVOKE ALL ON FUNCTION public.wave2_rollback_exact_two_canary_v1(uuid,text) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_rollback_exact_two_canary_v1(uuid,text) TO service_role;

-- Extend the existing oldest-edit undo wrapper, preserving its lock order,
-- existing ACL and SECURITY DEFINER mode. Any active Wave2 audit is newer.
CREATE OR REPLACE FUNCTION public.undo_ai_summary_restore_v1(p_episode_id uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM 1 FROM episode_clean_text WHERE episode_id=p_episode_id FOR SHARE;
 PERFORM 1 FROM episode_derivation_state WHERE episode_id=p_episode_id FOR UPDATE;
 PERFORM 1 FROM episodes WHERE id=p_episode_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 OR EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 THEN RETURN 'skip_newer_editorial_repair'; END IF;
 RETURN undo_ai_summary_restore_unstacked_v1(p_episode_id);
END $function$;
-- No settings row is created or enabled; root must set exact scope, approved
-- reference, reviewer reference and short expiry after separate user approval.
