-- R29 ROLLBACK-ONLY REHEARSAL of PR87 (head 636120dd). Never keep. The final statement always raises, so the whole transaction is rolled back.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='300s';
DO $pre$
BEGIN
 IF to_regclass('wave2_audit_private.title_bulk_log') IS NOT NULL THEN RAISE EXCEPTION 'R29_PRE existing_bulk_table'; END IF;
 IF EXISTS(SELECT 1 FROM public.app_settings WHERE key='rss_wave2_title_bulk_controls') THEN RAISE EXCEPTION 'R29_PRE existing_control'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('wave2_title_bulk_manifest_v1','wave2_title_bulk_digest_v1','wave2_apply_title_bulk_v1','wave2_rollback_title_bulk_v1')) THEN RAISE EXCEPTION 'R29_PRE existing_routines'; END IF;
END $pre$;
CREATE TEMP TABLE r29_ids ON COMMIT DROP AS SELECT unnest('{08240e1c-4484-4396-b61d-f8c835f5b81e,0a5eb786-22de-4f26-8e20-72e674d30dab,0e793462-ba41-48b3-be56-f2365452ab12,0f69bcbc-6d01-4346-b895-e105755c05f3,1204ed61-7dfc-4b11-a4dc-183cd569a79d,121b994f-10e7-4c77-9600-f5c3e2a0ba01,20022d06-cbb5-472e-91e0-f9eb254086f5,2111cc34-19d0-43f9-b401-4218b09183bb,2de86bdd-87de-44b1-9733-ac8227796704,33293c06-7481-4c25-8312-013d83880886,334afc59-ca42-456e-827a-00b6e65bbef9,3dd4e7c9-683b-4118-8588-ff4ec147241d,43294ab4-478c-4877-af6f-880979190fdb,43473829-7606-46bb-aa36-0d77f321bc8f,4ad97815-73a1-4d78-84fb-dd3014ffe418,4be2caf3-1ca0-4d3a-97d0-3d086f156a70,4d48fcef-1c68-4d3b-9f0f-f1ecfc9f3cd9,4e52d675-e1dd-4f1a-ab55-34b5e0b4fc05,51cfbb18-dd54-400f-b314-bd07ade807ff,5f8150ee-b914-494f-bca7-16705f67d731,653fac6a-6c4e-4182-a6a9-9b3618e381b9,752c45f7-9265-4258-b31c-c6eb9096af41,7a94c3d4-52f6-4727-aa3b-55a81ab5d691,7e628892-af9d-4a15-a8ad-d09ad8fa9e75,817b88ef-62f1-4983-8117-522d3fd41a29,829923d4-9234-4960-abdc-d0578ddfca67,84337494-8ba5-48ff-bcf9-8945869f4233,89802f5d-2654-47eb-b3c2-d34578e9260b,8d18c363-7bee-4daa-9c93-20bf3551036f,93683c1a-27b2-4ec9-ba89-bbdcc2ea9c37,97ff5b31-62c0-4297-baa6-ed272f4700a0,99b14512-55c8-43c8-91b8-bfb9b97ca7ec,99ddef22-9b58-4caf-8dbc-c69b6f767823,baee8ce6-1e27-4795-9c4d-5d0e9cf07f49,bc34435f-dc1a-4ce9-a193-c092c453b8cc,bd6f52c0-6a6b-48e4-85e9-e4c1196f4395,c66947b3-d5f3-46e9-9709-25b187796c5d,cc72aa5d-6393-4bd4-863b-a556b64d7682,d19d299f-4f0b-4ddd-80c3-4f1d070ef3bf,d2ee1e1a-00d0-4f21-8ca4-11c91c0eddf8,da1a3e0f-db16-49f2-8ee8-ceaabddb3892,dbc0d474-f900-4176-9783-a72c6f847cdb,e5ad967b-2076-4ee3-abd7-f6721841d0b6,e7505b11-530c-4fc7-9864-9a43591cd73f,eab5f8df-05f5-4959-9387-c4864e9a1c4e,eb522493-45cb-4cf0-915b-8adf175a3645,eb9ce070-c24b-4077-aa28-80020eebcbce,ec1f3c24-d67d-4af7-8270-1226d061f144,f8d4cb7f-087d-48c6-884e-b305ca3b9451,faa58b15-2eb2-4a32-8b99-8c41bb20795a}'::uuid[]) id;
CREATE TEMP TABLE r29_checks(label text) ON COMMIT DROP;
CREATE TEMP TABLE r29_base ON COMMIT DROP AS
SELECT e.id, to_jsonb(e) full_row,
 (SELECT to_jsonb(d) FROM public.episode_derivation_state d WHERE d.episode_id=e.id) deriv,
 public.rss_wave2_input_v1('episode',e.id) snap,
 (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='episode' AND i.target_id=e.id) item,
 (SELECT md5(string_agg(md5(to_jsonb(c)::text),'|' ORDER BY md5(to_jsonb(c)::text))) FROM public.episode_clean_text c WHERE c.episode_id=e.id) clean_md5,
 (SELECT md5(string_agg(md5(to_jsonb(c)::text),'|' ORDER BY md5(to_jsonb(c)::text))) FROM public.episode_cards c WHERE c.episode_id=e.id) card_md5
FROM public.episodes e JOIN r29_ids t USING(id);
CREATE TEMP TABLE r29_stale_pre ON COMMIT DROP AS SELECT e.id FROM public.episodes e JOIN r29_ids t USING(id) JOIN public.podcasts p ON p.id=e.podcast_id
 WHERE e.search_text IS DISTINCT FROM lower(public.unaccent(coalesce(e.display_title,e.title,'')||' '||coalesce(e.ai_summary,'')||' '||coalesce(e.summary,'')||' '||coalesce(array_to_string(e.topics,' '),'')||' '||coalesce(array_to_string(e.people,' '),'')||' '||coalesce(array_to_string(e.companies,' '),'')||' '||coalesce(array_to_string(e.ingredients,' '),'')||' '||coalesce(array_to_string(e.tickers,' '),'')||' '||coalesce(p.display_title,p.title,'')||' '||coalesce(p.category,''))) OR e.search_tsv IS DISTINCT FROM to_tsvector('simple',lower(public.unaccent(coalesce(e.display_title,e.title,'')||' '||coalesce(e.ai_summary,'')||' '||coalesce(e.summary,'')||' '||coalesce(array_to_string(e.topics,' '),'')||' '||coalesce(array_to_string(e.people,' '),'')||' '||coalesce(array_to_string(e.companies,' '),'')||' '||coalesce(array_to_string(e.ingredients,' '),'')||' '||coalesce(array_to_string(e.tickers,' '),'')||' '||coalesce(p.display_title,p.title,'')||' '||coalesce(p.category,''))));
