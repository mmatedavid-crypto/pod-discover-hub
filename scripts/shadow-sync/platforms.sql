-- Private platform provenance. Only insert new source links. Existing decisions, manual
-- locks and older revisions are immutable here. Raw URLs and validation JSON are excluded.
declare
  pl_slice int := v_slot % 128;
  pl_keys uuid[] := nullif(current_setting('podcheck.platform_ids',true),'')::uuid[];
  pl_lo uuid := (lpad(to_hex(pl_slice*2),2,'0')||repeat('0',30))::uuid;
  pl_hi uuid := (lpad(to_hex(pl_slice*2+1),2,'0')||repeat('f',30))::uuid;
  pl_seen int := 0; pl_yt int := 0; pl_sp int := 0; pl_review int := 0;
  pl record; pl_sid uuid; pl_vid uuid; pl_did uuid; pl_fp text; pl_url text;
  pl_outcome text; pl_primary boolean; pl_method text; pl_bad text :=
    '(://[^/?#[:space:]]+@|[?&#](access_token|api[_-]?key|auth|authorization|bearer|credential|key|pass(word)?|secret|sig(nature)?|token|x-amz-(credential|signature|security-token)|x-goog-(credential|signature))=)';
begin
  -- The updated_at index for YouTube only covers confirmed rows. Also rotate
  -- through the PK space to find late candidates/rejections without a table scan.
  for pl in
    with yt as materialized (
      select k as id from unnest(pl_keys) t(k) where not exists(select from podiverzum_design.source_links l where l.id=t.k)
      union
      select y.id from public.episode_youtube_links y where pl_keys is null and y.id between pl_lo and pl_hi
        and not exists(select from podiverzum_design.source_links l where l.id=y.id)
      union
      select y.id from public.episode_youtube_links y where pl_keys is null and y.status='confirmed'
        and y.updated_at>=now()-interval '6 hours' and not exists(select from podiverzum_design.source_links l where l.id=y.id)
      union
      select y.id from public.episodes e cross join lateral (
        select id from public.episode_youtube_links x where x.episode_id=e.id offset 0
      ) y where pl_keys is null and e.created_at>=now()-interval '1 day'
        and not exists(select from podiverzum_design.source_links l where l.id=y.id)
    ), sp as materialized (
      select m.id from public.episode_spotify_meta m where pl_keys is null and m.id between pl_lo and pl_hi
        and not exists(select from podiverzum_design.source_links l where l.id=m.id)
      union
      select m.id from public.episode_spotify_meta m where pl_keys is null and m.updated_at>=now()-interval '6 hours'
        and not exists(select from podiverzum_design.source_links l where l.id=m.id)
    ), eligible as materialized (
      select p.id,p.spotify_id,p.spotify_match_status,p.youtube_channel_id,p.youtube_pairing_status,
        (p.is_hungarian and p.language_decision='accept_hungarian' and p.rss_status='active'
          and sh.manual_lock is not true) is true as ok
      from public.podcasts p join podiverzum_design.shows sh on sh.id=p.id
      where p.language_decision is distinct from 'reject_foreign'
        and not exists(select from podiverzum_design.exclusions x where x.key_kind='rss_url_key' and x.match_key in(p.rss_url_norm,p.rss_url))
        and not exists(select from public.podcast_feed_blocklist b where b.rss_url_key in(p.rss_url_norm,p.rss_url))
    ), pending as (
      select y.id,y.episode_id item_id,'youtube' provider,'video' kind,y.youtube_video_id k,
        y.created_at, y.updated_at fetched, y.found_by method,y.match_score score,y.status,
        (y.found_by in ('manual','human') or y.validated_by in ('manual','human')) is true locked,
        p.ok and y.status='confirmed' and e.youtube_pairing_status='paired' and e.youtube_video_id=y.youtube_video_id
          and e.youtube_url='https://www.youtube.com/watch?v='||y.youtube_video_id and not e.is_prefetch_placeholder and not de.is_placeholder
          and not exists(select from public.episode_youtube_links a where a.episode_id=y.episode_id and a.status='confirmed' and a.id<>y.id) ok,
        y.youtube_title title,y.youtube_description descr,y.youtube_published_at pub,y.youtube_duration_seconds::bigint*1000 ms,
        case when y.youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$' then y.youtube_channel_id end channel_id,
        null::text thumb, null::text lang, null::boolean explicit_flag,
        jsonb_build_object('view_count',y.youtube_view_count,'caption_available',y.youtube_caption_available,
          'caption_checked_at',y.youtube_caption_checked_at,'metadata_refreshed_at',y.metadata_refreshed_at) facts,
        'episode_youtube_links:'||y.id ref
      from yt join public.episode_youtube_links y on y.id=yt.id
      join eligible p on p.id=y.podcast_id
      join public.episodes e on e.id=y.episode_id and e.podcast_id=y.podcast_id
      join podiverzum_design.episodes de on de.id=e.id and de.show_id=p.id
      union all
      select m.id,m.episode_id,'spotify','episode',m.spotify_episode_id,m.created_at,coalesce(m.last_synced_at,m.updated_at),
        m.match_method,m.match_confidence,'metadata',(m.match_method in ('manual','human')) is true,
        p.ok and p.spotify_match_status='matched' and m.match_confidence>=0.8 and not e.is_prefetch_placeholder and not de.is_placeholder
          and substring(e.spotify_url from '^https://open[.]spotify[.]com/(?:intl-[A-Za-z]{2}/)?episode/([A-Za-z0-9]{22})(?:[/?#]|$)')=m.spotify_episode_id
          and exists(select from podiverzum_design.source_links l where l.id=md5('source_links:spotify:show:'||p.id)::uuid
            and l.item_id=p.id and l.source_id=md5('sources:spotify:show:'||p.spotify_id)::uuid and l.is_primary and l.valid_to is null),
        null,m.spotify_description,null,m.duration_ms,null,null,m.spotify_language,m.spotify_explicit,
        jsonb_build_object('release_date',m.release_date,'is_playable',m.is_playable),'episode_spotify_meta:'||m.id
      from sp join public.episode_spotify_meta m on m.id=sp.id join eligible p on p.id=m.podcast_id
      join public.episodes e on e.id=m.episode_id and e.podcast_id=m.podcast_id
      join podiverzum_design.episodes de on de.id=e.id and de.show_id=p.id
      union all
      select c.id,p.id,'youtube','channel',c.youtube_channel_id,c.created_at,c.updated_at,c.found_by,c.match_score,c.status,
        (c.found_by in ('manual','human') or c.validated_by in ('manual','human')) is true,
        p.ok and c.status='confirmed' and p.youtube_pairing_status='paired' and p.youtube_channel_id=c.youtube_channel_id
          and not exists(select from public.podcast_youtube_candidates a where a.podcast_id=c.podcast_id and a.status='confirmed' and a.id<>c.id),
        c.channel_title,c.channel_description,null,null,null,
        case when c.channel_thumbnail_url ~ '^https://[a-z0-9.-]+/[a-zA-Z0-9._~=/+-]*$' then c.channel_thumbnail_url end,
        null,null,jsonb_build_object('subscriber_count',c.subscriber_count,'video_count',c.video_count),'podcast_youtube_candidates:'||c.id
      from public.podcast_youtube_candidates c join eligible p on p.id=c.podcast_id
      where pl_keys is null and not exists(select from podiverzum_design.source_links l where l.id=c.id)
      union all
      select md5('source_links:spotify:show:'||p.id)::uuid,p.id,'spotify','show',p.spotify_id,p.created_at,
        coalesce(p.spotify_last_synced_at,p.updated_at),p.spotify_match_method,p.spotify_match_confidence,p.spotify_match_status,
        (p.spotify_match_method in ('manual','human')) is true,
        a.ok and p.spotify_match_status='matched'
          and substring(p.spotify_url from '^https://open[.]spotify[.]com/(?:intl-[A-Za-z]{2}/)?show/([A-Za-z0-9]{22})(?:[/?#]|$)')=p.spotify_id
          and not exists(select from public.podcasts other where other.id<>p.id and other.spotify_id=p.spotify_id),
        null,p.spotify_description,null,null,null,null,null,p.spotify_explicit,'{}'::jsonb,'podcasts:'||p.id
      from public.podcasts p join eligible a on a.id=p.id where pl_keys is null and nullif(btrim(p.spotify_id),'') is not null
        and not exists(select from podiverzum_design.source_links l where l.id=md5('source_links:spotify:show:'||p.id)::uuid)
    )
    select * from pending order by ok desc nulls last,fetched,id limit 500
  loop
    pl_seen := pl_seen + 1;
    if pl.k is null or pl.created_at is null or pl.fetched is null or pl.k !~ (case pl.kind
         when 'channel' then '^UC[A-Za-z0-9_-]{22}$' when 'video' then '^[A-Za-z0-9_-]{11}$' else '^[A-Za-z0-9]{22}$' end) then
      pl_review := pl_review+1; continue;
    end if;
    pl_sid := md5('sources:'||pl.provider||':'||pl.kind||':'||pl.k)::uuid;
    pl_did := md5('decisions:match:'||pl.id)::uuid;
    pl_url := case pl.kind when 'video' then 'https://www.youtube.com/watch?v='||pl.k
      when 'channel' then 'https://www.youtube.com/channel/'||pl.k else 'https://open.spotify.com/'||pl.kind||'/'||pl.k end;
    pl_method := case when pl.method ~ '^[A-Za-z0-9_.:-]{1,100}$' then pl.method end;
    if pl.title ~* pl_bad then pl.title := null; end if;
    if pl.descr ~* pl_bad then pl.descr := null; end if;
    if pl.lang !~ '^[A-Za-z_-]{1,20}$' then pl.lang := null; end if;
    pl_fp := md5((case pl.kind
      when 'video' then jsonb_build_array(pl.channel_id,pl.title,pl.descr,pl.pub at time zone 'UTC',pl.ms/1000)
      when 'channel' then jsonb_build_array(pl.title,pl.descr,pl.thumb)
      else jsonb_build_array(pl.k,pl.descr,pl.lang,pl.explicit_flag,pl.ms,pl.facts) end)::text);
    pl_vid := case pl.kind when 'show' then md5('source_versions:spotify:show:'||pl.item_id)::uuid
      when 'episode' then pl.id else md5('source_versions:youtube:'||pl.kind||':'||pl.k||':'||pl_fp)::uuid end;
    if exists(select from podiverzum_design.source_links l where l.source_id=pl_sid and l.item_id=pl.item_id
              and l.channel=pl.provider and l.purpose=pl.kind and l.valid_to is null)
      or exists(select from podiverzum_design.decisions d where d.id=pl_did) then
      pl_review := pl_review+1; continue;
    end if;
    -- A remapped Spotify ID must never acquire two live owners in the shadow catalog.
    pl_primary := pl.ok is true and (pl.provider<>'spotify' or not exists(
      select from podiverzum_design.source_links prior where prior.source_id=pl_sid
      and prior.item_id<>pl.item_id and prior.valid_to is null and prior.is_primary))
      and not exists(select from podiverzum_design.source_links l where l.item_id=pl.item_id
        and l.channel=pl.provider and l.purpose=pl.kind and l.is_primary and l.valid_to is null);
    pl_outcome := case when pl_primary then 'accepted' when pl.status='rejected' then 'rejected'
      when pl.status='candidate' then 'candidate' else 'needs_review' end;
    insert into podiverzum_design.sources(id,provider,resource_kind,scope_key,source_key,original_id,id_kind,canonical_url,first_seen,last_seen)
    values(pl_sid,pl.provider,pl.kind,'global',pl.k,pl.k,case pl.kind when 'show' then 'spotify_id'
       else pl.provider||'_'||pl.kind||'_id' end,pl_url,pl.created_at,pl.fetched) on conflict(id) do nothing;
    if not exists(select from podiverzum_design.sources s where s.id=pl_sid and s.provider=pl.provider
       and s.resource_kind=pl.kind and s.scope_key='global' and s.source_key=pl.k) then raise exception 'platform source mismatch'; end if;
    if not exists(select from podiverzum_design.source_versions v where v.id=pl_vid and v.source_id=pl_sid and v.fingerprint=pl_fp) then
      insert into podiverzum_design.source_versions(id,source_id,revision_no,fetched_at,fingerprint,source_url,
        title,description,published_at,duration_ms,language,explicit_flag,raw_payload,parser_version)
      values(pl_vid,pl_sid,(select coalesce(max(v.revision_no),0)+1 from podiverzum_design.source_versions v where v.source_id=pl_sid),
        pl.fetched,pl_fp,pl_url,pl.title,pl.descr,pl.pub,case when pl.ms>0 then pl.ms end,pl.lang,pl.explicit_flag,
        case pl.kind when 'video' then jsonb_build_object('channel_id',pl.channel_id,'duration_seconds',pl.ms/1000)
          when 'channel' then jsonb_build_object('thumbnail_url',pl.thumb) else pl.facts end,
        pl.provider||'_'||pl.kind||'_shadow:v1');
    end if;
    insert into podiverzum_design.source_links(id,item_id,source_id,channel,purpose,is_primary,match_method,confidence,manual_lock,valid_from)
    values(pl.id,pl.item_id,pl_sid,pl.provider,pl.kind,pl_primary,pl_method,pl.score,pl.locked,pl.created_at);
    insert into podiverzum_design.decisions(id,link_id,question,outcome,confidence,reason,actor,policy_version,reopen_on_change,locked,made_at,detail)
    values(pl_did,pl.id,'match',pl_outcome,pl.score,case when pl.status ~ '^[A-Za-z0-9_-]{1,40}$' then pl.status end,
      'migration', 'platform_shadow_v1',not pl.locked,pl.locked,pl.fetched,jsonb_build_object('match_method',pl_method));
    insert into podiverzum_design.evidence(id,item_id,decision_id,version_id,evidence_kind,source_ref,captured_at,data)
    values(md5('evidence:'||pl.provider||':'||pl.kind||':'||pl.id)::uuid,pl.item_id,pl_did,pl_vid,
      case when pl.kind='video' then 'youtube_link_snapshot' else pl.provider||'_'||pl.kind||'_snapshot' end,
      pl.ref,pl.fetched,pl.facts);
    if pl_outcome='needs_review' then pl_review := pl_review+1; end if;
    if pl.provider='youtube' then pl_yt := pl_yt+1; else pl_sp := pl_sp+1; end if;
  end loop;
  v_note := v_note || jsonb_build_object('platform_youtube',pl_yt,'platform_spotify',pl_sp,
    'platform_review',pl_review,'platform_at_limit',pl_seen=500 or coalesce(cardinality(pl_keys)>=360,false),'platform_slice',case when pl_keys is not null then -1 else pl_slice end);
end;
