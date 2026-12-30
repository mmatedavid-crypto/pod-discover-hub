-- Recent confirmed videos, Spotify episode metadata and complete channel/show inventories.
-- Counts only. A changed or blocked legacy source is retained for explicit review.
with recent as (
  select 'video' kind,y.id,y.episode_id item_id,md5('sources:youtube:video:'||y.youtube_video_id)::uuid sid
  from public.episode_youtube_links y join podiverzum_design.episodes e on e.id=y.episode_id and e.show_id=y.podcast_id
  where y.status='confirmed' and y.updated_at>=now()-interval '6 hours'
  union all
  select 'episode',m.id,m.episode_id,md5('sources:spotify:episode:'||m.spotify_episode_id)::uuid
  from public.episode_spotify_meta m join podiverzum_design.episodes e on e.id=m.episode_id and e.show_id=m.podcast_id
  where m.updated_at>=now()-interval '6 hours'
  union all
  select 'channel',c.id,c.podcast_id,md5('sources:youtube:channel:'||c.youtube_channel_id)::uuid
  from public.podcast_youtube_candidates c join podiverzum_design.shows sh on sh.id=c.podcast_id
  union all
  select 'show',md5('source_links:spotify:show:'||p.id)::uuid,p.id,md5('sources:spotify:show:'||p.spotify_id)::uuid
  from public.podcasts p join podiverzum_design.shows sh on sh.id=p.id where nullif(btrim(p.spotify_id),'') is not null
)
select r.kind,count(*) expected,count(*)filter(where l.id is null) missing,
  count(*)filter(where l.id is not null and (l.item_id,l.source_id) is distinct from (r.item_id,r.sid)) remapped,
  count(*)filter(where l.id is not null and (d.id is null or d.locked<>l.manual_lock or l.is_primary<>(d.outcome='accepted'))) inconsistent,
  count(*)filter(where d.policy_version='platform_shadow_v1') new_links,
  count(*)filter(where d.policy_version='platform_shadow_v1' and not exists(
    select from podiverzum_design.evidence ev join podiverzum_design.source_versions v on v.id=ev.version_id
    where ev.decision_id=d.id and ev.item_id=r.item_id and v.source_id=r.sid)) missing_provenance
from recent r left join podiverzum_design.source_links l on l.id=r.id
left join podiverzum_design.decisions d on d.link_id=l.id and d.question='match' and d.closed_at is null
group by r.kind order by r.kind;