CREATE TEMP TABLE r29_pre ON COMMIT DROP AS SELECT
 (SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p') AND p.oid<>'public.undo_ai_summary_restore_v1(uuid)'::regprocedure) other_fns,
 (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') fn_n,
 (SELECT jsonb_build_array(p.proacl::text,p.prosecdef,p.proowner::regrole::text,p.proconfig::text,p.provolatile::text) FROM pg_proc p WHERE p.oid='public.undo_ai_summary_restore_v1(uuid)'::regprocedure) undo_meta,
 (SELECT md5(pg_get_functiondef('public.undo_ai_summary_restore_v1(uuid)'::regprocedure))) undo_md5,
 (SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private') priv_acl,
 (SELECT relacl::text FROM pg_class WHERE oid='wave2_audit_private.field_canary_log'::regclass) canary_acl,
 (SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e JOIN r29_ids t USING(id)) eps_md5;
CREATE FUNCTION pg_temp.r29_ok(p_cond boolean,p_label text) RETURNS void LANGUAGE plpgsql AS $h$
BEGIN
 IF p_cond IS NOT TRUE THEN RAISE EXCEPTION 'R29_FAIL %',p_label; END IF;
 INSERT INTO r29_checks VALUES(p_label);
END $h$;
-- Runs setup + one call inside a savepoint, reads a probe, then always undoes the savepoint.
CREATE FUNCTION pg_temp.r29_with(p_setup text[],p_call text,p_probe text) RETURNS text LANGUAGE plpgsql AS $h$
DECLARE v_r text; v_p text; v_s text;
BEGIN
 BEGIN
  IF p_setup IS NOT NULL THEN FOREACH v_s IN ARRAY p_setup LOOP EXECUTE v_s; END LOOP; END IF;
  BEGIN
   EXECUTE p_call INTO v_r;
   v_r:='OK:'||coalesce(v_r,'<null>');
  EXCEPTION WHEN OTHERS THEN v_r:='ERR:'||SQLERRM;
  END;
  EXECUTE p_probe INTO v_p;
  RAISE EXCEPTION USING ERRCODE='R29RB', MESSAGE=v_r||' ['||v_p||']';
 EXCEPTION WHEN SQLSTATE 'R29RB' THEN RETURN SQLERRM;
 END;
END $h$;
-- ===== EXACT PR87 MIGRATION BYTES FOLLOW (blob 1458ea48872a52d76bcd4c4b978316cbdc705746) =====
-- Fixed source-reviewed cohort. No episode changes on migration, no API.
CREATE TABLE wave2_audit_private.title_bulk_log (
 episode_id uuid PRIMARY KEY,
 field_name text NOT NULL CHECK(field_name='seo_title'),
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
 rollback_ref text,
 manifest_sha text NOT NULL
);
ALTER TABLE wave2_audit_private.title_bulk_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE wave2_audit_private.title_bulk_log FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE wave2_audit_private.title_bulk_log TO service_role;
CREATE FUNCTION public.wave2_title_bulk_manifest_v1()
RETURNS TABLE(id uuid,podcast_id uuid,fingerprint text,result_sha text,old_fields_sha text,clean_hash text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $fn$
 VALUES
 ('08240e1c-4484-4396-b61d-f8c835f5b81e'::uuid,'e0a65fb1-1e72-49ac-87cf-dd3e3402f312'::uuid,'216870c547aabcd9740f8ae49ecd5549e0ccdcdf1a7d6e56ad758a75d3bc7d7d','ebc3a166f1c7640eb7024af1cec0970228d5642068b725a07d146f285f67a467','e0213426ffcf695519e84ec62f8cc726d633b0cec46188607cf58839c7f94512','e7ca2aae1698508543912cfd110c054bacff5608e4d0f5a693a84bd3e6653e4d'),
 ('0a5eb786-22de-4f26-8e20-72e674d30dab'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'7f7bc9c0d0994bac723b63988ef23c4d12493c2c946f60802840e6fe1975f48e','f5711ed62eaff79b5dc5b2aa15118adf5a1e00a75776eab3298d7a4753fffe4d','b0d85eb56eb8c61c0848fcf2da128731fe0805b839bffdc301aa4a9df32ae0fc','148ef54ea60c4e2db5d39ef84773dcf890545dca4f02433af2030f0fcea9d55a'),
 ('0e793462-ba41-48b3-be56-f2365452ab12'::uuid,'f0b6377d-a46c-428b-a505-cfd0030145aa'::uuid,'c032bf9b561985cf4dcc47de312b4477f6843ae1692d2c69b2500a4c177a8084','3dfcae913a84d50625f770782e94c91f78e23b5f82e02ec8b4a447922cfed61a','d7210d63cbaba6499ff987f11e0b161ddbd49ee3246473191648b89ad31323e7','969f61f0f9968e6eedf6626dca44fb499b2f09820d26fd1436e42148615bcc9e'),
 ('0f69bcbc-6d01-4346-b895-e105755c05f3'::uuid,'93b8ea27-b5af-44c9-8589-d2633329d331'::uuid,'8c684f1aca4bbcad417eaadb18396b88e4c8b537dd22295e0113eda7be506adc','88beb6d000e2573ba8e75a6c948ba8d20f4a22dbeb27ab0e69c52aab56e992b8','7a3ff57c05fd72f05ef518689726623a15500e8f064493974db7cf27cd2e1593','8403b52f88180f93313ea3c1c71134e8f3a9fad6f8044197012f42477f5773e1'),
 ('1204ed61-7dfc-4b11-a4dc-183cd569a79d'::uuid,'0ae8d06f-de1d-4aec-a95c-4c0c940c23b5'::uuid,'1e24869b170b0bee486f82fa686769b5419752260591346c8854b776952483f2','21038bf3094cc8b591b2c0f6a5f4256b59f2d5b0dc78d7337cb97364eadfe208','d72c10b1902dd2527b3ac2362fa4007cbf605fb6194ee94578775df61c9abae6','09011d0ae734f0f9eb07f7806c1459c27ddc55856cdee96cbd32293f5e1576f0'),
 ('121b994f-10e7-4c77-9600-f5c3e2a0ba01'::uuid,'9bd1f67a-aa96-47a0-b90b-a2b2afef1e10'::uuid,'952f7d743e1323c29307e610da43972c9e3cf65df5e660cfab688f55a4d40e5b','8ae6c0d507bc8beb8fdeae080c79036324aa04a81e7514d17b7b4af7da8dacd2','cd96fba18384133f04d74927fff9d6a4534b046405677655a22514df28faedda','0dcf36a1f081090a75bd7ca5b2ee6cfce90f86827712a6bae4e700fc7af63ae2'),
 ('20022d06-cbb5-472e-91e0-f9eb254086f5'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'01c21abf97a65a4adaa4eed7089b27b0098680565dfb4eb2cffdb1a42bea6cf2','62e282396745e4dabbacd023c7622e44f483df0092fbe2a4c6860fb963a83932','0a3bcb1c7f107d9c007d06c81ea1720fe607913a78f12f02e0505de20db3b503','cbad78d5a4b36cac16f6bd4a8b698c50cc756454c9358c67a4e861e8247c321a'),
 ('2111cc34-19d0-43f9-b401-4218b09183bb'::uuid,'7c418862-5349-4535-87b4-8eaf9e875cec'::uuid,'44db936db7ee60e582ef1bcca68637d80b2b55f6bb62cec22c79c8a4ac7c1a70','11590c48d5fdf20a9f5adf4356f94e5017e9e0faeb4e2ca20e4cd5689ea2a57d','e47429700fa1f6407140e56371868b8161fca21026b581407f67194a7a0326c5','9277d7d853ee2cdd2a9271e7cdb6d68f99d3b6132d9db39680a02f32d079afcd'),
 ('2de86bdd-87de-44b1-9733-ac8227796704'::uuid,'0d223b68-0f0f-490f-a475-c7161606bfa2'::uuid,'b6f27c6a17ffdb422dc93323c7d29d5f8d86340d97d43a226c7c5fd0d3fd8237','4082ee78d31968ad10719484bf3bebba6ccf43c87edd265cc5e765bb89961ff0','63b0d9a1b1ab6995a821c9771522b4ce5dbcbe857ba2dd9cc4246dd237ccfd54','7e922fecfc1f3e1c5a2f90c90cce295bd6cd14dc5cbd155129b2728bd1ad78c6'),
 ('33293c06-7481-4c25-8312-013d83880886'::uuid,'6b0af1e7-8275-4225-a5e3-13c5c2290b1b'::uuid,'d591e7145ce40ebad796681a1229e628ed5a47d1c9f2b3fe2ce372f63e55393d','0cbee155be9d0cd0191b46d1c6e014c256d87503a618ced1a56972fd7e80f3ee','af70181546af102fafa1b277609d0c6816153fdb27cc7df6a50dc96c30acd52a','d0b4054fe20d91c985d01620e15cb155fca8c69917c03d52e7a6deca6d0ac95b'),
 ('334afc59-ca42-456e-827a-00b6e65bbef9'::uuid,'3397e224-0774-4a52-8438-6947b79d7ccd'::uuid,'9560431334e616622d352d2103b8500bf1d7a7873df52672e90297424342c8fb','f5206a4910d3662b2de0123066b10f1a4cb407d30faaedd87a8a855b277640e5','181592cf05a850d917cf002a6af65030a3554cb77a812018bc3df6423032944b','45dd35474e7bbf1832d4fe3e05eed5b2eedf784f094f5718e04282b1b6fc646b'),
 ('3dd4e7c9-683b-4118-8588-ff4ec147241d'::uuid,'ba1083a5-3fcf-4897-9cc4-516b6e9c6d16'::uuid,'39a8b730aec3f55ff11df36aa04378e3dabd580e1c9f5d16fd3f96d8b595e35b','f4dece327107c7a5e963a033f74e4132f1b33af9adb419b223a5c833f76cfc7b','50fb9ca7b57e25da373cc22e2582150a1e8a2baa6c2914627fb2c6521b923cbd','04b45ea7528ec2e842b9c1b602108f10e00441f59d83a9e55430de9c6b0616f8'),
 ('43294ab4-478c-4877-af6f-880979190fdb'::uuid,'35caa4bd-6b77-4c35-8dd8-9aec7e15d686'::uuid,'127f563464e5e05b193f9c2df6537ded280c338f19dd52041d0d09d25970c010','d55b51b6e52ce6b320377a3d464ef40e081bed503e128009e724da2d24ecd163','bf6b4b0865b4bed72b8ca6c33eda6f591545cfac83d6684cb3916e8a65e5cec6','0c3af934553301716bd3ee11d8d0e76ab868fb4cdcffbc6ae665db06b7da7c12'),
 ('43473829-7606-46bb-aa36-0d77f321bc8f'::uuid,'d99a75d1-b400-4380-a8b1-d4ba48043ac7'::uuid,'ac7f62414b851ca2b6aa7043a5d29a65e49c4a5529a19fc43fd18150eab4d1ca','697cd46c037d5e607bf3e9372be1fb75173c2fa9017ab1255420a2b9cb2d46e0','ef3e0d8a840ae1cd8b469cbe5bf256b3fb00f4779c83911e01d58b2e6e1d523c','114056dbef29e8bf86ccb4b076c3f062eb61c39a919228ce6b929c55205dedc7'),
 ('4ad97815-73a1-4d78-84fb-dd3014ffe418'::uuid,'ea3544a3-703f-4ca5-9b8c-080c27988f54'::uuid,'38776f808d3e4c058e56bac53b5663772d6c23b4eb7bcf863acf1c3363c7673f','a1f71edd136df64ed5fc391561dfe760b110e8d2998b23816c8e7b0281fb10d8','5e177b7e02aa48085366cd8bba03da36e500214b7ccab2093fe476d8afa1db51','2c7437e855d8f609bb21ac23ca8f174b21fbc38d6719f68833ebfe085f26a599'),
 ('4be2caf3-1ca0-4d3a-97d0-3d086f156a70'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'cb3d3ec3a7a9c605522156c2901749bc922959f175b7be8618730a8193c73a7e','4bf5247277c28552bc23ca2da55947a6bc640a0a7f591fe4f824d8b56da6fe18','4899a866e57554a4ddd7e4336be5557caaf9bf419d7d16a13c83ebd3c4ec31fb','d28de017e30f764e5432fa5ff6dd86ef3af21424a17a7eef5bedac88867c8c95'),
 ('4d48fcef-1c68-4d3b-9f0f-f1ecfc9f3cd9'::uuid,'fc3e9dcf-db01-4a93-a2f6-91b14b83df72'::uuid,'c51a610deb436a710d98e504fc9db4c71f91de0dfa07a948b17aad3775752c3a','652ee28f8e78d9ba502ff2302cc4b8310da49f1b08e3e9213de47da2777a9cd7','e8cd726203157a470ff8ca9e62ca7996970cd8f61e45dfc1d7a89289ec239e75','424a9f238a6083a231972ea75c90e6467f6025399f20ed4150c429c190464742'),
 ('4e52d675-e1dd-4f1a-ab55-34b5e0b4fc05'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'ffaebe609e192702a72c890d90fa66af519230b58725996b880fac3a74b303be','8793de11c7090e7af7fe7f0e035812871146f5b8cee5fdeaf44d58d362431181','68378080020a04edc864f0d2646e11324a3f93684e72404939d9286f22f8c2f2','f57a562cf21c8e8ffef7ff4d3ac09cbea965f9f11bb2802dcb814164d4e640c7'),
 ('51cfbb18-dd54-400f-b314-bd07ade807ff'::uuid,'0ae8d06f-de1d-4aec-a95c-4c0c940c23b5'::uuid,'17efb2fae22d8a15ded82253106e1ad5ff4b9a67ae03f4a025c2b2e84cf4867c','35693b2cc94685570adbe9302817cf6d78ddca01287a9b258c6343ee223be026','fa8d54bfdfb588b3ecd397d63aba44188a169cccdc3e9d5308120f3ce26d5813','70398d1e10af99feab9f0b19b5aad50f9dc5c9d55bec322027fd7b438b617bbd'),
 ('5f8150ee-b914-494f-bca7-16705f67d731'::uuid,'7b5847f9-c161-4d1f-9ee7-e6ed3eeebf46'::uuid,'7717349d7f202a4e62e8d992dd56363bd2a22dbd64e1a2e4e82ca8ce5d539aa8','e25a23f8329bb09a6c8741dc103d691d75df8284d1946316057aefced55167eb','7783e44211f36d3fa57d6fc82376287e30958730d43ede30f7a6b0a0e3365edc','b1f6945c70cb558b0bc121100faf4fd78b67a64a96f35158263395ce27f20046'),
 ('653fac6a-6c4e-4182-a6a9-9b3618e381b9'::uuid,'6ba5d931-e6b5-46a1-8172-b8dabe5e759b'::uuid,'4453a52ed06bc35424c0c0ba7fbb36d91a3ab1bd6ad1b2c6460af91a0790fe9c','87a82a083ca7f619b12b77bb1c5026daae2a768d7e8c2a561afaad52c8d50734','0fb5dab8f3874ebc1a8de77310ea0a00006d399b6e99eadfcc02b078247328e7','31e203ef4cb14e3b23535aec357043a1a02a60417dc7cc6ef296fdbe5359ea50'),
 ('752c45f7-9265-4258-b31c-c6eb9096af41'::uuid,'e89f0d6d-6aa5-4e2a-84ed-ef10d8ee3b87'::uuid,'47429ede15cb174ce5a37b1678a0322a924f81b2e2e055433201ce8eac5b8530','f31c5a12806794af7d8735f8492dc8b7574df195d881218d293a82572f1e176d','6bf524ada2ee81ed71903e3a8e4b8310aaca68d3b51f2226ddadb22c85fb7cf5','63247b3ac9b905d4e7ad5f09cc03d1eecdad79137efba110e64c49371282d103'),
 ('7a94c3d4-52f6-4727-aa3b-55a81ab5d691'::uuid,'8c9d900c-22f5-4fd8-b386-928d7b2903aa'::uuid,'8d45ea6b4c4091efbe91b2edd073ac295b6610759b8e37d15242d5b97487405d','915a3ed9adf463494196ab5b0689b75da7772c15f1056ef3ef04ad7d273eb55d','9e687a4e2b21063c29abf68f01d0749b6df3776caed90d4bd080ad095be510eb','515f9dd2a10bad63fb3e9bcb3bd334066ec1aba6a1f8fc011753dceb7751853b'),
 ('7e628892-af9d-4a15-a8ad-d09ad8fa9e75'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'c4b4d65543e340f925fda2a167221c459cf7b613f8f545689b6e9d4d16c2afd3','b1eb3fb226a2137aacda8162c6c59fe45a77b677b0c55ef5510a4ca7de9430c8','cb4ce9087a17d3a08a3ef376e1c97d3fbbee58b8ab0158d666a407b7cee639cd','fccfc3357c8821100065b350375e946127930fd40a5829218116eaedf3c0983b'),
 ('817b88ef-62f1-4983-8117-522d3fd41a29'::uuid,'3a78283e-d199-4da5-94bc-59430cbe2a84'::uuid,'81e56b1bd8194180bfac83500108943e8a39193a1674d6d9166fec01613fe0c1','08aae66f3511d1b5f54f740ef7786fc205d7ab1ba2f30d220814946022c39358','de108fb2df8d35eb6227e8c7fc332c0d917190702965150cd33de2834413e843','1881e572dcd3d98d77d0eda1ba957d8a6cb0a51f43c09fa3808796f66531bd6f'),
 ('829923d4-9234-4960-abdc-d0578ddfca67'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'aa6de97ec8ecd544a457a62526ca3f3a9a3b5b242b457b6b7e0b80bb46c80942','a8c3d65a09aa95a1e444a7d962126a70258238db724d42293ef26bbfbe8e2da5','29d7f37dc1dbc7b5bce41adedcb9e948f0759dd4e6c30decd37c32706dd5a353','0fe2c81ef9ef81866423669889afb235beba836a6edee7ff4d42ab48847fb553'),
 ('84337494-8ba5-48ff-bcf9-8945869f4233'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'8de1905733158e8cf76fe991877685c6937d75d75b4f581e6b07656854521b70','f88cc5f1ce68f0c455905edae03cec2153217a167c7852cf99dde171e21162ca','98a0f41794796cced72721032f0ef13e2420a53179554cb0a3d7046d99e16040','528fe0b439c0d65fa3c3a8a2acb19d59d59d298cb857a2a49d9d0b8af3b66d45'),
 ('89802f5d-2654-47eb-b3c2-d34578e9260b'::uuid,'d99f6cb1-2e06-44c5-892d-580940ad73b0'::uuid,'f21e7332df5a99e2ac1ea2810cf9469993bfbe7f4dba04a7146b0742afcf14aa','f607ad755acc71f44d6b09100672212a3f61600d05703dd660febeda408f8ae2','6e14a545c72fe44cb28afb1643a8f7107df86e49ba6a97e4eac50f56f492e8cf','70e4e12c9a4569fbb53bb6935c3baeb732a84f0e19ecdd8f227acea57928e5f5'),
 ('8d18c363-7bee-4daa-9c93-20bf3551036f'::uuid,'925b2500-3187-4bf1-aa17-63c6c5f8855f'::uuid,'9eaebf2546861b452b3d4a74e6f1718bc6954ff9f8226c2188680bfd85cf141b','97778f2256eda6f8e2b23299bee2f94733a40cff24ad46398f4dc5ce4f6d890c','b3d823b0695dc37a2e7c47a096264825ed316ad5405eb21a196fc5417c4e81d6','5baa5e16ae1675c72673e064aadee7272bf688f398726e0cfbd0a4e0725a4306'),
 ('93683c1a-27b2-4ec9-ba89-bbdcc2ea9c37'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'a9b848fcf2ae0adf2d94e314794c38e2670729050f39e654d24b6a30588a7385','9d7a23eb5a9358ee7e330371c471e856338bafb7faa693d722fa46e6af2cfceb','c0564ccd8586f047a6dbeb1b1cb7243e8832f6e192108edda14cc84dab6dd885','a7aac41aeeb79432b8e8dc7814c6cea8128749faab66978c87239fabf9e192a8'),
 ('97ff5b31-62c0-4297-baa6-ed272f4700a0'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'e8f31fbce9f229b3fe433eeabd471097b5433dbbd9cd12fbfb986fb923b85b45','89447bc946c9c88d6724b4dcf6d0ae747851b234c3c64470ba1f53482a456cf6','6c903a3fd574740eb919cf3ed59c5805f571dfd1ce60249db96806630151b800','47dbea0fac193ce17b1f61c03a26cc8cf8bdfc3c7bca13c6caf77a9ad80b58bc'),
 ('99b14512-55c8-43c8-91b8-bfb9b97ca7ec'::uuid,'d9e952ae-a10b-43a9-a7a0-6629e7fd785c'::uuid,'478cfab6ec102a769a9101de0d5f6a2a3fab64e2547343f58ab546b23fe83825','f93217cdf9ec13cdef4d1f2eb4a00fa23614a543cd3804becfd10c994968af00','042358ab9f5c9c9562641bb321a2ee3dc539842eb7ec57a23c7c76597fcaee12','d3c326c91bac5bfc68ed1ed00effa0c2673500ff7776cb206528eaee9a19555c'),
 ('99ddef22-9b58-4caf-8dbc-c69b6f767823'::uuid,'e67dd857-4e43-40ef-a221-5e824364e0f3'::uuid,'526ecfaaa25f42253b89960fff19db988d5ea6b89cd0a6ec599e3f70e752e046','ba6fc4f963bfdf49d40477b6e0e52a9ff80f2f0712de0bbaa65cc4c3a5683e4e','61d603f46739eea038e5ab5303dbbcd149c63710c53f5b54cc72be7ac6cd660f','cf0d70df58cec9f9e9f95a43f6c37e3f0475aca5aa88d7e25ac85068c1c7d210'),
 ('baee8ce6-1e27-4795-9c4d-5d0e9cf07f49'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'d57dd59ccf98b1b27ab19e9aa945b4a00aa9643a41910470b7f2142c430a6f55','ccfd0d0bfcc7fec4232db3290ab9af00ede09eb0f9aaf0371081deacbef2fc1d','d3e45f57830c9d47ddab1904d3b4786e8423499d7d29de42e45973684659fed6','cecf58c793d4be8373ded239ed4d7a2082190f8150e51650d1faf3553397bd85'),
 ('bc34435f-dc1a-4ce9-a193-c092c453b8cc'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'ded97e410390f515ff0c3a9050f2541ebb8d56e42f67f8d89447060f036d08fa','ea9fb5a1509adfa77a8e3677c6c1ebab80aa7836ba8cb7e7738c5bd57eb42669','20091173b05fce14f923adddfb8f4e8ddae9a5aef0a750181f21f0a225500372','9c23644634f1072e4d99ba2cd04c45cf239eb2fd2caadbd1d1a55ed07d4d1843'),
 ('bd6f52c0-6a6b-48e4-85e9-e4c1196f4395'::uuid,'fc3e9dcf-db01-4a93-a2f6-91b14b83df72'::uuid,'02f5c00690228ba547ed860b14112b57f062113188853f9c9d5bf4aa1b3d155e','0a07854020228153f8b3d8e947ab3ee5de6c15cab5dc253126c5e211fb85a7b0','cb72fd8f6fb32488bd2dc95e45637fcf4421fb49756b5cf6961e9b15646265a4','95f8953b9b68e58c85dd591df31d88254572bcf62c52105f2617bfbbdd2c590b'),
 ('c66947b3-d5f3-46e9-9709-25b187796c5d'::uuid,'8c56a329-5793-47ef-a859-3257093946e2'::uuid,'a25679f07c76a0fb75cbf0bb8d61ebf9053b170d952014c356e256ecc2c9ecac','209403831f3d03617e73635e495444ae5c97a9b0392272b044687cc73f9e3df1','463a25c3c6e22ffd6806ecfe1f3df5c2ab8042ba39b06a99e680644652541cf4','7f6db94cff98b88a06a6ce98131f0b02fff63833aa36eeee1b74cb76322cf830'),
 ('cc72aa5d-6393-4bd4-863b-a556b64d7682'::uuid,'11b0dfc0-884b-47ae-82d2-770eef0591e4'::uuid,'febb182fc3959abf17de5303a6e633048ce4abcf1d977bcc45e7f86bd3760b7a','a2b040140e60602261f3346262c48fffbb8ac627a76c1768679d6b8dae4afde6','c3d14772082fe5b6becc91a5ecb2ac46a8f45096ab7dd148a6eae0992cd1cfae','7a00a6defb061ad1550fc40b1d843b4724240cdf2f80d454c3ad9669072cf56a'),
 ('d19d299f-4f0b-4ddd-80c3-4f1d070ef3bf'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'68987e42f4cd70a98a915342ca875d54a082e419c62ddc2b3783a8a25e464fa4','097be617a6e353e7047c29944eb364db8e85d435360bd52ab8eff3905b36e1c6','7dd8e4f1738c75efad33a1bf00b9638f69c35e6439c127216bc87fe089c08a13','6dd259a7ef7728ff29879e34a54b4293deb96320e62349d8c56619c15098bdfd'),
 ('d2ee1e1a-00d0-4f21-8ca4-11c91c0eddf8'::uuid,'e67dd857-4e43-40ef-a221-5e824364e0f3'::uuid,'791ad996c189efc9a48c4008d4af5ee29feb83ba6bab1506052323c7c51377a5','d563b0f7ef6884aee03800d5820de3aa759fd5a07a5a85c1220011ce55aa012e','58483658646255616592f4e3716a5ba4eeb81bf4006638bbbb9aaf9fe026641f','4734b0f394d807c4eb7ac99f0215a1ad9e23ac1641d36ddf7d601ae8aff8fa31'),
 ('da1a3e0f-db16-49f2-8ee8-ceaabddb3892'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'f8ab3e763cbf2cbddd0d84895ef6f677b98848741195bfe6e4df766113de15f6','8adeb6c8ee0c68f722bec4e3306993bf5cc15a73e08582bf74d3c241dcdebd3d','fe765981144ddbfa6572d656a62574c6cd81ce44f0012585edf8888cd47cf6d3','3d92220df6587df438f17bd49f3b98ceb7cedaf19c9723ff8dc236812b2ad056'),
 ('dbc0d474-f900-4176-9783-a72c6f847cdb'::uuid,'e67dd857-4e43-40ef-a221-5e824364e0f3'::uuid,'c61d9ece658462ea0727fd4b7502dcfba7450cbf35615a61251ac6871a8d962a','ed888984daae920352f75cc3d94a4ba7de11320f5951a05b0554bfc5d517512f','9a5ccc27960a6db549f297364f545bd7873a6b73e4b7b251ad9e81747d2596c8','ae56c2536ded49f9bc6ac65063c109c66c8f4206c37278abd6e24bfa2b920252'),
 ('e5ad967b-2076-4ee3-abd7-f6721841d0b6'::uuid,'d99f6cb1-2e06-44c5-892d-580940ad73b0'::uuid,'09edc49dde131c5afb6c5d2d965fd2871ad99c1a457ed542cdfd762850f17b92','e5a0698a8ea35f6a19594b884b9c539c929b154339de865d2c3f70620cbd2c9a','1812d5bbc4ec41bb84b7f58c1749ef77ac97071333d14fc3b08fa800f3785bb2','a495e3bc86bed2b76f09c9024cd7e1fbb6c963c35ea0e7f83e9a0d1081c570ef'),
 ('e7505b11-530c-4fc7-9864-9a43591cd73f'::uuid,'7c418862-5349-4535-87b4-8eaf9e875cec'::uuid,'a0a1bdf1690cbfa727e078b1fe41dc541e25863168b0b3df11d2564fd588949c','db9031a39c3da3b218d9f700ed51684db68f16e96f470ba6163c838da87a0627','c2676c6276638488770cf35e7d5222d2373d053cdf8887c7650ea7b9d2338f52','437c5b723e5a636ef27291cc3c23b98f1bdb83db6cc49620d5c083f4ce508c65'),
 ('eab5f8df-05f5-4959-9387-c4864e9a1c4e'::uuid,'1031b6df-267d-418c-bb8c-9491265ac779'::uuid,'ee17b687f2ebba704cf85e968599be9ec6d7bc68131ffb3171a76c93925751c7','b8df148ad0ff9ffee510d3c9f172d916f86f9dba5468554b8f1ef5fb93ef8224','85981bd1ce7179a14a9d212eea0722b2404dca362d865b51141515d4b18bbb95','a28b8b3751886852c4e438608388e5a1ff8e5a1c7c9c4bf0e1c0a0b9a8b87718'),
 ('eb522493-45cb-4cf0-915b-8adf175a3645'::uuid,'81915f88-f37a-4b06-9564-d7e47dfadba7'::uuid,'eceb3cafd8a34210dfbbda4666cdd0502e97e9aea2eddae1fac9049512b26fc4','00f6daee616f5c3a3bab5db956559093494d7f7e893e64e7fb93cffdb40a4808','0b697b6739a029d84a5ed353cd16dc2f8a6c29698fa3a01e0b551c418eaa5e6f','0cb33c8dc53cf118553f9f31eeceaab87c011ae44567fc42f1052fbe4c2ae0c8'),
 ('eb9ce070-c24b-4077-aa28-80020eebcbce'::uuid,'a3aa11e9-e736-4b11-8fa4-9e491d985046'::uuid,'111737ac2d22b57e29c337ec3e021a4866ab284644f9221dd771243b799babef','7caef023d356ccf1563144acf44e35d45bd4dfb9b288782715ff8eb6dea50dd7','be4022eb74d1b4eb48cf95377773c873a6ca9093cc41b20ccedc7b88e3dd2c1e','b8228e73bf5ff30e569a09e64f5dae55a14d479b10beaf70258059da5a20f1f5'),
 ('ec1f3c24-d67d-4af7-8270-1226d061f144'::uuid,'d8566053-0864-49a0-85a5-fefd96388a1a'::uuid,'9936ea54931df7f87465f32afc880725143fd85c10f33471a324463ccd5388b8','72ca68ab371b9f85587668816e7af7d15e6e0105e61a76fdf4ba5eb043e444a5','5f4d9631f0f46398e7b41217b162871716324a9bfa4b691f17686df52ee5865d','8503c3cd5b023faee82d6864527e2aa69e7bd5f725f95ce69051e47c59133756'),
 ('f8d4cb7f-087d-48c6-884e-b305ca3b9451'::uuid,'7b5847f9-c161-4d1f-9ee7-e6ed3eeebf46'::uuid,'77b8dc67ebd9ff0d9d45de0c4230693dd90b9f510b108b63934cb5ced7e33ee1','b27b19d955bed107b4099c3a6260c86d950bb2372175743bec87e5843fb5b5e8','1f9b763aca23d07136b513ca22dcdfbb85e7c7d22554f7805d36f01450376888','6fba67ddcd4b2b1e3a48c83378918a467e8c6a6dea470b874ba0827b298a50f1'),
 ('faa58b15-2eb2-4a32-8b99-8c41bb20795a'::uuid,'0ae8d06f-de1d-4aec-a95c-4c0c940c23b5'::uuid,'c370ed47c06d6a4f0131e405204810ce807020d425ffb955b3dd932d52059ff4','6cdf2f94954a881851bfe1f6feb329a0524d2a6b67055ec7d1b18016c22f67bd','777e4b2f9e1b0aaaef7623cd74d301a43ce2e1a903a1b23b2e72b11dba153542','b35ec0fb6c9ccf27299043caa3187a73eee3817ba937dd759183216e646eaf33')
$fn$;
REVOKE ALL ON FUNCTION public.wave2_title_bulk_manifest_v1() FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_title_bulk_manifest_v1() TO service_role;
CREATE FUNCTION public.wave2_title_bulk_digest_v1()
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $fn$
 SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY m.id)::text,'UTF8')),'hex') FROM wave2_title_bulk_manifest_v1() m
