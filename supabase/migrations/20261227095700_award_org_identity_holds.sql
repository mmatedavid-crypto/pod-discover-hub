-- Scoped, optional migration: exactly nine additional externally verified non-organization profiles.
-- No data writes on migration. RPC execution defaults dry run. service_role only.
CREATE OR REPLACE FUNCTION public.award_org_identity_hold_v2(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c record; o public.organizations; p public.people; before_org jsonb; after_org jsonb; sh text; n bigint;
  out jsonb := '[]'::jsonb;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR c IN SELECT * FROM (VALUES
    ('982f8b50-833f-4671-a669-c225c43bb319'::uuid,'David Lynch','other','04b0ccb6caebf24399b634c6cceedbaf','2251d76384fb5ecf0b70a128831bda61',3,'https://www.oscars.org/governors-awards/2019/david-lynch','247e604c-432d-4f9d-bfa7-31d69d766dc8'::uuid,'b098586ac3bc600c788f429045203c07','Q2071',false),
    ('8b715afb-7e34-4f51-af39-604c2849c1c5'::uuid,'Dobrev Klára','party','0f0204a955ac084dc5c674d488483056','ba8ac0ac9b151acdd9a2423c8dfa5ba6',1,'https://www.europarl.europa.eu/meps/hu/197579/KLARA_DOBREV/cv','f3626937-fadd-4dea-ac0a-22fb6b6c71b7'::uuid,'2cdd754c7ac17441036a2abb6afca92b','Q716486',true),
    ('d5bec96e-c4d0-4463-9989-baebf44c5d5a'::uuid,'Guy Ritchie','other','fb6c5ecc7b08e7c6f5fea470827ac2d1','6394fbc25ee336d2b95b1e5d00539f34',3,'https://www.screenuk.org/profile/guy-ritchie/','e1364a00-c781-4d21-9d67-7176221d3700'::uuid,'cc61e72f0d6a90df4adfe04650e03ff0','Q192990',false),
    ('522165c6-e22d-4a6d-bc7f-431063e06b45'::uuid,'Gyöngyösi Márton','party','0244de1f571e11fab5a971f479c222ad','b88a990e5047e5234dc7f78a6c5c659e',1,'https://www.europarl.europa.eu/meps/hu/198063/MARTON_GYONGYOSI/history/9','b37a14f5-7b5c-45e3-a859-8bc700bd4971'::uuid,'a875704bb548b32f4102a06be8e482bc','Q172301',false),
    ('5534abde-3d41-4036-b687-d8535068e723'::uuid,'James Clear','other','38621b186ea145cc468991798b41188d','7cd569d4c12e475f3a90d0b0dff3f683',4,'https://jamesclear.com/about','6dd21a1f-f086-48f9-9d89-24d2161b723a'::uuid,'f3897ac5226d16e0289c24002d08f425','Q98178306',false),
    ('4dfcc568-0a1a-4f33-82b1-d2a0aa51d1ef'::uuid,'Jászi Oszkár','party','2423fb8da18b11467480a56a676ad277','8bcef480c509510885477e0ef045e6d0',1,'https://www.nekb.gov.hu/nemzeti-sirkert/budapest/farkasreti-temeto/jaszi-oszkar-1881-ig-jakubovits-oszkar','3e7c4549-9d0e-44be-98e0-10ee2d860095'::uuid,'6d4021576c255be6293705e9bd653c03','Q139980',false),
    ('1fcd2f03-91f9-45c4-9d09-e04299470b75'::uuid,'Kéri László','other','88df6be2ebf1a0825b5edf1059956ac0','54630a2aabe2176a27f3383c74e12f7a',5,'https://kontroll.hu/szerzo/keri-laszlo','0906da9d-6c9f-4c15-88dc-fef13fd74bd8'::uuid,'2750af5e8d534c1108ffd06ee5da3597','Q56391686',true),
    ('c6dc4aa9-c697-4625-8e6b-e6b284c76239'::uuid,'Toroczkai László','party','6337db8de42595314c1f90a281862ef5','08744e55912d1c6e6f1c3e4a3b3459d6',1,'https://vtr.valasztas.hu/ogy2026/jelolo-szervezetek/jeloltek/7931647','d714bc1c-7895-44c0-ab37-919e1a1bad3f'::uuid,'7a50b7bd6c7a865ec629e1901bfdb314','Q832910',true),
    ('91ce306e-e205-4810-8164-952f2cbdea6d'::uuid,'Valcz Péter','other','4e8ab9ff5d7403d51377305f5165aa00','04c99760e5875971100fe855106fdf90',3,'https://jokaiszinhaz.hu/hu/tarsulat/valcz-peter--6747.html','e99bbcad-0a89-4c46-b74d-ce307af13545'::uuid,'139b2ae1d66c1088298db8e2cbf33f52','Q97195393',false)
  ) v(id,name,kind,old_hash,source_hash,links,official_url,person_id,person_hash,wikidata_id,expected_human_flag) ORDER BY id LOOP
    SELECT * INTO o FROM organizations WHERE id=c.id FOR UPDATE;
    IF NOT FOUND OR o.name IS DISTINCT FROM c.name OR o.org_type IS DISTINCT FROM c.kind
      OR o.manually_seeded IS DISTINCT FROM false OR o.editorial_priority IS DISTINCT FROM false
      OR o.quality_hold_at IS NOT NULL OR o.quality_hold_released_at IS NOT NULL
      OR o.astra_verdict IS NOT NULL OR NOT(o.is_public AND o.is_indexable AND o.is_browsable_in_hub)
      OR md5(to_jsonb(o)::text) IS DISTINCT FROM c.old_hash THEN
      out := out || jsonb_build_object('id',c.id,'outcome','stale_or_protected'); CONTINUE;
    END IF;
    -- Separately verified person record and exact role in all original episode sources.
    -- Three person profiles have a human identity flag; source and official biographies independently
    -- establish these organization links are people. Never modify, merge or release a person profile.
    SELECT * INTO p FROM people WHERE id=c.person_id FOR SHARE;
    IF NOT FOUND OR md5(to_jsonb(p)::text) IS DISTINCT FROM c.person_hash
      OR p.name IS DISTINCT FROM c.name OR p.wikidata_id IS DISTINCT FROM c.wikidata_id
      OR p.wikipedia_match_status IS DISTINCT FROM 'verified' OR p.is_public IS DISTINCT FROM true
      OR coalesce(p.identity_ambiguous,false) OR coalesce(p.duplicate_candidate,false)
      OR coalesce(p.needs_human_review_identity,false) IS DISTINCT FROM c.expected_human_flag
      OR person_canonical_identity_id_v1(p.id) IS DISTINCT FROM p.id
    THEN out:=out||jsonb_build_object('id',c.id,'outcome','person_evidence_changed'); CONTINUE; END IF;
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
      OR (after_org->>'is_browsable_in_hub')::boolean IS DISTINCT FROM false
      OR (after_org-ARRAY['quality_hold_at','quality_hold_reason','is_indexable','is_browsable_in_hub','browsable_reason','updated_at']) IS DISTINCT FROM (before_org-ARRAY['quality_hold_at','quality_hold_reason','is_indexable','is_browsable_in_hub','browsable_reason','updated_at']) THEN
       RAISE EXCEPTION 'classification_hold_verification_failed';
    END IF;
    INSERT INTO organization_quality_hold_log(organization_id,action,reason,evidence,before_state,run_id)
      VALUES(c.id,'hold','verified_person_not_organization',jsonb_build_object('policy','award_org_identity_hold_v2',
       'official_url',c.official_url,'person_id',c.person_id,'person_hash',c.person_hash,'wikidata_id',c.wikidata_id,'person_human_review_flag_preserved',c.expected_human_flag,'source_hash',sh,'links_preserved',n,'old_hash',c.old_hash,'after_hash',md5(after_org::text)),
       before_org,_run_id);
    out := out || jsonb_build_object('id',c.id,'outcome','held','links_preserved',n);
  END LOOP;
  RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.award_org_identity_undo_v2(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a record; o public.organizations; p public.people; b jsonb; result jsonb := '[]'::jsonb; restored jsonb; sh text; n bigint;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR a IN SELECT l.* FROM organization_quality_hold_log l WHERE l.run_id=_run_id AND l.action='hold'
    AND l.evidence->>'policy'='award_org_identity_hold_v2' ORDER BY l.organization_id LOOP
    SELECT * INTO o FROM organizations WHERE id=a.organization_id FOR UPDATE;
    IF NOT FOUND OR md5(to_jsonb(o)::text) IS DISTINCT FROM a.evidence->>'after_hash'
      OR o.quality_hold_reason IS DISTINCT FROM 'verified_person_not_organization'
      OR EXISTS(SELECT 1 FROM organization_quality_hold_log z WHERE z.organization_id=o.id AND z.id>a.id)
    THEN result:=result||jsonb_build_object('id',a.organization_id,'outcome','stale_skip'); CONTINUE; END IF;
    SELECT * INTO p FROM people WHERE id=(a.evidence->>'person_id')::uuid FOR SHARE;
    IF NOT FOUND OR md5(to_jsonb(p)::text) IS DISTINCT FROM a.evidence->>'person_hash' THEN
      result:=result||jsonb_build_object('id',o.id,'outcome','person_evidence_changed'); CONTINUE; END IF;
    PERFORM m.id FROM episode_organization_map m WHERE m.organization_id=o.id ORDER BY m.id FOR UPDATE;
    PERFORM e.id FROM episodes e JOIN episode_organization_map m ON m.episode_id=e.id WHERE m.organization_id=o.id ORDER BY e.id FOR SHARE OF e;
    SELECT count(*),md5(coalesce(jsonb_agg(jsonb_build_object('map',to_jsonb(m),'title',e.title,'description',e.description) ORDER BY m.id),'[]'::jsonb)::text)
      INTO n,sh FROM episode_organization_map m JOIN episodes e ON e.id=m.episode_id WHERE m.organization_id=o.id;
    IF sh IS DISTINCT FROM a.evidence->>'source_hash' OR n IS DISTINCT FROM (a.evidence->>'links_preserved')::bigint THEN
      result:=result||jsonb_build_object('id',o.id,'outcome','source_changed'); CONTINUE; END IF;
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
      VALUES(o.id,'release','award_exact_rollback',jsonb_build_object('policy','award_org_identity_hold_v2','undo_of',a.id),to_jsonb(o),_run_id);
    result:=result||jsonb_build_object('id',o.id,'outcome','restored');
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.award_org_identity_hold_v2(uuid,boolean),public.award_org_identity_undo_v2(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_org_identity_hold_v2(uuid,boolean),public.award_org_identity_undo_v2(uuid,boolean) TO service_role;
