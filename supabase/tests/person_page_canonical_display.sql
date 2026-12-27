-- Execute against the managed staging transaction AFTER the migration; rollback.
-- No data writes. Current public person examples are audited separately.
DO $$
DECLARE survivors text[];
BEGIN
  WITH l_raw(person_id, episode_id, verified, page_role, mention_type) AS (VALUES
    ('p','alias',true,'subject','subject'), ('p','canonical',true,'mention','mention'),
    ('p','teaser',true,'mention','mention'),
    ('p','guest-alias',true,'participant','guest'), ('p','guest-target',true,'mention','mention'),
    ('p','host-alias',true,'participant','host'), ('p','host-target',true,'participant','guest'),
    ('p','same-alias',true,'participant','guest'), ('p','same-target',true,'participant','guest'), ('p','unverified-target-alias',true,'participant','guest'),
    ('p','unverified-target',false,'mention','mention'), ('p','other-person-alias',true,'participant','guest'),
    ('other','other-person-target',true,'participant','guest'), ('p','inactive-alias',true,'mention','mention'),
    ('p','inactive-target',true,'mention','mention'), ('p','different-edition',true,'participant','guest'),
    ('p','edition-target',true,'participant','guest'), ('p','chain-first',true,'mention','mention'),
    ('p','chain-middle',true,'mention','mention'), ('p','chain-end',true,'mention','mention'),
    ('p','missing-target-alias',true,'subject','subject'), ('p','self',true,'mention','mention')
  ), mappings(alias_episode_id, canonical_episode_id, status, match_method) AS (VALUES
    ('alias','canonical','active','exact_guid'),
    ('guest-alias','guest-target','active','exact_guid'),
    ('host-alias','host-target','active','exact_guid'),
    ('same-alias','same-target','active','exact_guid'),
    ('unverified-target-alias','unverified-target','active','exact_guid'),
    ('other-person-alias','other-person-target','active','exact_guid'),
    ('inactive-alias','inactive-target','inactive','exact_guid'),
    ('different-edition','edition-target','active','exact_audio_url'),
    ('chain-first','chain-middle','active','exact_guid'),
    ('chain-middle','chain-end','active','exact_guid'),
    ('missing-target-alias','not-visible','active','exact_guid'),
    ('self','self','active','exact_guid')
  ), l AS (
    SELECT a.* FROM l_raw a WHERE NOT EXISTS (
      SELECT 1 FROM mappings m
      JOIN l_raw c ON c.episode_id=m.canonical_episode_id AND c.person_id=a.person_id
      WHERE m.alias_episode_id=a.episode_id
        AND m.status='active' AND m.match_method='exact_guid'
        AND m.canonical_episode_id<>a.episode_id
        AND (NOT a.verified OR (c.verified AND c.page_role IS NOT DISTINCT FROM a.page_role AND c.mention_type IS NOT DISTINCT FROM a.mention_type))
        AND NOT EXISTS (SELECT 1 FROM mappings chain WHERE chain.alias_episode_id=c.episode_id AND chain.status='active')
    )
  )
  SELECT array_agg(episode_id ORDER BY episode_id) INTO survivors FROM l;
  IF survivors IS DISTINCT FROM ARRAY[
    'alias','canonical','chain-end','chain-first','different-edition','edition-target',
    'guest-alias','guest-target','host-alias','host-target',
    'inactive-alias','inactive-target','missing-target-alias','other-person-alias',
    'other-person-target','same-target','self','teaser','unverified-target','unverified-target-alias'
  ]::text[] THEN RAISE EXCEPTION 'Unexpected canonical display survivors: %', survivors; END IF;
END $$;