$fn$;
REVOKE ALL ON FUNCTION public.wave2_title_bulk_digest_v1() FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_title_bulk_digest_v1() TO service_role;
CREATE FUNCTION public.wave2_apply_title_bulk_v1(p_approval_ref text,p_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $fn$
DECLARE m record; i rss_wave2_items; e episodes; c jsonb; n integer; h text;
 expected jsonb; next_fields jsonb; w jsonb; after_input jsonb; d_before jsonb; ctl jsonb; manifest text; tally integer:=0;
BEGIN
 manifest:=wave2_title_bulk_digest_v1();
 IF p_dry_run IS NULL THEN RAISE EXCEPTION 'invalid_dry_run'; END IF;
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_title_bulk_controls' FOR SHARE;
 IF NOT p_dry_run AND (ctl->>'enabled' IS DISTINCT FROM 'true' OR ctl->>'scope' IS DISTINCT FROM 'wave2_title_bulk_50_v1'
 OR nullif(btrim(p_approval_ref),'') IS NULL OR ctl->>'approval_ref' IS DISTINCT FROM p_approval_ref
 OR ctl->>'reviewer_ref' IS DISTINCT FROM 'source_title_50_review_overlay_c111ebf0'
 OR ctl->>'manifest_sha' IS DISTINCT FROM manifest
 OR coalesce((ctl->>'expires_at')::timestamptz,'-infinity'::timestamptz)<=now())
 THEN RAISE EXCEPTION 'apply_not_authorized'; END IF;
 -- Serialize apply/rollback for this manifest only, not provider intake.
 PERFORM pg_advisory_xact_lock(hashtext('wave2_title_bulk_50_v1'));
 IF (SELECT count(*) FROM wave2_audit_private.title_bulk_log WHERE manifest_sha=manifest)=50 THEN
  RETURN jsonb_build_object('outcome','already_processed','manifest_sha',manifest,'count',50);
 END IF;
 IF EXISTS(SELECT 1 FROM wave2_audit_private.title_bulk_log b JOIN wave2_title_bulk_manifest_v1() manifest_row ON manifest_row.id=b.episode_id) THEN RAISE EXCEPTION 'partial_or_overlapping_history'; END IF;
 FOR m IN SELECT * FROM wave2_title_bulk_manifest_v1() ORDER BY id LOOP
  IF NOT lock_legacy_editorial_extension_v1(m.id) THEN RAISE EXCEPTION 'missing_source:%',m.id; END IF;
  SELECT * INTO i FROM rss_wave2_items WHERE target_id=m.id AND lane='episode' FOR SHARE;
  IF NOT FOUND OR i.status IS DISTINCT FROM 'proposed' OR i.fingerprint IS DISTINCT FROM m.fingerprint
   OR NOT EXISTS(SELECT 1 FROM rss_wave2_jobs j WHERE j.id=i.job_id AND j.status='ingested')
   OR i.snapshot IS DISTINCT FROM rss_wave2_input_v1('episode',m.id)
   OR encode(sha256(convert_to(i.result::text,'UTF8')),'hex') IS DISTINCT FROM m.result_sha
  THEN RAISE EXCEPTION 'source_or_proposal_changed:%',m.id; END IF;
  SELECT * INTO e FROM episodes WHERE id=m.id;
  SELECT clean_text_content_hash(cleaned_text) INTO h FROM episode_clean_text WHERE episode_id=m.id;
  SELECT to_jsonb(d) INTO d_before FROM episode_derivation_state d WHERE d.episode_id=m.id;
  IF e.podcast_id IS DISTINCT FROM m.podcast_id OR e.ai_summary_source IS DISTINCT FROM 'description'
   OR h IS DISTINCT FROM m.clean_hash OR h IS NULL OR episode_ingest_excluded_v1(to_jsonb(e))
   OR coalesce(e.entity_extraction_evidence->>'source','') ~* '(manual|human|editorial|literary|external_review)'
   OR (d_before IS NOT NULL AND coalesce(d_before->>'seo_status','') NOT IN ('current','awaiting_initial','stale'))
   OR (d_before->>'seo_status'='current' AND d_before->>'seo_hash' IS DISTINCT FROM h)
  OR EXISTS(SELECT 1 FROM episode_article_candidates WHERE episode_id=m.id)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=m.id)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE episode_id=m.id)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=m.id)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=m.id)
 OR EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=m.id AND status NOT IN('done','failed'))
 OR EXISTS(SELECT 1 FROM episode_ai_summary_restore_backup WHERE episode_id=m.id)
 OR EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id=m.id)
  THEN RAISE EXCEPTION 'protected_or_concurrent_work:%',m.id; END IF;
  expected:=jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source);
  IF encode(sha256(convert_to(expected::text,'UTF8')),'hex') IS DISTINCT FROM m.old_fields_sha THEN RAISE EXCEPTION 'old_fields_changed:%',m.id; END IF;
  SELECT count(*) INTO n FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'='seo_title';
  IF n<>1 THEN RAISE EXCEPTION 'ambiguous_field_proposal:%',m.id; END IF;
  SELECT x INTO c FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'='seo_title';
  IF c->>'action' IS DISTINCT FROM 'replace' OR c->>'old_value' IS DISTINCT FROM expected->>'seo_title'
   OR nullif(btrim(c->>'replacement'),'') IS NULL OR c->>'replacement'=expected->>'seo_title'
   OR c->>'replacement' IS DISTINCT FROM e.title OR c->>'replacement' IS DISTINCT FROM i.snapshot->'source'->>'title'
   OR c->>'evidence_field' NOT IN ('title','description') OR nullif(btrim(c->>'evidence'),'') IS NULL
   OR coalesce(position(c->>'evidence' IN (i.snapshot->'source'->>(c->>'evidence_field'))),0)=0
   OR is_hungarianish_public_ai_text(c->>'replacement') IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'field_or_evidence_changed:%',m.id; END IF;
  next_fields:=jsonb_set(expected,ARRAY['seo_title'],to_jsonb(c->>'replacement'),false);
  IF NOT p_dry_run THEN
   w:=legacy_editorial_write_fields_preserving_state_v1(m.id,m.clean_hash,expected,next_fields);
   IF w->>'outcome' IS DISTINCT FROM 'field_local_preserved' THEN RAISE EXCEPTION 'apply_failed:%',m.id; END IF;
   after_input:=rss_wave2_input_v1('episode',m.id);
   IF after_input IS NULL OR after_input->'source' IS DISTINCT FROM i.snapshot->'source'
   OR after_input->'current'->>'seo_title' IS DISTINCT FROM next_fields->>'seo_title'
   OR after_input->>'fingerprint' IS NULL OR after_input->>'fingerprint'=i.fingerprint THEN RAISE EXCEPTION 'apply_readback:%',m.id; END IF;
   INSERT INTO wave2_audit_private.title_bulk_log(episode_id,field_name,source_fingerprint,result_sha,clean_hash,before_fields,after_fields,after_fingerprint,before_derivation,original_ai_enriched_at,approval_ref,reviewer_ref,manifest_sha)
   VALUES(m.id,'seo_title',i.fingerprint,m.result_sha,m.clean_hash,expected,next_fields,after_input->>'fingerprint',d_before,e.ai_enriched_at,p_approval_ref,ctl->>'reviewer_ref',manifest);
  END IF;
  tally:=tally+1;
 END LOOP;
 IF tally<>50 THEN RAISE EXCEPTION 'wrong_manifest_count'; END IF;
 RETURN jsonb_build_object('outcome',CASE WHEN p_dry_run THEN 'eligible_no_write' ELSE 'applied_atomic' END,'manifest_sha',manifest,'count',tally);
