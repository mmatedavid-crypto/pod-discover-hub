-- Each nested block rolls back its simulated write; no public item is reinserted.
DO $assertions$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.episode_canonical_mappings
 WHERE alias_podcast_slug='sajat-toke' AND canonical_podcast_slug='sajat-toke-podcast' AND status='active';
 IF n<>15 THEN RAISE EXCEPTION 'Expected 15 Saját Tőke mappings'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.episode_canonical_mappings WHERE alias_episode_slug='gyarat-nyitunk-sajat-toke-tnyitunk' AND canonical_episode_slug='gyarat-nyitunk-sajat-toke-26352262' AND status='active') THEN RAISE EXCEPTION 'Divergent episode slug lost'; END IF;
 IF EXISTS(SELECT 1 FROM public.episodes WHERE podcast_id='2ebf836e-eaa3-40b2-8feb-0323295dba3b' AND guid='02e72bdf-103f-5c74-8611-ec5c4a4d1228') THEN RAISE EXCEPTION 'Removed episode restored'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.person_public_episode_links_v1 WHERE person_id='28ff05d2-240c-46ab-aad3-dfe95c0e64bd' AND episode_id='b44c37be-87d5-42ec-920c-027799c70ba6' AND page_role='participant' AND mention_type='guest' AND verified) THEN RAISE EXCEPTION 'Vincze guest absent'; END IF;
 BEGIN
  UPDATE public.person_episode_mentions SET role_type='mention',validation_source='ai',relevance_status='pending' WHERE id='5541084d-841a-4f95-af16-95c6106c0194';
  IF NOT EXISTS(SELECT 1 FROM public.person_episode_mentions WHERE id='5541084d-841a-4f95-af16-95c6106c0194' AND role_type='participant' AND relevance_status='accepted' AND validation_source='manual_owner_review') THEN RAISE EXCEPTION 'Automatic update overwrote owner review'; END IF;
  RAISE EXCEPTION 'rollback simulation' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 SELECT count(*) INTO n FROM public.person_public_episode_links_v1 WHERE person_id='3c43c4d3-1349-448d-9109-1b31750e3e34' AND episode_id IN('8b02c2b9-56a4-45e5-b588-d44d7ffb3048','f1802d30-6c40-4ab8-ba4f-cec48e790528');
 IF n<>2 THEN RAISE EXCEPTION 'Veréb reports changed'; END IF;
END $assertions$;