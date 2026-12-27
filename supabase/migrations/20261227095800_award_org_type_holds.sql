-- Scoped, optional migration: exactly two externally verified non-organization profiles.
-- No data writes on migration. RPC execution defaults dry run. service_role only.
CREATE OR REPLACE FUNCTION public.award_org_type_hold_v1(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c record; o public.organizations; before_org jsonb; after_org jsonb; sh text; n bigint;
  out jsonb := '[]'::jsonb;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR c IN SELECT * FROM (VALUES
    ('2a53a43e-5064-4871-86e9-d71d5534b2c9'::uuid,'Elon Musk','company','e8b34dc7855dc749b079cfac495bc6bd','7ddb28cdd9bb3cb81c87648a11d48356',5,'https://www.tesla.com/elon-musk'),
    ('dcc560d2-ecb8-485d-838f-33698daa0be0'::uuid,'Agatha Christie','other','9980581b5e3e806e14735737091e0315','20d5a8096b088373d80bd8ce2abe0e9a',9,'https://www.agathachristie.com/about-christie')
  ) v(id,name,kind,old_hash,source_hash,links,official_url) ORDER BY id LOOP
    SELECT * INTO o FROM organizations WHERE id=c.id FOR UPDATE;
    IF NOT FOUND OR o.name IS DISTINCT FROM c.name OR o.org_type IS DISTINCT FROM c.kind
      OR o.manually_seeded IS DISTINCT FROM false OR o.editorial_priority IS DISTINCT FROM false
      OR o.quality_hold_at IS NOT NULL OR o.quality_hold_released_at IS NOT NULL
      OR o.astra_verdict IS NOT NULL OR NOT(o.is_public AND o.is_indexable AND o.is_browsable_in_hub)
      OR md5(to_jsonb(o)::text) IS DISTINCT FROM c.old_hash THEN
      out := out || jsonb_build_object('id',c.id,'outcome','stale_or_protected'); CONTINUE;
    END IF;
    -- Serialize with row edits; FK referencing the locked org prevents new links while running.
    PERFORM m.id FROM episode_organization_map m WHERE m.organization_id=c.id ORDER BY m.id FOR UPDATE;
    PERFORM e.id FROM episodes e JOIN episode_organization_map m ON m.episode_id=e.id
      WHERE m.organization_id=c.id ORDER BY e.id FOR SHARE OF e;
    SELECT count(*),md5(coalesce(jsonb_agg(jsonb_build_object('map',to_jsonb(m),'title',e.title,'description',e.description) ORDER BY m.id),'[]'::jsonb)::text)
      INTO n,sh FROM episode_organization_map m JOIN episodes e ON e.id=m.episode_id WHERE m.organization_id=c.id;
    IF sh IS DISTINCT FROM c.source_hash OR n IS DISTINCT FROM c.links::bigint THEN
      out := out || jsonb_build_object('id',c.id,'outcome','source_changed'); CONTINUE;
    END IF;
    IF _dry_run THEN
      out := out || jsonb_build_object('id',c.id,'outcome','ready_hold','links_preserved',n); CONTINUE;
    END IF;
    before_org := to_jsonb(o);
    UPDATE organizations SET quality_hold_at=now(), quality_hold_reason='verified_person_not_organization',
      is_indexable=false,is_browsable_in_hub=false,browsable_reason='quality_hold',updated_at=now()
      WHERE id=c.id AND md5(to_jsonb(organizations)::text)=c.old_hash RETURNING to_jsonb(organizations) INTO after_org;
    IF NOT FOUND OR (after_org->>'is_indexable')::boolean IS DISTINCT FROM false
      OR (after_org->>'is_browsable_in_hub')::boolean IS DISTINCT FROM false THEN
       RAISE EXCEPTION 'classification_hold_verification_failed';
    END IF;
    INSERT INTO organization_quality_hold_log(organization_id,action,reason,evidence,before_state,run_id)
      VALUES(c.id,'hold','verified_person_not_organization',jsonb_build_object('policy','award_org_type_hold_v1',
       'official_url',c.official_url,'source_hash',sh,'links_preserved',n,'old_hash',c.old_hash,'after_hash',md5(after_org::text)),
       before_org,_run_id);
    out := out || jsonb_build_object('id',c.id,'outcome','held','links_preserved',n);
  END LOOP;
  RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.award_org_type_undo_v1(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a record; o public.organizations; b jsonb; result jsonb := '[]'::jsonb; restored jsonb;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR a IN SELECT l.* FROM organization_quality_hold_log l WHERE l.run_id=_run_id AND l.action='hold'
    AND l.evidence->>'policy'='award_org_type_hold_v1' ORDER BY l.organization_id LOOP
    SELECT * INTO o FROM organizations WHERE id=a.organization_id FOR UPDATE;
    IF NOT FOUND OR md5(to_jsonb(o)::text) IS DISTINCT FROM a.evidence->>'after_hash'
      OR o.quality_hold_reason IS DISTINCT FROM 'verified_person_not_organization'
      OR EXISTS(SELECT 1 FROM organization_quality_hold_log z WHERE z.organization_id=o.id AND z.id>a.id)
    THEN result:=result||jsonb_build_object('id',a.organization_id,'outcome','stale_skip'); CONTINUE; END IF;
    IF _dry_run THEN result:=result||jsonb_build_object('id',o.id,'outcome','ready_restore'); CONTINUE; END IF;
    b:=a.before_state;
    UPDATE organizations SET quality_hold_at=(b->>'quality_hold_at')::timestamptz,
      quality_hold_reason=b->>'quality_hold_reason', quality_hold_released_at=(b->>'quality_hold_released_at')::timestamptz,
      is_indexable=(b->>'is_indexable')::boolean,is_browsable_in_hub=(b->>'is_browsable_in_hub')::boolean,
      browsable_reason=b->>'browsable_reason',updated_at=now()
      WHERE id=o.id AND md5(to_jsonb(organizations)::text)=a.evidence->>'after_hash' RETURNING to_jsonb(organizations) INTO restored;
    IF NOT FOUND OR (restored - 'updated_at') IS DISTINCT FROM (b - 'updated_at') THEN
      RAISE EXCEPTION 'classification_rollback_verification_failed';
    END IF;
    INSERT INTO organization_quality_hold_log(organization_id,action,reason,evidence,before_state,run_id)
      VALUES(o.id,'release','award_exact_rollback',jsonb_build_object('policy','award_org_type_hold_v1','undo_of',a.id),to_jsonb(o),_run_id);
    result:=result||jsonb_build_object('id',o.id,'outcome','restored');
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.award_org_type_hold_v1(uuid,boolean),public.award_org_type_undo_v1(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_org_type_hold_v1(uuid,boolean),public.award_org_type_undo_v1(uuid,boolean) TO service_role;