END $fn$;
REVOKE ALL ON FUNCTION public.wave2_apply_title_bulk_v1(text,boolean) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_apply_title_bulk_v1(text,boolean) TO service_role;

CREATE FUNCTION public.wave2_rollback_title_bulk_v1(p_rollback_ref text)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $fn$
DECLARE b wave2_audit_private.title_bulk_log; e episodes; live jsonb; d_current jsonb; w jsonb; manifest text; tally integer:=0;
BEGIN
 IF nullif(btrim(p_rollback_ref),'') IS NULL THEN RAISE EXCEPTION 'rollback_ref_required'; END IF;
 manifest:=wave2_title_bulk_digest_v1();
 PERFORM pg_advisory_xact_lock(hashtext('wave2_title_bulk_50_v1'));
 IF (SELECT count(*) FROM wave2_audit_private.title_bulk_log WHERE manifest_sha=manifest AND rolled_back_at IS NOT NULL)=50 THEN RETURN jsonb_build_object('outcome','already_rolled_back','count',50); END IF;
 IF (SELECT count(*) FROM wave2_audit_private.title_bulk_log WHERE manifest_sha=manifest AND rolled_back_at IS NULL)<>50 THEN RAISE EXCEPTION 'no_complete_active_batch'; END IF;
 FOR b IN SELECT * FROM wave2_audit_private.title_bulk_log WHERE manifest_sha=manifest AND rolled_back_at IS NULL ORDER BY episode_id LOOP
  IF NOT lock_legacy_editorial_extension_v1(b.episode_id) THEN RAISE EXCEPTION 'missing_source:%',b.episode_id; END IF;
  SELECT * INTO e FROM episodes WHERE id=b.episode_id;
  SELECT to_jsonb(d) INTO d_current FROM episode_derivation_state d WHERE d.episode_id=b.episode_id;
  live:=rss_wave2_input_v1('episode',b.episode_id);
  IF live IS NULL OR live->>'fingerprint' IS DISTINCT FROM b.after_fingerprint
  OR jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source) IS DISTINCT FROM b.after_fields
  OR d_current IS DISTINCT FROM b.before_derivation OR e.ai_enriched_at IS DISTINCT FROM b.original_ai_enriched_at
  OR EXISTS(SELECT 1 FROM episode_article_candidates WHERE episode_id=b.episode_id)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=b.episode_id)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE episode_id=b.episode_id)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=b.episode_id)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=b.episode_id)
 OR EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=b.episode_id AND status NOT IN('done','failed'))
 OR EXISTS(SELECT 1 FROM episode_ai_summary_restore_backup WHERE episode_id=b.episode_id)
 OR EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id=b.episode_id)
  THEN RAISE EXCEPTION 'later_edit_or_source_preserved:%',b.episode_id; END IF;
  w:=legacy_editorial_write_fields_preserving_state_v1(b.episode_id,b.clean_hash,b.after_fields,b.before_fields);
  IF w->>'outcome' IS DISTINCT FROM 'field_local_preserved'
  OR rss_wave2_input_v1('episode',b.episode_id)->>'fingerprint' IS DISTINCT FROM b.source_fingerprint
  THEN RAISE EXCEPTION 'rollback_readback_failed:%',b.episode_id; END IF;
  UPDATE wave2_audit_private.title_bulk_log SET rolled_back_at=now(),rollback_ref=p_rollback_ref WHERE episode_id=b.episode_id;
  tally:=tally+1;
 END LOOP;
 IF tally<>50 THEN RAISE EXCEPTION 'wrong_rollback_count'; END IF;
 RETURN jsonb_build_object('outcome','rolled_back_atomic','count',tally);
