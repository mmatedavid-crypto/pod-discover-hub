-- lovable-cron-fallback-reviewed: existing SQL-only job 326, same 96 runs/day and no added runs or model/API calls. The private 15-minute search freshness gate requires a scheduled snapshot even with zero deltas. One shared writer lock, capped batches, 90s timeout.
-- Existing Podiverzum HU catalog job 326, previously 5192a8b2150a54d6da977d09159b907a.
-- Reuse the named SQL-only schedule. Roll back instead of accidentally creating another writer.
-- Only this job's per-statement limit changes. Summary timings are cumulative milliseconds.
SET LOCAL lock_timeout='2s';
DO $upgrade$
DECLARE
  target bigint;
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Catalog refresh must run as its existing owner';
  END IF;
  SELECT cron.schedule('podiverzum-shadow-catalog-v4','14,29,44,59 * * * *',$catalog$begin isolation level repeatable read;set local lock_timeout='2s';set local statement_timeout='90s';set local search_path=pg_catalog,podiverzum_design;do $sync$
declare
  v_sh uuid[]; v_ep uuid[]; v_pe uuid[]; v_org uuid[]; v_new uuid[]; v_vec uuid[];
  v_started timestamptz:=clock_timestamp(); v_times jsonb:='{}'::jsonb; v_note jsonb; v_pairs int:=0; v_review int:=0;
  v_bad text:='(://[^/?#[:space:]]+@|[?&#](access_token|api[_-]?key|auth|authorization|bearer|credential|key|pass(word)?|secret|sig(nature)?|token|x-amz-(credential|signature|security-token)|x-goog-(credential|signature))=)';
begin
  if not pg_try_advisory_xact_lock(hashtextextended('podiverzum_design.refresh_catalog_v4',0)) then return; end if;
  if exists(select from podiverzum_design.catalog where visibility is distinct from 'private' or indexable is not false)
     or exists(select from podiverzum_design.search_units where active limit 1)
     or has_schema_privilege('anon','podiverzum_design','usage') or has_schema_privilege('authenticated','podiverzum_design','usage')
     or has_schema_privilege('service_role','podiverzum_design','usage') then raise exception 'shadow no longer isolated'; end if;
  -- Always retain only minimum suppression keys. Never delete or re-open records.
  insert into podiverzum_design.exclusions(id,key_kind,match_key,scope_key)
  select md5('feedblock:'||rss_url_key)::uuid,'rss_url_key',rss_url_key,'global' from public.podcast_feed_blocklist
  where nullif(rss_url_key,'') is not null on conflict do nothing;
  select array(select p.id from public.podcasts p left join podiverzum_design.shows s on s.id=p.id
    where p.language_decision is distinct from 'reject_foreign'
    and not exists(select from podiverzum_design.exclusions b where b.key_kind='rss_url_key' and b.match_key in (p.rss_url_norm,p.rss_url))
    and (s.id is null or (s.manual_lock is not true and s.slug=p.slug and (p.title,p.rss_status,p.next_fetch_at,p.refresh_interval_minutes,p.language,p.country,p.featured,p.featured_rank,p.manual_rank_boost,p.notify_new_episodes,p.is_sample,coalesce(p.language_decision,case when p.is_hungarian then 'legacy_hu' else 'legacy_unconfirmed' end)) is distinct from
    (s.title,s.status,s.next_fetch,s.refresh_minutes,s.language,s.country,s.featured,s.sort_rank,s.rank_boost,s.notify_new_episodes,s.sample,s.language_state)))
    order by (s.id is null) desc,p.updated_at,p.id limit 100) into v_sh;
  insert into podiverzum_design.catalog(id,kind,visibility,indexable,version,created_at,changed_at)
  select id,'show','private',false,1,created_at,updated_at from public.podcasts where id=any(v_sh) on conflict do nothing;
  insert into podiverzum_design.shows as cur (id,slug,title,language,country,language_state,status,sample,notify_new_episodes,rank_boost,featured,sort_rank,refresh_minutes,next_fetch)
  select p.id,p.slug,p.title,p.language,p.country,coalesce(p.language_decision,case when p.is_hungarian then 'legacy_hu' else 'legacy_unconfirmed' end),
  p.rss_status,p.is_sample,p.notify_new_episodes,p.manual_rank_boost,p.featured,p.featured_rank,p.refresh_interval_minutes,p.next_fetch_at
  from public.podcasts p where p.id=any(v_sh)
  on conflict(id) do update set title=excluded.title,language=excluded.language,country=excluded.country,language_state=excluded.language_state,
  status=excluded.status,sample=excluded.sample,notify_new_episodes=excluded.notify_new_episodes,rank_boost=excluded.rank_boost,featured=excluded.featured,sort_rank=excluded.sort_rank,refresh_minutes=excluded.refresh_minutes,next_fetch=excluded.next_fetch
  where cur.manual_lock is not true and cur.slug=excluded.slug;
  insert into podiverzum_design.sources as old (id,provider,resource_kind,scope_key,source_key,original_id,id_kind,canonical_url,first_seen,last_seen,status,language,next_check,etag,modified_hint)
  select md5('sources:rss:feed:'||p.id)::uuid,'rss','feed','show',p.id::text,case when p.rss_url !~* v_bad then p.rss_url end,'feed_url',case when p.rss_url !~* v_bad then p.rss_url end,p.created_at,p.last_fetched_at,p.rss_status,p.language,p.next_fetch_at,p.last_etag,p.last_modified
  from public.podcasts p join podiverzum_design.shows s on s.id=p.id where s.manual_lock is not true and p.language_decision is distinct from 'reject_foreign'
    and not exists(select from podiverzum_design.exclusions b where b.key_kind='rss_url_key' and b.match_key in (p.rss_url_norm,p.rss_url))
  on conflict(id) do update set last_seen=excluded.last_seen,status=excluded.status,next_check=excluded.next_check,language=excluded.language,etag=excluded.etag,modified_hint=excluded.modified_hint
  where old.provider='rss' and old.canonical_url is not distinct from excluded.canonical_url and (old.last_seen,old.status,old.next_check,old.language,old.etag,old.modified_hint) is distinct from (excluded.last_seen,excluded.status,excluded.next_check,excluded.language,excluded.etag,excluded.modified_hint);
  insert into podiverzum_design.source_versions(id,source_id,revision_no,fetched_at,fingerprint,source_url,title,description,language,parser_version)
  select md5('source_versions:rss:feed:'||p.id)::uuid,f.id,1,p.updated_at,md5(jsonb_build_array(f.canonical_url,p.title,p.description,p.language)::text),f.canonical_url,p.title,p.description,p.language,'podcasts:shadow:v4'
  from public.podcasts p join podiverzum_design.sources f on f.id=md5('sources:rss:feed:'||p.id)::uuid where p.id=any(v_sh)
  on conflict do nothing;
  v_times:=v_times||jsonb_build_object('shows',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  select array(select e.id from public.episodes e join public.podcasts p on p.id=e.podcast_id join podiverzum_design.shows sh on sh.id=p.id
    left join podiverzum_design.episodes d on d.id=e.id where p.language_decision is distinct from 'reject_foreign' and not exists(select from podiverzum_design.exclusions b where b.key_kind='rss_url_key' and b.match_key in(p.rss_url_norm,p.rss_url))
    and (d.id is null or (d.slug=e.slug and d.show_id=e.podcast_id and e.updated_at>coalesce(d.source_changed_at,'-infinity'::timestamptz)))
    order by (d.id is null) desc,e.updated_at,e.id limit 120) into v_ep;
  select array(select p.id from public.people p left join podiverzum_design.people d on d.id=p.id
  where d.id is null or (d.slug=p.slug and (d.name,d.identity_state,d.public_state,d.ambiguous,d.manual_approval) is distinct from (p.name,p.identity_status,p.activation_status,p.identity_ambiguous,p.manual_approved))
  order by (d.id is null) desc,p.updated_at,p.id limit 60) into v_pe;
  select array(select o.id from public.organizations o left join podiverzum_design.organizations d on d.id=o.id
    where d.id is null or (d.slug=o.slug and (d.name,d.org_type,d.is_internal,d.country,d.ticker) is distinct from (o.name,o.org_type,o.is_podcast_internal,o.country,o.ticker))
    order by (d.id is null) desc,o.updated_at,o.id limit 60) into v_org;
  v_times:=v_times||jsonb_build_object('changes',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  v_new:=v_ep||v_pe||v_org||v_sh;
  insert into podiverzum_design.catalog as cur(id,kind,visibility,indexable,version,created_at,changed_at)
  select id,'episode','private',false,1,created_at,updated_at from public.episodes where id=any(v_ep)
  union all select id,'person','private',false,1,created_at,updated_at from public.people where id=any(v_pe)
  union all select id,'organization','private',false,1,created_at,updated_at from public.organizations where id=any(v_org)
  union all select id,'show','private',false,1,created_at,updated_at from public.podcasts where id=any(v_sh)
  on conflict(id) do update set changed_at=excluded.changed_at,version=cur.version+1 where cur.kind=excluded.kind and cur.changed_at<excluded.changed_at;
INSERT INTO podiverzum_design.episodes
(id,show_id,slug,title,published_at,detected_language,duration_seconds,duration_source,
 is_placeholder,status,source_changed_at)
SELECT e.id,e.podcast_id,e.slug,e.title,e.published_at,e.detected_language,
 CASE WHEN e.duration_seconds>0 THEN e.duration_seconds END,
 CASE WHEN e.duration_seconds>0 THEN 'legacy.episodes.duration_seconds' END,
 e.is_prefetch_placeholder,CASE WHEN e.is_prefetch_placeholder THEN 'placeholder' ELSE 'imported' END,e.updated_at
FROM (SELECT ep.* FROM (SELECT * FROM public.episodes WHERE id=ANY(v_ep)) ep JOIN (SELECT p.* FROM public.podcasts p
  WHERE p.language_decision IS DISTINCT FROM 'reject_foreign'
    AND NOT EXISTS (SELECT 1 FROM public.podcast_feed_blocklist b WHERE b.rss_url_key=p.rss_url_norm OR b.rss_url_key=p.rss_url)) eligible ON eligible.id=ep.podcast_id) e
JOIN podiverzum_design.shows s ON s.id=e.podcast_id
JOIN podiverzum_design.catalog c ON c.id=e.id AND c.kind='episode'
WHERE true
ON CONFLICT(id) DO UPDATE SET title=excluded.title,published_at=excluded.published_at,detected_language=excluded.detected_language,duration_seconds=excluded.duration_seconds,duration_source=excluded.duration_source,is_placeholder=excluded.is_placeholder,status=excluded.status,source_changed_at=excluded.source_changed_at
where episodes.slug=excluded.slug and episodes.show_id=excluded.show_id and (episodes.source_changed_at is null or episodes.source_changed_at<excluded.source_changed_at);
INSERT INTO podiverzum_design.people (
  id, name, slug, identity_state, identity_key, disambiguation, birth_date, death_date, occupation, editorial_priority, editorial_notes, persona, public_state, manual_approval, ambiguous, historical
)
SELECT
  p.id AS id,
  p.name AS name,
  p.slug AS slug,
  p.identity_status AS identity_state,
  p.canonical_identity_key AS identity_key,
  p.disambiguation_label AS disambiguation,
  p.date_of_birth AS birth_date,
  p.date_of_death AS death_date,
  array_to_string(p.occupation_labels, ', ') AS occupation,
  p.editorial_priority_level AS editorial_priority,
  p.editorial_notes AS editorial_notes,
  p.persona AS persona,
  p.activation_status AS public_state,
  p.manual_approved AS manual_approval,
  p.identity_ambiguous AS ambiguous,
  p.is_historical AS historical
FROM (SELECT * FROM public.people WHERE id=ANY(v_pe)) p
JOIN podiverzum_design.catalog c ON c.id=p.id AND c.kind='person'
WHERE true
on conflict(id) do update set name=excluded.name,identity_state=excluded.identity_state,identity_key=excluded.identity_key,disambiguation=excluded.disambiguation,public_state=excluded.public_state,manual_approval=excluded.manual_approval,ambiguous=excluded.ambiguous where people.slug=excluded.slug;
INSERT INTO podiverzum_design.organizations (
  id, name, slug, org_type, ticker, country, sector, headquarters, founded, orientation, political_color, editorial_priority, editorial_notes, quality_hold, hold_reason, is_internal
)
SELECT
  o.id AS id,
  o.name AS name,
  o.slug AS slug,
  o.org_type AS org_type,
  o.ticker AS ticker,
  o.country AS country,
  o.sector AS sector,
  o.headquarters AS headquarters,
  to_char(o.founded, 'YYYY-MM-DD') AS founded,
  o.political_orientation AS orientation,
  o.political_color AS political_color,
  o.editorial_priority_level AS editorial_priority,
  o.editorial_notes AS editorial_notes,
  (o.quality_hold_at IS NOT NULL AND (o.quality_hold_released_at IS NULL OR o.quality_hold_at > o.quality_hold_released_at)) AS quality_hold,
  o.quality_hold_reason AS hold_reason,
  o.is_podcast_internal AS is_internal
FROM (select * from public.organizations where id=any(v_org)) o
JOIN podiverzum_design.catalog c ON c.id=o.id AND c.kind='organization'
WHERE true
on conflict(id) do update set name=excluded.name,org_type=excluded.org_type,ticker=excluded.ticker,country=excluded.country,is_internal=excluded.is_internal,quality_hold=excluded.quality_hold,hold_reason=excluded.hold_reason where organizations.slug=excluded.slug;
if cardinality(v_ep)>0 then
with items as (
 SELECT e.id,e.podcast_id,CASE WHEN e.guid !~* v_bad THEN e.guid END AS guid,CASE WHEN e.episode_url !~* v_bad THEN e.episode_url END AS episode_url,e.created_at,e.updated_at,e.detected_language,
        e.is_prefetch_placeholder,
        (select count(*) from public.episodes ee where ee.podcast_id=e.podcast_id and ee.guid=e.guid and ee.guid COLLATE "C"=e.guid COLLATE "C") AS copies
 FROM (SELECT * FROM public.episodes WHERE id=ANY(v_ep)) e JOIN podiverzum_design.episodes de ON de.id=e.id AND de.show_id=e.podcast_id
)
INSERT INTO podiverzum_design.sources
  (id,provider,resource_kind,scope_key,source_key,original_id,id_kind,parent_id,canonical_url,first_seen,last_seen,status,language)
SELECT md5('sources:rss:item:'||id)::uuid,'rss','item',podcast_id::text,
       CASE WHEN nullif(btrim(guid),'') IS NULL THEN 'unkeyed:'||id
            WHEN copies>1 THEN 'duplicate:'||id
            WHEN octet_length(guid)>1024 THEN 'long:'||id ELSE 'guid:'||guid END,
       guid,CASE WHEN nullif(btrim(guid),'') IS NULL THEN 'missing_guid'
                 WHEN copies>1 THEN 'duplicate_guid' ELSE 'guid' END,
       md5('sources:rss:feed:'||podcast_id)::uuid,episode_url,created_at,updated_at,
       CASE WHEN is_prefetch_placeholder THEN 'placeholder' ELSE 'catalog_snapshot' END,detected_language
FROM items
ON CONFLICT DO NOTHING;
with items as (
 SELECT e.id,e.published_at,e.title,e.description,CASE WHEN e.episode_url !~* v_bad THEN e.episode_url END AS episode_url,e.detected_language,e.duration_seconds,e.updated_at,
        jsonb_build_object('apple_url',CASE WHEN e.apple_url !~* v_bad THEN e.apple_url END,'spotify_url',CASE WHEN e.spotify_url !~* v_bad THEN e.spotify_url END,
          'youtube_url',CASE WHEN e.youtube_url !~* v_bad THEN e.youtube_url END,'youtube_video_id',e.youtube_video_id,
          'youtube_pairing_status',e.youtube_pairing_status,'youtube_paired_at',e.youtube_paired_at,
          'youtube_match_score',e.youtube_match_score,'audio_probe_attempted_at',e.audio_probe_attempted_at,
          'audio_repaired_at',e.audio_repaired_at,'audio_repaired_source',e.audio_repaired_source,
          'duration_seconds',e.duration_seconds) AS payload
 FROM (SELECT * FROM public.episodes WHERE id=ANY(v_ep)) e JOIN podiverzum_design.episodes de ON de.id=e.id AND de.show_id=e.podcast_id
)
INSERT INTO podiverzum_design.source_versions
  (id,source_id,revision_no,fetched_at,fingerprint,source_url,title,description,published_at,language,duration_ms,raw_payload,parser_version)
SELECT md5('source_versions:rss:item:'||id)::uuid,md5('sources:rss:item:'||id)::uuid,1,updated_at,
       md5(jsonb_build_array(episode_url,title,description,published_at,detected_language,payload)::text),
       episode_url,title,description,published_at,detected_language,
       CASE WHEN duration_seconds>0 THEN duration_seconds::bigint*1000 END,payload,'episodes:snapshot:v1'
FROM items
ON CONFLICT DO NOTHING;
end if;
WITH assets AS (
 SELECT p.id,md5('source_versions:rss:feed:'||p.id)::uuid AS version_id,
        'cover'::text AS kind,'image_url'::text AS slot,p.image_url AS url,
        NULL::bigint AS duration_ms,NULL::text AS health,NULL::timestamptz AS checked_at,
        NULL::text AS override_mode,NULL::uuid AS replaced_by
 FROM public.podcasts p JOIN podiverzum_design.shows sh ON sh.id=p.id
 WHERE p.image_url IS NOT NULL AND p.id=any(v_sh)
 UNION ALL
 SELECT e.id,md5('source_versions:rss:item:'||e.id)::uuid,a.kind,a.slot,a.url,
        CASE WHEN a.slot='audio_url' AND e.duration_seconds>0 THEN e.duration_seconds::bigint*1000 END,
        CASE WHEN a.slot='audio_url' THEN e.audio_health_status END,
        CASE WHEN a.slot='audio_url' THEN e.audio_health_checked_at END,
        CASE WHEN a.slot='audio_url' THEN e.audio_manual_override END,
        CASE WHEN a.slot='audio_repaired_from' AND e.audio_url IS NOT NULL THEN md5('media:audio_url:'||e.id)::uuid END
 FROM (SELECT * FROM public.episodes WHERE id=ANY(v_ep)) e JOIN podiverzum_design.episodes de ON de.id=e.id AND de.show_id=e.podcast_id
 CROSS JOIN LATERAL (VALUES ('audio','audio_url',e.audio_url),('cover','image_url',e.image_url),
                            ('previous_audio','audio_repaired_from',e.audio_repaired_from)) AS a(kind,slot,url)
 WHERE a.url IS NOT NULL
)
INSERT INTO podiverzum_design.media
  (id,item_id,version_id,asset_kind,asset_key,url,duration_ms,health,checked_at,override_mode,replaced_by)
SELECT md5('media:'||slot||':'||id)::uuid,id,version_id,kind,slot,CASE WHEN url !~* v_bad THEN url END,duration_ms,health,checked_at,override_mode,replaced_by
FROM assets WHERE id=ANY(v_ep||v_sh)
on conflict(id) do update set url=excluded.url,duration_ms=excluded.duration_ms,health=excluded.health,checked_at=excluded.checked_at
where media.item_id=excluded.item_id and media.asset_key=excluded.asset_key and media.override_mode is null and excluded.override_mode is null and excluded.url is not null;
  v_times:=v_times||jsonb_build_object('entities',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  -- Keep RSS decisions private and require a unique episode key. Revoke stale primary links for earlier members of a newly duplicated GUID group.
  if cardinality(v_new)>0 then
  with batch as (
    select p.id,'feed' as k,p.created_at, p.is_hungarian AND p.language_decision='accept_hungarian' and p.rss_status='active' and nullif(btrim(p.rss_url),'') is not null and p.rss_url !~* v_bad as ok
    from public.podcasts p where p.id=any(v_sh)
    union all
    select e.id,'item',e.created_at,p.is_hungarian and p.language_decision='accept_hungarian' and p.rss_status='active' and nullif(btrim(p.rss_url),'') is not null and p.rss_url !~* v_bad and not e.is_prefetch_placeholder and s.id_kind='guid' and s.original_id=e.guid
    from public.episodes e join public.podcasts p on p.id=e.podcast_id join podiverzum_design.sources s on s.id=md5('sources:rss:item:'||e.id)::uuid where e.id=any(v_ep)
  )
  insert into podiverzum_design.source_links (id,item_id,source_id,channel,purpose,is_primary,match_method,manual_lock,valid_from)
  select md5('source_links:rss:'||k||':'||id)::uuid,id,md5('sources:rss:'||k||':'||id)::uuid,'rss',k,ok is true,'legacy_catalog',false,created_at from batch where true on conflict do nothing;
  v_times:=v_times||jsonb_build_object('rss_batch',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  -- Match the podcast/GUID index first. Keep exact byte equality for both GUID checks.
  with dup as (
    select distinct other.id from public.episodes fresh join public.episodes other on other.podcast_id=fresh.podcast_id and other.guid=fresh.guid and other.guid collate "C"=fresh.guid collate "C" and other.id<>fresh.id where fresh.id=any(v_ep)
  )
  update podiverzum_design.source_links l set is_primary=false
    from dup where l.id=md5('source_links:rss:item:'||dup.id)::uuid and l.is_primary and not l.manual_lock and l.match_method='legacy_catalog';
  v_times:=v_times||jsonb_build_object('rss_dup',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  insert into podiverzum_design.decisions(id,link_id,question,outcome,reason,actor,policy_version,reopen_on_change,locked,made_at)
  select md5('decisions:match:'||l.id)::uuid,l.id,'match',case when l.is_primary then 'accepted' else 'needs_review' end,
  case when l.is_primary then 'existing_active_feed' when s.id_kind in ('duplicate_guid','missing_guid') then s.id_kind else 'unverified_feed_or_item' end,'migration','rss_snapshot_v1',true,false,l.valid_from
  from podiverzum_design.source_links l join podiverzum_design.sources s on s.id=l.source_id
  where l.channel='rss' and l.match_method='legacy_catalog' and l.id=any(array(select md5('source_links:rss:item:'||z)::uuid from unnest(v_ep) z union all select md5('source_links:rss:feed:'||z)::uuid from unnest(v_sh) z))
    and not exists(select from podiverzum_design.decisions d where d.link_id=l.id and d.question='match' and d.closed_at is null)
  on conflict do nothing;
  v_times:=v_times||jsonb_build_object('rss_matches',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  -- Suspend invalidated feeds without authorizing any stale links again.
  if cardinality(v_sh)>0 then
    with suspended as materialized (
      select p.id from public.podcasts p where p.id=any(v_sh)
      and (p.rss_status is distinct from 'active' or p.language_decision is distinct from 'accept_hungarian' or p.is_hungarian is not true)
    ), affected as (
      select id from suspended
      union all
      select ep.id from podiverzum_design.episodes ep join suspended p on p.id=ep.show_id
    )
    update podiverzum_design.source_links l set is_primary=false
    from affected a where l.item_id=a.id and l.channel='rss' and l.match_method='legacy_catalog' and l.is_primary and not l.manual_lock;
  end if;
  v_times:=v_times||jsonb_build_object('rss_suspend',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  -- New URLs only. Keep prior redirects and reserve aliases for the resolver.
  with paths as (
  select s.id,'/podcast/'||s.slug as path from podiverzum_design.shows s where s.id=any(v_sh) and not exists(select from public.podcast_canonical_mappings m where m.alias_podcast_id=s.id and m.status='active')
  union all select e.id,'/podcast/'||s.slug||'/'||e.slug from podiverzum_design.episodes e join podiverzum_design.shows s on s.id=e.show_id where e.id=any(v_ep) and not exists(select from public.episode_canonical_mappings m where m.alias_episode_id=e.id and m.status='active')
  union all select p.id,'/szemelyek/'||p.slug from podiverzum_design.people p where p.id=any(v_pe) and public.resolve_person_redirect_v1(p.slug) is null
  union all select o.id,'/ceg/'||o.slug from podiverzum_design.organizations o where o.id=any(v_org) and public.resolve_org_redirect_v1(o.slug) is null)
  insert into podiverzum_design.routes(id,path,item_id,route_type,match_method,status_code,since)
  select md5('routes:catalog:'||x.id)::uuid,x.path,x.id,'canonical','router:v1',200,c.created_at from paths x join podiverzum_design.catalog c on c.id=x.id
  where x.path !~ '[?#]|/$' and c.retired_at is null on conflict do nothing;
  v_times:=v_times||jsonb_build_object('links',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  -- Inactive search entries only, no new model calls.
  with units as (
  select md5('search_units:episodes:'||e.id)::uuid as uid,e.id,'episode_lexical' typ,coalesce(nullif(btrim(e.detected_language),''),'und') lang,e.search_text,e.search_tsv,'episodes.search_tsv' recipe,e.updated_at
  from public.episodes e where e.id=any(v_ep)
  union all select md5('search_units:podcasts:'||p.id)::uuid,p.id,'show_lexical',coalesce(nullif(btrim(p.detected_language),''),nullif(btrim(p.language),''),'und'),p.search_text,p.search_tsv,'podcasts.search_tsv',p.updated_at
  from public.podcasts p where p.id=any(v_sh))
  insert into podiverzum_design.search_units as u(id,item_id,unit_type,part_no,lang,search_text,lexemes,input_hash,recipe,indexed_at,active)
  select uid,id,typ,0,lang,search_text,search_tsv,md5(jsonb_build_array(search_text,search_tsv::text)::text),recipe,updated_at,false from units
  where search_text is not null or search_tsv is not null or exists(select from podiverzum_design.search_units prior where prior.id=units.uid)
  on conflict(id) do update set search_text=excluded.search_text,lexemes=excluded.lexemes,input_hash=excluded.input_hash,indexed_at=excluded.indexed_at,lang=excluded.lang
  where u.item_id=excluded.item_id and not u.active and u.recipe=excluded.recipe and u.indexed_at<=excluded.indexed_at and (u.input_hash,u.lang) is distinct from (excluded.input_hash,excluded.lang);
  end if;
  v_times:=v_times||jsonb_build_object('text',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  select array(select v.episode_id from public.episode_embeddings v join podiverzum_design.episodes d on d.id=v.episode_id and d.show_id=v.podcast_id
      left join podiverzum_design.embeddings b on b.id=md5('episode_embeddings:'||v.episode_id)::uuid
      join public.podcasts sh on sh.id=d.show_id where sh.language_decision is distinct from 'reject_foreign' and not exists(select from podiverzum_design.exclusions ex where ex.key_kind='rss_url_key' and ex.match_key in (sh.rss_url_norm,sh.rss_url)) and v.embedding is not null and (b.id is null or (not b.usable and b.created_at<v.updated_at and b.input_hash<>v.content_hash and b.model=v.model))
      order by v.updated_at,v.episode_id limit 100) into v_vec;
  v_times:=v_times||jsonb_build_object('select_vectors',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  if cardinality(v_vec)>0 then
    insert into podiverzum_design.search_units as u(id,item_id,unit_type,part_no,lang,input_hash,recipe,indexed_at,active)
    select md5('search_units:episode_embeddings:'||v.episode_id)::uuid,v.episode_id,'episode_embedding',0,coalesce(nullif(btrim(d.detected_language),''),'und'),v.content_hash,'episode_embeddings',v.updated_at,false
    from public.episode_embeddings v join podiverzum_design.episodes d on d.id=v.episode_id where v.episode_id=any(v_vec)
    on conflict(id) do update set input_hash=excluded.input_hash,indexed_at=excluded.indexed_at where u.item_id=excluded.item_id and u.unit_type=excluded.unit_type and not u.active and u.indexed_at<=excluded.indexed_at;
    insert into podiverzum_design.embeddings as b(id,unit_id,model,task,input_hash,embedding,created_at,usable)
    select md5('episode_embeddings:'||v.episode_id)::uuid,u.id,v.model,'episode_search',v.content_hash,v.embedding,v.updated_at,false
    from public.episode_embeddings v join podiverzum_design.search_units u on u.id=md5('search_units:episode_embeddings:'||v.episode_id)::uuid and u.item_id=v.episode_id and u.input_hash=v.content_hash
    where v.episode_id=any(v_vec) and not u.active
    on conflict(id) do update set input_hash=excluded.input_hash,embedding=excluded.embedding,created_at=excluded.created_at
    where b.unit_id=excluded.unit_id and not b.usable and b.created_at<excluded.created_at and b.model=excluded.model;
  end if;
  v_times:=v_times||jsonb_build_object('vectors',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  -- Never replace manual or locked identity decisions. Preserve the prior version.
with src as materialized (
select md5('person_pair_dispositions:'||d.person_id||':'||d.episode_id)::uuid as rid, d.*,
case d.disposition when 'decided_accepted' then 'accepted' when 'decided_rejected' then 'rejected' when 'resolved_show_host' then 'blocked' when 'resolved_feed_credit_not_episode' then 'blocked' when 'resolved_production_credit' then 'blocked' else 'needs_review' end as new_outcome
from public.person_pair_dispositions d join podiverzum_design.episodes e on e.id=d.episode_id join podiverzum_design.people p on p.id=d.person_id
where d.updated_at >= now()-interval '3 hours' and d.decided_by in ('deterministic:pair-disposition-v5','deterministic:show_host_rule')
)
insert into podiverzum_design.relations(id,subject_id,object_id,role,scope_key)
select rid,episode_id,person_id,'*','global' from src where true on conflict do nothing;
with src as materialized (
select md5('person_pair_dispositions:'||d.person_id||':'||d.episode_id)::uuid as rid, d.*,
case d.disposition when 'decided_accepted' then 'accepted' when 'decided_rejected' then 'rejected' when 'resolved_show_host' then 'blocked' when 'resolved_feed_credit_not_episode' then 'blocked' when 'resolved_production_credit' then 'blocked' else 'needs_review' end as new_outcome
from public.person_pair_dispositions d join podiverzum_design.episodes e on e.id=d.episode_id join podiverzum_design.people p on p.id=d.person_id
where d.updated_at >= now()-interval '3 hours' and d.decided_by in ('deterministic:pair-disposition-v5','deterministic:show_host_rule')
), diff as materialized (
select s.*,dc.id as old_id,dc.locked as old_lock,dc.actor as old_actor,dc.made_at as old_time, dc.outcome old_outcome
from src s join podiverzum_design.relations r on r.id=s.rid and r.subject_id=s.episode_id and r.object_id=s.person_id and r.role='*' and r.scope_key='global'
left join podiverzum_design.decisions dc on dc.relation_id=s.rid and dc.question='publication' and dc.closed_at is null
where dc.id is null or (dc.outcome,dc.detail->>'disposition',dc.reason,dc.actor,dc.source_hash,dc.detail->'detail',dc.policy_version,dc.reopen_on_change) is distinct from (s.new_outcome,s.disposition,s.reason_code,s.decided_by,s.source_fingerprint,s.detail,s.policy_version,s.reopen_on_source_change)
), closed as (
update podiverzum_design.decisions d set closed_at=diff.updated_at
from diff where d.id=diff.old_id and d.closed_at is null and d.locked is false and d.actor='deterministic:pair-disposition-v5'
and diff.old_time<diff.updated_at and diff.old_actor=d.actor and d.outcome=diff.old_outcome
returning d.id
), written as (
insert into podiverzum_design.decisions(id,relation_id,question,outcome,reason,actor,policy_version,source_hash,reopen_on_change,locked,made_at,detail,previous_id)
select case when x.old_id is null then md5('person_pair_dispositions:publication:'||x.person_id||':'||x.episode_id)::uuid
else md5('rehearsal:v3:publication:'||x.rid||':'||x.old_id||':'||extract(epoch from x.updated_at)::text)::uuid end,
x.rid,'publication',x.new_outcome,x.reason_code,x.decided_by,x.policy_version,x.source_fingerprint,x.reopen_on_source_change,
(not x.reopen_on_source_change or x.decided_by like 'manual:%'),x.updated_at,
jsonb_build_object('disposition',x.disposition,'created_at',x.created_at at time zone 'UTC','detail',x.detail),x.old_id
from diff x left join closed c on c.id=x.old_id where x.old_id is null or c.id is not null returning previous_id
)
select count(*) into v_pairs from written;
  v_times:=v_times||jsonb_build_object('pairs',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  -- Count exceptions that require an explicit routing, exclusion or ownership decision.
  select count(*) into v_review from (
    select s.id from podiverzum_design.shows s left join public.podcasts p on p.id=s.id left join podiverzum_design.sources f on f.id=md5('sources:rss:feed:'||s.id)::uuid
    where p.id is null or p.language_decision='reject_foreign' or p.slug<>s.slug or p.rss_url is distinct from f.canonical_url
    or exists(select from podiverzum_design.exclusions b where b.key_kind='rss_url_key' and b.match_key in (p.rss_url_norm,p.rss_url))
    union all
    select s.id from podiverzum_design.episodes s left join public.episodes e on e.id=s.id where e.id is null or e.podcast_id<>s.show_id or e.slug<>s.slug
    union all
    select s.id from podiverzum_design.people s left join public.people e on e.id=s.id where e.id is null or e.slug<>s.slug
    union all
    select s.id from podiverzum_design.organizations s left join public.organizations e on e.id=s.id where e.id is null or e.slug<>s.slug
  ) t;
  v_times:=v_times||jsonb_build_object('checks',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  v_note:=jsonb_build_object('shows',cardinality(v_sh),'episodes',cardinality(v_ep),'people',cardinality(v_pe),'organizations',cardinality(v_org),'vectors',cardinality(v_vec),'decisions',v_pairs,'review',v_review,
   'at_limit',cardinality(v_sh)>=100 or cardinality(v_ep)>=120 or cardinality(v_pe)>=60 or cardinality(v_org)>=60 or cardinality(v_vec)>=100,'elapsed_ms',round(extract(epoch from (clock_timestamp()-v_started))*1000));
  insert into podiverzum_design.runs(id,run_type,version_tag,state,started_at,finished_at,summary)
  values(gen_random_uuid(),'shadow_catalog_v4','v4',case when v_review>0 then 'review' else 'completed' end,v_started,clock_timestamp(),v_note||jsonb_build_object('trigger','cron','timings',v_times));


end;
$sync$;commit;$catalog$) INTO target;
  IF target IS DISTINCT FROM 326 THEN
    RAISE EXCEPTION 'Unexpected catalog schedule id, refusing a second writer';
  END IF;
END;
$upgrade$;