END $fn$;
REVOKE ALL ON FUNCTION public.wave2_rollback_title_bulk_v1(text) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_rollback_title_bulk_v1(text) TO service_role;
CREATE OR REPLACE FUNCTION public.undo_ai_summary_restore_v1(p_episode_id uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM 1 FROM episode_clean_text WHERE episode_id=p_episode_id FOR SHARE;
 PERFORM 1 FROM episode_derivation_state WHERE episode_id=p_episode_id FOR UPDATE;
 PERFORM 1 FROM episodes WHERE id=p_episode_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 OR EXISTS(SELECT 1 FROM wave2_audit_private.title_bulk_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 OR EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 THEN RETURN 'skip_newer_editorial_repair'; END IF;
 RETURN undo_ai_summary_restore_unstacked_v1(p_episode_id);
END $function$;
-- No settings row is created or enabled; root must set exact scope, approved
-- reference, reviewer reference and short expiry after separate user approval.


-- ===== END OF EXACT MIGRATION BYTES; REHEARSAL CHECKS FOLLOW =====
DO $test$
DECLARE
 v_x text; v_j jsonb; v_q record; v_dg text; v_orig text:=current_setting('role'); v_svc text:='service_role';
 v_ref constant text:='rollback_rehearsal_only';
 v_rev constant text:='source_title_50_review_overlay_c111ebf0';
 v_key constant text:='rss_wave2_title_bulk_controls';
 v_ids uuid[]; v_first uuid; v_second uuid; v_mid uuid; v_last uuid; v_id uuid;
 v_fns regprocedure[]; v_good jsonb; v_ctl text; v_probe text; v_real_active integer; v_syn_job uuid:=gen_random_uuid();
 v_keys text; v_cards_apply integer; v_cards_rb integer; v_upd integer; v_md_a text; v_md_b text; v_pre record; v_n integer; v_cnt integer;
 v_other text; v_runner text:=current_user;
 v_apply constant text:=$q$SELECT public.wave2_apply_title_bulk_v1('rollback_rehearsal_only',false)::text$q$;
 v_rb constant text:=$q$SELECT public.wave2_rollback_title_bulk_v1('r29_rollback')::text$q$;
 v_stale text; v_aij text; v_srch text;
BEGIN
 SELECT * INTO v_pre FROM r29_pre;
 SELECT array_agg(id ORDER BY id) INTO v_ids FROM r29_ids;
 v_first:=v_ids[1]; v_second:=v_ids[2]; v_mid:=v_ids[25]; v_last:=v_ids[50];
 v_fns:=ARRAY['public.wave2_title_bulk_manifest_v1()'::regprocedure,'public.wave2_title_bulk_digest_v1()'::regprocedure,'public.wave2_apply_title_bulk_v1(text,boolean)'::regprocedure,'public.wave2_rollback_title_bulk_v1(text)'::regprocedure];
 v_probe:=$q$SELECT (SELECT count(*) FROM wave2_audit_private.title_bulk_log WHERE rolled_back_at IS NULL)::text||'/'||(SELECT count(*) FROM public.episodes e JOIN r29_ids t USING(id) WHERE e.seo_title=e.title)::text$q$;
 BEGIN PERFORM set_config('role','service_role',true); PERFORM set_config('role',v_orig,true);
 EXCEPTION WHEN OTHERS THEN v_svc:=v_orig; END;

 -- A. structure and access after the migration
 PERFORM pg_temp.r29_ok(array_length(v_ids,1)=50 AND (SELECT count(*) FROM r29_base)=50,'a01_50_targets_present');
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM pg_proc p WHERE p.oid=ANY(v_fns::oid[]) AND NOT p.prosecdef AND p.proowner::regrole::text=v_pre.undo_meta->>2
   AND (SELECT array_agg(DISTINCT a.grantee::regrole::text ORDER BY a.grantee::regrole::text) FROM aclexplode(p.proacl) a)=(SELECT array_agg(u ORDER BY u) FROM unnest(ARRAY[p.proowner::regrole::text,'service_role']) u))=4,'a02_four_routines_owner_and_service_only');
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM unnest(v_fns) f, unnest(ARRAY['anon','authenticated','readonly_codex']) o WHERE has_function_privilege(o,f::oid,'EXECUTE')),'a03_no_execute_anon_auth_readonly');
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM unnest(v_fns) f WHERE NOT has_function_privilege('service_role',f::oid,'EXECUTE')),'a04_service_execute');
 PERFORM pg_temp.r29_ok(has_table_privilege('service_role','wave2_audit_private.title_bulk_log','SELECT') AND has_table_privilege('service_role','wave2_audit_private.title_bulk_log','INSERT') AND has_table_privilege('service_role','wave2_audit_private.title_bulk_log','UPDATE')
   AND NOT has_table_privilege('service_role','wave2_audit_private.title_bulk_log','DELETE') AND NOT has_table_privilege('service_role','wave2_audit_private.title_bulk_log','TRUNCATE'),'a05_log_service_select_insert_update_only');
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','readonly_codex']) o, unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) pr WHERE has_table_privilege(o,'wave2_audit_private.title_bulk_log',pr))
   AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','readonly_codex']) o WHERE has_schema_privilege(o,'wave2_audit_private','USAGE')),'a06_log_closed_to_anon_auth_readonly');
 PERFORM pg_temp.r29_ok((SELECT relrowsecurity FROM pg_class WHERE oid='wave2_audit_private.title_bulk_log'::regclass) AND NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='wave2_audit_private.title_bulk_log'::regclass),'a07_log_rls_on_no_policy');
 PERFORM pg_temp.r29_ok((SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private') IS NOT DISTINCT FROM v_pre.priv_acl
   AND (SELECT relacl::text FROM pg_class WHERE oid='wave2_audit_private.field_canary_log'::regclass) IS NOT DISTINCT FROM v_pre.canary_acl,'a08_private_schema_and_canary_acl_unchanged');
 PERFORM pg_temp.r29_ok((SELECT jsonb_build_array(p.proacl::text,p.prosecdef,p.proowner::regrole::text,p.proconfig::text,p.provolatile::text) FROM pg_proc p WHERE p.oid='public.undo_ai_summary_restore_v1(uuid)'::regprocedure)=v_pre.undo_meta,'a09_undo_meta_unchanged');
 PERFORM pg_temp.r29_ok(md5(pg_get_functiondef('public.undo_ai_summary_restore_v1(uuid)'::regprocedure))<>v_pre.undo_md5
   AND pg_get_functiondef('public.undo_ai_summary_restore_v1(uuid)'::regprocedure) LIKE '%title_bulk_log%' AND pg_get_functiondef('public.undo_ai_summary_restore_v1(uuid)'::regprocedure) LIKE '%field_canary_log%'
   AND pg_get_functiondef('public.undo_ai_summary_restore_v1(uuid)'::regprocedure) LIKE '%legacy_editorial_review_apply_log%' AND pg_get_functiondef('public.undo_ai_summary_restore_v1(uuid)'::regprocedure) LIKE '%promo_editorial_review_apply_log%','a10_undo_keeps_three_guards_adds_bulk');
 SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) INTO v_other FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prokind IN ('f','p') AND p.oid<>'public.undo_ai_summary_restore_v1(uuid)'::regprocedure AND NOT (p.oid=ANY(v_fns::oid[]));
 PERFORM pg_temp.r29_ok(v_other=v_pre.other_fns AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')=v_pre.fn_n+4,'a11_other_public_functions_unchanged');
 v_dg:=public.wave2_title_bulk_digest_v1();
 PERFORM pg_temp.r29_ok(v_dg ~ '^[0-9a-f]{64}$' AND v_dg=(SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY m.id)::text,'UTF8')),'hex') FROM public.wave2_title_bulk_manifest_v1() m),'a12_digest_formula');
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM public.wave2_title_bulk_manifest_v1())=50 AND (SELECT count(*) FROM public.wave2_title_bulk_manifest_v1() m JOIN r29_ids t USING(id))=50,'a13_manifest_is_the_50');
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM public.wave2_title_bulk_manifest_v1() m JOIN r29_base b USING(id)
   WHERE m.fingerprint=b.snap->>'fingerprint' AND m.fingerprint=b.item->>'fingerprint' AND b.item->'snapshot'=b.snap AND b.item->>'status'='proposed'
   AND m.podcast_id::text=b.full_row->>'podcast_id' AND encode(sha256(convert_to((b.item->'result')::text,'UTF8')),'hex')=m.result_sha
   AND encode(sha256(convert_to(jsonb_build_object('ai_summary',b.full_row->'ai_summary','seo_title',b.full_row->'seo_title','seo_description',b.full_row->'seo_description','ai_summary_source',b.full_row->'ai_summary_source')::text,'UTF8')),'hex')=m.old_fields_sha)=50,'a14_manifest_matches_live_snapshot_result_old_fields');
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key=v_key) AND (SELECT count(*) FROM wave2_audit_private.title_bulk_log)=0
   AND (SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e JOIN r29_ids t USING(id))=v_pre.eps_md5,'a15_migration_wrote_no_control_log_or_episode');

 -- B. default off
 v_x:=pg_temp.r29_with(NULL,v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:apply_not_authorized [0/0]','b01_default_off:'||v_x);
 v_x:=pg_temp.r29_with(NULL,$q$SELECT public.wave2_apply_title_bulk_v1('rollback_rehearsal_only',NULL)::text$q$,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:invalid_dry_run [0/0]','b02_null_dry_run:'||v_x);
 v_x:=pg_temp.r29_with(NULL,$q$SELECT public.wave2_rollback_title_bulk_v1('')::text$q$,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:rollback_ref_required [0/0]','b03_rollback_blank_ref:'||v_x);
 v_x:=pg_temp.r29_with(NULL,v_rb,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:no_complete_active_batch [0/0]','b04_rollback_without_batch:'||v_x);
 v_j:=public.wave2_apply_title_bulk_v1(NULL,true);
 PERFORM pg_temp.r29_ok(v_j=jsonb_build_object('outcome','eligible_no_write','manifest_sha',v_dg,'count',50),'b05_dry_run_eligible_50_without_control:'||v_j::text);
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM wave2_audit_private.title_bulk_log)=0
   AND (SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e JOIN r29_ids t USING(id))=v_pre.eps_md5,'b06_dry_run_wrote_nothing');

 -- C. control must be exact
 v_good:=jsonb_build_object('enabled',true,'scope','wave2_title_bulk_50_v1','approval_ref',v_ref,'reviewer_ref',v_rev,'manifest_sha',v_dg,'expires_at',now()+interval '9 minutes');
 FOR v_q IN SELECT * FROM (VALUES
   ('disabled',v_good||'{"enabled":false}'::jsonb),
   ('enabled_missing',v_good-'enabled'::text),
   ('wrong_scope',v_good||'{"scope":"wave2_real_two_v1"}'::jsonb),
   ('other_approval',v_good||'{"approval_ref":"Sentinel_d77c39af0ca881918543dba00036cc84"}'::jsonb),
   ('approval_missing',v_good-'approval_ref'::text),
   ('wrong_reviewer',v_good||'{"reviewer_ref":"pr82_86df6a2f_actual_rollback_source_review"}'::jsonb),
   ('reviewer_missing',v_good-'reviewer_ref'::text),
   ('wrong_digest',v_good||jsonb_build_object('manifest_sha',repeat('0',64))),
   ('digest_missing',v_good-'manifest_sha'::text),
   ('digest_uppercase',v_good||jsonb_build_object('manifest_sha',upper(v_dg))),
   ('expired',v_good||jsonb_build_object('expires_at',now()-interval '1 second')),
   ('expires_now',v_good||jsonb_build_object('expires_at',now())),
   ('expires_missing',v_good-'expires_at'::text),
   ('expires_null',v_good||'{"expires_at":null}'::jsonb)) w(label,val) LOOP
  v_x:=pg_temp.r29_with(ARRAY[format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,v_q.val::text)],v_apply,v_probe);
  PERFORM pg_temp.r29_ok(v_x='ERR:apply_not_authorized [0/0]','c_control_'||v_q.label||':'||v_x);
 END LOOP;
 v_ctl:=format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,v_good::text);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl],$q$SELECT public.wave2_apply_title_bulk_v1('wrong',false)::text$q$,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:apply_not_authorized [0/0]','c15_wrong_approval_argument:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl],$q$SELECT public.wave2_apply_title_bulk_v1(NULL,false)::text$q$,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:apply_not_authorized [0/0]','c16_null_approval_argument:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,(v_good||'{"approval_ref":""}'::jsonb)::text)],$q$SELECT public.wave2_apply_title_bulk_v1('',false)::text$q$,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:apply_not_authorized [0/0]','c17_blank_approval_both_sides:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl],$q$SELECT public.wave2_apply_title_bulk_v1('rollback_rehearsal_only',NULL)::text$q$,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:invalid_dry_run [0/0]','c18_null_dry_run_with_control:'||v_x);

 -- D. a conflict on one selected episode stops the whole batch, nothing partial
 v_aij:=$q$INSERT INTO public.ai_enrichment_jobs(kind,target_type,target_id,input_hash,status) VALUES('r29_synthetic','episode',%L,'r29_rollback_only','pending')$q$;
 v_x:=pg_temp.r29_with(ARRAY[v_ctl,format(v_aij,v_first)],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x IN ('ERR:protected_or_concurrent_work:'||v_first||' [0/0]','ERR:source_or_proposal_changed:'||v_first||' [0/0]'),'d01_active_enrichment_first:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl,format(v_aij,v_last)],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x IN ('ERR:protected_or_concurrent_work:'||v_last||' [0/0]','ERR:source_or_proposal_changed:'||v_last||' [0/0]'),'d02_active_enrichment_last_after_49_writes:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl,
   format($q$INSERT INTO public.rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd) VALUES(%L,'episode','submitted','r29_synthetic_rollback_only','gpt-6.2-sol',0.000001)$q$,gen_random_uuid()),
   format($q$UPDATE public.rss_wave2_items SET job_id=(SELECT id FROM public.rss_wave2_jobs WHERE organization_id='r29_synthetic_rollback_only' LIMIT 1) WHERE lane='episode' AND target_id=%L$q$,v_first)],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:source_or_proposal_changed:'||v_first||' [0/0]','d03_own_job_not_ingested:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_items SET result=result||'{"r29":1}'::jsonb WHERE lane='episode' AND target_id=%L$q$,v_second)],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:source_or_proposal_changed:'||v_second||' [0/0]','d04_result_changed:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_items SET status='stale' WHERE lane='episode' AND target_id=%L$q$,v_mid)],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:source_or_proposal_changed:'||v_mid||' [0/0]','d05_item_marked_stale_mid:'||v_x);
 v_stale:=format($q$UPDATE public.episodes SET seo_title=coalesce(seo_title,'')||' (r29)' WHERE id=%L$q$,v_last);
 v_x:=pg_temp.r29_with(ARRAY[v_ctl,v_stale],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x IN ('ERR:source_or_proposal_changed:'||v_last||' [0/0]','ERR:old_fields_changed:'||v_last||' [0/0]'),'d06_late_stale_last_target_after_49_writes:'||v_x);
 PERFORM pg_temp.r29_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e JOIN r29_ids t USING(id))=v_pre.eps_md5
   AND (SELECT count(*) FROM wave2_audit_private.title_bulk_log)=0 AND NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key=v_key),'d07_all_50_rows_byte_identical_after_failures');

 -- E. unrelated active work must not block
 SELECT count(*) INTO v_real_active FROM public.rss_wave2_jobs WHERE status<>'ingested';
 INSERT INTO public.rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd) VALUES(v_syn_job,'episode','submitted','r29_synthetic_rollback_only','gpt-6.2-sol',0.000001);
 INSERT INTO public.ai_enrichment_jobs(kind,target_type,target_id,input_hash,status) VALUES('r29_synthetic','episode','9f5974a5-bddd-467a-88d2-6e4ac43492b5','r29_rollback_only','pending');

 -- F. scoped temporary control, real atomic write of the 50
 INSERT INTO public.app_settings(key,value) VALUES(v_key,v_good);
 PERFORM set_config('role',v_svc,true);
 v_j:=public.wave2_apply_title_bulk_v1(v_ref,true);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r29_ok(v_j=jsonb_build_object('outcome','eligible_no_write','manifest_sha',v_dg,'count',50),'e01_dry_run_eligible_50_with_unrelated_active_jobs:'||v_j::text);
 PERFORM set_config('role',v_svc,true);
 v_j:=public.wave2_apply_title_bulk_v1(v_ref,false);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r29_ok(v_j=jsonb_build_object('outcome','applied_atomic','manifest_sha',v_dg,'count',50),'f01_applied_atomic_50:'||v_j::text);
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM public.episodes e JOIN r29_base b USING(id) WHERE e.seo_title=e.title AND e.title=b.full_row->>'title' AND e.seo_title=b.snap->'source'->>'title'
   AND e.seo_title IS DISTINCT FROM b.full_row->>'seo_title'
   AND e.seo_title=(SELECT c->>'replacement' FROM jsonb_array_elements(b.item->'result'->'corrections') c WHERE c->>'field'='seo_title'))=50,'f02_50_titles_equal_publisher_title_and_returned_proposal');
 SELECT string_agg(DISTINCT k.key,',' ORDER BY k.key) INTO v_keys FROM public.episodes e JOIN r29_base b USING(id) CROSS JOIN LATERAL jsonb_each(to_jsonb(e)) k WHERE k.value IS DISTINCT FROM b.full_row->k.key;
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM regexp_split_to_table(v_keys,',') s WHERE s NOT IN ('seo_title','updated_at','search_text','search_tsv'))
   AND NOT EXISTS(SELECT 1 FROM public.episodes e JOIN r29_base b USING(id) WHERE (to_jsonb(e)-ARRAY['seo_title','updated_at','search_text','search_tsv']) IS DISTINCT FROM (b.full_row-ARRAY['seo_title','updated_at','search_text','search_tsv'])),'f03_other_fields_and_enrichment_timestamps_preserved:'||coalesce(v_keys,''));
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM r29_base b WHERE (SELECT to_jsonb(d) FROM public.episode_derivation_state d WHERE d.episode_id=b.id) IS DISTINCT FROM b.deriv),'f04_derivation_unchanged');
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM r29_base b WHERE (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='episode' AND i.target_id=b.id) IS DISTINCT FROM b.item)
   AND NOT EXISTS(SELECT 1 FROM r29_base b WHERE (SELECT md5(string_agg(md5(to_jsonb(c)::text),'|' ORDER BY md5(to_jsonb(c)::text))) FROM public.episode_clean_text c WHERE c.episode_id=b.id) IS DISTINCT FROM b.clean_md5),'f05_items_and_clean_text_unchanged');
 SELECT count(*) INTO v_cards_apply FROM r29_base b WHERE (SELECT md5(string_agg(md5(to_jsonb(c)::text),'|' ORDER BY md5(to_jsonb(c)::text))) FROM public.episode_cards c WHERE c.episode_id=b.id) IS DISTINCT FROM b.card_md5;
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM wave2_audit_private.title_bulk_log)=50 AND (SELECT count(*) FROM wave2_audit_private.title_bulk_log l JOIN r29_base b ON b.id=l.episode_id JOIN public.wave2_title_bulk_manifest_v1() m ON m.id=l.episode_id JOIN public.episodes e ON e.id=l.episode_id
   WHERE l.field_name='seo_title' AND l.rolled_back_at IS NULL AND l.rollback_ref IS NULL AND l.approval_ref=v_ref AND l.reviewer_ref=v_rev AND l.manifest_sha=v_dg
   AND l.source_fingerprint=m.fingerprint AND l.source_fingerprint=b.snap->>'fingerprint' AND l.result_sha=m.result_sha AND l.clean_hash=m.clean_hash
   AND encode(sha256(convert_to(l.before_fields::text,'UTF8')),'hex')=m.old_fields_sha
   AND l.after_fields=jsonb_set(l.before_fields,ARRAY['seo_title'],to_jsonb(e.title),false)
   AND l.after_fingerprint=public.rss_wave2_input_v1('episode',l.episode_id)->>'fingerprint' AND l.after_fingerprint<>l.source_fingerprint
   AND l.before_derivation IS NOT DISTINCT FROM b.deriv AND l.original_ai_enriched_at IS NOT DISTINCT FROM (b.full_row->>'ai_enriched_at')::timestamptz)=50,'f06_exactly_50_audit_rows_exact');
 SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) INTO v_md_a FROM public.episodes e JOIN r29_ids t USING(id);
 PERFORM set_config('role',v_svc,true);
 v_j:=public.wave2_apply_title_bulk_v1(v_ref,false);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r29_ok(v_j=jsonb_build_object('outcome','already_processed','manifest_sha',v_dg,'count',50),'f07_repeat_apply_refused:'||v_j::text);
 v_j:=public.wave2_apply_title_bulk_v1(v_ref,true);
 PERFORM pg_temp.r29_ok(v_j->>'outcome'='already_processed','f08_repeat_dry_run_already_processed:'||v_j::text);
 v_cnt:=0;
 PERFORM set_config('role',v_svc,true);
 FOREACH v_id IN ARRAY v_ids LOOP
  IF public.undo_ai_summary_restore_v1(v_id)='skip_newer_editorial_repair' THEN v_cnt:=v_cnt+1; END IF;
 END LOOP;
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r29_ok(v_cnt=50,'f09_older_undo_blocked_on_all_50:'||v_cnt);
 IF EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id='9f5974a5-bddd-467a-88d2-6e4ac43492b5' AND rolled_back_at IS NULL) THEN
  PERFORM pg_temp.r29_ok(public.undo_ai_summary_restore_v1('9f5974a5-bddd-467a-88d2-6e4ac43492b5')='skip_newer_editorial_repair','f10_canary_undo_guard_kept');
 END IF;
 PERFORM pg_temp.r29_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e JOIN r29_ids t USING(id))=v_md_a
   AND (SELECT count(*) FROM wave2_audit_private.title_bulk_log WHERE rolled_back_at IS NULL)=50,'f11_repeat_and_undo_attempts_changed_nothing');

 -- G. inverse refuses when anything moved, never partial
 v_x:=pg_temp.r29_with(ARRAY[v_stale],v_rb,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:later_edit_or_source_preserved:'||v_last||' [50/49]','g01_later_edit_last_blocks_whole_undo_after_49_inverses:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[format(v_aij,v_first)],v_rb,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:later_edit_or_source_preserved:'||v_first||' [50/50]','g02_active_enrichment_blocks_undo:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[format($q$UPDATE wave2_audit_private.title_bulk_log SET manifest_sha='r29_other' WHERE episode_id=%L$q$,v_first)],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:partial_or_overlapping_history [50/50]','g03_partial_history_blocks_apply:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[format($q$UPDATE wave2_audit_private.title_bulk_log SET manifest_sha='r29_other' WHERE episode_id=%L$q$,v_first)],v_rb,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:no_complete_active_batch [50/50]','g04_partial_history_blocks_undo:'||v_x);
 v_x:=pg_temp.r29_with(ARRAY[format($q$UPDATE public.app_settings SET value=value||'{"enabled":false}'::jsonb WHERE key=%L$q$,v_key)],v_apply,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:apply_not_authorized [50/50]','g05_disabled_control_refuses_even_repeat:'||v_x);
 v_x:=pg_temp.r29_with(NULL,$q$SELECT public.wave2_rollback_title_bulk_v1(NULL)::text$q$,v_probe);
 PERFORM pg_temp.r29_ok(v_x='ERR:rollback_ref_required [50/50]','g06_rollback_null_ref:'||v_x);
 PERFORM pg_temp.r29_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e JOIN r29_ids t USING(id))=v_md_a,'g07_applied_state_identical_after_refusals');

 -- H. inverse
 PERFORM set_config('role',v_svc,true);
 v_j:=public.wave2_rollback_title_bulk_v1('r29_rollback');
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r29_ok(v_j=jsonb_build_object('outcome','rolled_back_atomic','count',50),'h01_rolled_back_atomic_50:'||v_j::text);
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM public.episodes e JOIN r29_base b USING(id) WHERE (to_jsonb(e)-ARRAY['updated_at','search_text','search_tsv']) IS NOT DISTINCT FROM (b.full_row-ARRAY['updated_at','search_text','search_tsv']))=50,'h02_all_50_rows_restored_exact_except_update_time_and_derived_search');
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM public.episodes e JOIN r29_ids t USING(id) JOIN public.podcasts p ON p.id=e.podcast_id
   WHERE e.search_text IS NOT DISTINCT FROM lower(public.unaccent(coalesce(e.display_title,e.title,'')||' '||coalesce(e.ai_summary,'')||' '||coalesce(e.summary,'')||' '||coalesce(array_to_string(e.topics,' '),'')||' '||coalesce(array_to_string(e.people,' '),'')||' '||coalesce(array_to_string(e.companies,' '),'')||' '||coalesce(array_to_string(e.ingredients,' '),'')||' '||coalesce(array_to_string(e.tickers,' '),'')||' '||coalesce(p.display_title,p.title,'')||' '||coalesce(p.category,''))) AND e.search_tsv IS NOT DISTINCT FROM to_tsvector('simple',lower(public.unaccent(coalesce(e.display_title,e.title,'')||' '||coalesce(e.ai_summary,'')||' '||coalesce(e.summary,'')||' '||coalesce(array_to_string(e.topics,' '),'')||' '||coalesce(array_to_string(e.people,' '),'')||' '||coalesce(array_to_string(e.companies,' '),'')||' '||coalesce(array_to_string(e.ingredients,' '),'')||' '||coalesce(array_to_string(e.tickers,' '),'')||' '||coalesce(p.display_title,p.title,'')||' '||coalesce(p.category,'')))))=50,'h02b_all_50_search_text_and_vector_equal_live_formula');
 SELECT coalesce(string_agg(e.id::text,',' ORDER BY e.id),'') INTO v_srch FROM public.episodes e JOIN r29_base b USING(id)
   WHERE to_jsonb(e)->'search_text' IS DISTINCT FROM b.full_row->'search_text' OR to_jsonb(e)->'search_tsv' IS DISTINCT FROM b.full_row->'search_tsv';
 PERFORM pg_temp.r29_ok(v_srch=(SELECT coalesce(string_agg(id::text,',' ORDER BY id),'') FROM r29_stale_pre)
   AND v_srch IN ('','3dd4e7c9-683b-4118-8588-ff4ec147241d'),'h02c_search_differs_only_on_the_rows_already_out_of_date_before_the_run:'||v_srch);
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM r29_base b WHERE public.rss_wave2_input_v1('episode',b.id) IS DISTINCT FROM b.snap)
   AND (SELECT count(*) FROM public.wave2_title_bulk_manifest_v1() m JOIN public.episodes e USING(id) WHERE public.rss_wave2_input_v1('episode',m.id)->>'fingerprint'=m.fingerprint
     AND encode(sha256(convert_to(jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source)::text,'UTF8')),'hex')=m.old_fields_sha)=50,'h03_original_snapshots_and_fingerprints_restored');
 PERFORM pg_temp.r29_ok(NOT EXISTS(SELECT 1 FROM r29_base b WHERE (SELECT to_jsonb(d) FROM public.episode_derivation_state d WHERE d.episode_id=b.id) IS DISTINCT FROM b.deriv)
   AND NOT EXISTS(SELECT 1 FROM r29_base b WHERE (SELECT to_jsonb(i) FROM public.rss_wave2_items i WHERE i.lane='episode' AND i.target_id=b.id) IS DISTINCT FROM b.item)
   AND NOT EXISTS(SELECT 1 FROM r29_base b WHERE (SELECT md5(string_agg(md5(to_jsonb(c)::text),'|' ORDER BY md5(to_jsonb(c)::text))) FROM public.episode_clean_text c WHERE c.episode_id=b.id) IS DISTINCT FROM b.clean_md5),'h04_derivation_items_clean_text_unchanged');
 PERFORM pg_temp.r29_ok((SELECT count(*) FROM wave2_audit_private.title_bulk_log WHERE rolled_back_at IS NOT NULL AND rollback_ref='r29_rollback' AND approval_ref=v_ref AND manifest_sha=v_dg)=50
   AND (SELECT count(*) FROM wave2_audit_private.title_bulk_log)=50,'h05_50_audit_rows_marked_rolled_back');
 SELECT count(*) INTO v_cards_rb FROM r29_base b WHERE (SELECT md5(string_agg(md5(to_jsonb(c)::text),'|' ORDER BY md5(to_jsonb(c)::text))) FROM public.episode_cards c WHERE c.episode_id=b.id) IS DISTINCT FROM b.card_md5;
 SELECT count(*) INTO v_upd FROM public.episodes e JOIN r29_base b USING(id) WHERE to_jsonb(e)->'updated_at' IS DISTINCT FROM b.full_row->'updated_at';
 SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) INTO v_md_b FROM public.episodes e JOIN r29_ids t USING(id);
 PERFORM set_config('role',v_svc,true);
 v_j:=public.wave2_rollback_title_bulk_v1('r29_rollback_again');
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r29_ok(v_j=jsonb_build_object('outcome','already_rolled_back','count',50),'h06_second_rollback_idempotent:'||v_j::text);
 v_j:=public.wave2_apply_title_bulk_v1(v_ref,false);
 PERFORM pg_temp.r29_ok(v_j->>'outcome'='already_processed','h07_reapply_after_rollback_writes_nothing:'||v_j::text);
 PERFORM pg_temp.r29_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(e)::text),'|' ORDER BY e.id)) FROM public.episodes e JOIN r29_ids t USING(id))=v_md_b
   AND (SELECT count(*) FROM wave2_audit_private.title_bulk_log WHERE rollback_ref='r29_rollback')=50,'h08_state_identical_after_idempotent_calls');

 -- I. nothing else moved
 SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) INTO v_other FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prokind IN ('f','p') AND p.oid<>'public.undo_ai_summary_restore_v1(uuid)'::regprocedure AND NOT (p.oid=ANY(v_fns::oid[]));
 PERFORM pg_temp.r29_ok(v_other=v_pre.other_fns AND current_setting('role')=v_orig AND current_user=v_runner,'i01_other_functions_and_role_unchanged_at_end');
 SELECT count(*) INTO v_n FROM r29_checks;
 RAISE EXCEPTION 'WAVE2_SOURCE_TITLE_BULK_50_REHEARSAL_PASSED_ROLLBACK_REQUIRED checks=% processed=50 rolled_back=50 digest=% runner=% exec_role=% real_unsettled_wave2_jobs=% changed_keys=% cards_changed_after_apply=% cards_differ_after_inverse=% update_time_moved=% pre_rows=% search_refreshed_by_apply=[%]',
   v_n,v_dg,v_runner,v_svc,v_real_active,v_keys,v_cards_apply,v_cards_rb,v_upd,v_pre.eps_md5,v_srch;
END $test$;
