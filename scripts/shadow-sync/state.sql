-- Owner-scoped reconciliation. No sessions, contact details, permission grants or event text.
-- All source observations use the same repeatable-read snapshot as the catalog guards.
DECLARE
  st_profiles int:=0; st_bad int:=0; st_states int:=0; st_skipped int:=0;
  st_hidden int:=0; st_events int:=0; st_event_bad int:=0;
  st_forbidden text:='(bearer[[:space:]]|password|secret|cookie|token[[:space:]"=:]|session[_-]?id|authorization|api[_-]?key|eyJ[a-z0-9_-]+[.])';
  st_owners uuid[];
  st_unsaved uuid[];
  st_follow_note text:='^\{"last_notified_at_utc": "[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?"\}$';
BEGIN
  IF (SELECT count(*) FROM (SELECT FROM public.profiles LIMIT 2001) p)>2000
    OR (SELECT count(*) FROM (SELECT FROM public.playback_progress LIMIT 10001) x)>10000
    OR (SELECT count(*) FROM (SELECT FROM public.user_episode_marks LIMIT 10001) x)>10000
    OR (SELECT count(*) FROM (SELECT FROM public.user_podcast_follows LIMIT 10001) x)>10000
    OR (SELECT count(*) FROM (SELECT FROM public.user_episode_interactions LIMIT 20001) x)>20000
    OR (SELECT count(*) FROM (SELECT FROM public.user_listen_history LIMIT 20001) x)>20000
  THEN
    v_note:=v_note||jsonb_build_object('state_at_limit',true,'blocked',true);
  ELSE
    st_owners:=ARRAY(SELECT p.user_id FROM public.profiles p
      WHERE coalesce(p.avatar_url,'') !~ '[?#@]'
        AND concat_ws(' ',p.avatar_url,p.username,p.display_name,p.archetype_slug,
           p.archetype_result::text,p.mood_preferences::text) !~* st_forbidden
        AND p.updated_at IS NOT NULL AND p.updated_at<=now());
    WITH src AS MATERIALIZED (
      SELECT p.user_id,p.display_name,p.taste_vec,p.updated_at,
        jsonb_build_object('avatar_url',p.avatar_url,'username',p.username,
          'archetype_slug',p.archetype_slug,'archetype_result',p.archetype_result,
          'mood_preferences',p.mood_preferences,'is_public_profile',p.is_public_profile,
          'email_notifications_enabled',p.email_notifications_enabled,
          'created_at_utc',p.created_at AT TIME ZONE 'UTC',
          'taste_vec_updated_at_utc',p.taste_vec_updated_at AT TIME ZONE 'UTC',
          'taste_signal_count',p.taste_signal_count) prefs
      FROM public.profiles p WHERE p.user_id=ANY(st_owners)
    ), diff AS MATERIALIZED (
      SELECT s.* FROM src s LEFT JOIN podiverzum_design.profiles p ON p.id=s.user_id
      WHERE p.id IS NULL OR (p.auth_user,p.display_name,p.preferences,p.updated_at,public.vector_send(p.taste_vector),p.vector_model)
        IS DISTINCT FROM (s.user_id,s.display_name,s.prefs,s.updated_at,public.vector_send(s.taste_vec),NULL::text)
    ), saved AS (
      INSERT INTO podiverzum_design.profiles AS cur(id,auth_user,display_name,preferences,taste_vector,updated_at)
      SELECT user_id,user_id,display_name,prefs,taste_vec,updated_at FROM diff s
      WHERE NOT EXISTS (SELECT FROM podiverzum_design.profiles t WHERE t.auth_user=s.user_id AND t.id<>s.user_id)
      ORDER BY updated_at,user_id LIMIT 100
      ON CONFLICT(id) DO UPDATE SET display_name=excluded.display_name,preferences=excluded.preferences,
        taste_vector=excluded.taste_vector,updated_at=excluded.updated_at
      WHERE cur.auth_user=excluded.auth_user AND cur.id=cur.auth_user AND cur.updated_at<excluded.updated_at
        AND cur.vector_model IS NULL AND (cur.preferences - ARRAY(SELECT jsonb_object_keys(excluded.preferences)))='{}'::jsonb
      RETURNING id
    )
    SELECT (SELECT count(*) FROM saved),ARRAY(SELECT d.user_id FROM diff d
      WHERE NOT EXISTS (SELECT FROM saved s WHERE s.id=d.user_id))
      INTO st_profiles,st_unsaved;
    st_bad:=cardinality(st_unsaved);
    st_bad:=st_bad+(SELECT count(*) FROM public.profiles p WHERE NOT (p.user_id=ANY(st_owners)))
      +(SELECT count(*) FROM podiverzum_design.profiles p WHERE NOT EXISTS(SELECT FROM public.profiles s WHERE s.user_id=p.auth_user));
    -- A skipped, conflicting or missing owner never authorizes a new related record.
    st_owners:=ARRAY(SELECT p.user_id FROM public.profiles p JOIN podiverzum_design.profiles t
      ON t.id=p.user_id AND t.auth_user=p.user_id AND t.updated_at=p.updated_at
      WHERE p.user_id=ANY(st_owners) AND p.user_id<>ALL(st_unsaved) AND t.vector_model IS NULL);

    -- Only a removed mark/follow is switched off. Rechecks use the source key, not a filtered JOIN.
    -- A playback flag means 'completed' and must never be treated as a removal marker.
    UPDATE podiverzum_design.user_state s SET flag=false,note=NULL
    WHERE s.profile_id=ANY(st_owners) AND s.flag IS TRUE AND s.position_sec IS NULL AND s.duration_sec IS NULL
      AND ((s.state_type IN ('mark:favorite','mark:listen_later') AND s.note IS NULL
          AND NOT EXISTS(SELECT FROM public.user_episode_marks m WHERE m.id=s.id))
        OR (s.state_type='follow' AND (s.note IS NULL OR s.note ~ st_follow_note)
          AND NOT EXISTS(SELECT FROM public.user_podcast_follows f WHERE f.id=s.id)));
    GET DIAGNOSTICS st_hidden=ROW_COUNT;

    WITH src AS MATERIALIZED (
      SELECT md5('playback_progress:'||x.user_id||':'||x.episode_id)::uuid id,x.user_id owner_id,x.episode_id item,
        'episode' kind,'playback_progress' typ,x.position_seconds::numeric pos,x.duration_seconds::numeric dur,
        x.completed flag,NULL::text note,x.updated_at stamp
      FROM public.playback_progress x
      UNION ALL SELECT x.id,x.user_id,x.episode_id,'episode','mark:'||x.mark_type,NULL,NULL,true,NULL,x.created_at
      FROM public.user_episode_marks x
      UNION ALL SELECT x.id,x.user_id,x.podcast_id,'show','follow',NULL,NULL,true,
        CASE WHEN x.last_notified_at IS NOT NULL THEN
          jsonb_build_object('last_notified_at_utc',x.last_notified_at AT TIME ZONE 'UTC')::text END,x.created_at
      FROM public.user_podcast_follows x
    ), diff AS MATERIALIZED (
      SELECT x.* FROM src x LEFT JOIN podiverzum_design.user_state s USING(id)
      WHERE s.id IS NULL OR (s.profile_id,s.item_id,s.state_type,s.position_sec,s.duration_sec,s.flag,s.note,s.updated_at)
        IS DISTINCT FROM (x.owner_id,x.item,x.typ,x.pos,x.dur,x.flag,x.note,x.stamp)
    ), saved AS (
      INSERT INTO podiverzum_design.user_state AS cur(id,profile_id,item_id,state_type,position_sec,duration_sec,flag,note,updated_at)
      SELECT x.id,x.owner_id,x.item,x.typ,x.pos,x.dur,x.flag,x.note,x.stamp
      FROM diff x JOIN podiverzum_design.catalog c ON c.id=x.item AND c.kind=x.kind AND c.retired_at IS NULL
      WHERE x.owner_id=ANY(st_owners) AND x.stamp<=now()
        AND x.typ IN ('mark:favorite','mark:listen_later','follow','playback_progress')
        AND (x.pos IS NULL OR x.pos>=0) AND (x.dur IS NULL OR x.dur>=0)
        AND ((x.kind='show' AND EXISTS (SELECT FROM public.podcasts sh JOIN podiverzum_design.shows d ON d.id=sh.id WHERE sh.id=x.item))
          OR (x.kind='episode' AND EXISTS (SELECT FROM public.episodes ep JOIN podiverzum_design.episodes d
               ON d.id=ep.id AND d.show_id=ep.podcast_id WHERE ep.id=x.item)))
        AND NOT EXISTS (SELECT FROM podiverzum_design.user_state s WHERE s.id=x.id AND
          (s.profile_id,s.item_id,s.state_type) IS DISTINCT FROM (x.owner_id,x.item,x.typ))
      ORDER BY x.stamp,x.id LIMIT 500
      ON CONFLICT(profile_id,item_id,state_type) DO UPDATE SET id=excluded.id,
        position_sec=excluded.position_sec,duration_sec=excluded.duration_sec,flag=excluded.flag,
        note=excluded.note,updated_at=excluded.updated_at
      WHERE (cur.profile_id,cur.item_id,cur.state_type)=(excluded.profile_id,excluded.item_id,excluded.state_type)
        AND ((cur.state_type='playback_progress' AND cur.id=excluded.id AND cur.note IS NULL
              AND excluded.updated_at>cur.updated_at)
          OR (cur.state_type IN ('mark:favorite','mark:listen_later','follow')
              AND cur.flag IS FALSE AND cur.note IS NULL AND cur.position_sec IS NULL AND cur.duration_sec IS NULL
              AND excluded.updated_at>=cur.updated_at)
          OR (cur.state_type='follow' AND cur.flag IS TRUE AND cur.id=excluded.id
              AND cur.position_sec IS NULL AND cur.duration_sec IS NULL
              AND cur.updated_at=excluded.updated_at AND (cur.note IS NULL OR cur.note ~ st_follow_note)))
      RETURNING id
    )
    SELECT (SELECT count(*) FROM saved),count(*)-(SELECT count(*) FROM saved)
      INTO st_states,st_skipped FROM diff;
    st_skipped:=st_skipped+(SELECT count(*) FROM podiverzum_design.user_state s
      WHERE (s.state_type='playback_progress' AND NOT EXISTS (
        SELECT FROM public.playback_progress x WHERE x.user_id=s.profile_id AND x.episode_id=s.item_id))
        OR (s.flag IS DISTINCT FROM false AND (
          (s.state_type='follow' AND NOT EXISTS (SELECT FROM public.user_podcast_follows f WHERE f.id=s.id))
          OR (s.state_type IN ('mark:favorite','mark:listen_later')
            AND NOT EXISTS (SELECT FROM public.user_episode_marks m WHERE m.id=s.id)))));

    WITH incoming AS MATERIALIZED (
      SELECT x.id,x.user_id,x.episode_id,'legacy:interaction:'||x.kind typ,x.created_at stamp,NULL::numeric pos,
        jsonb_build_object('weight',x.weight,'has_source',x.source IS NOT NULL,
          'source_ref','public.user_episode_interactions:'||x.id) body
      FROM public.user_episode_interactions x
      UNION ALL SELECT x.id,x.user_id,x.episode_id,'legacy:user_listen_history',x.played_at,
        x.progress_seconds::numeric,jsonb_build_object('source_ref','public.user_listen_history:'||x.id)
      FROM public.user_listen_history x
    ), diff AS MATERIALIZED (
      SELECT x.* FROM incoming x LEFT JOIN podiverzum_design.events e ON e.id=x.id
      WHERE e.id IS NULL OR (e.user_id,e.item_id,e.event_type,e.event_at,e.position_sec,e.details)
        IS DISTINCT FROM (x.user_id,x.episode_id,x.typ,x.stamp,x.pos,x.body)
    ), saved AS (
      INSERT INTO podiverzum_design.events(id,event_type,event_at,user_id,item_id,position_sec,schema_version,details)
      SELECT x.id,x.typ,x.stamp,x.user_id,x.episode_id,x.pos,1,x.body
      FROM diff x JOIN public.episodes ep ON ep.id=x.episode_id
      JOIN podiverzum_design.episodes d ON d.id=ep.id AND d.show_id=ep.podcast_id
      JOIN podiverzum_design.catalog c ON c.id=d.id AND c.kind='episode' AND c.retired_at IS NULL
      WHERE x.user_id=ANY(st_owners) AND x.stamp<=now() AND x.typ IN
        ('legacy:interaction:play_start','legacy:interaction:play_30s','legacy:interaction:play_complete',
         'legacy:interaction:like','legacy:interaction:dislike','legacy:interaction:skip',
         'legacy:interaction:dismiss','legacy:user_listen_history')
      ORDER BY x.stamp,x.id LIMIT 500 ON CONFLICT(id) DO NOTHING RETURNING id
    )
    SELECT (SELECT count(*) FROM saved),count(*)-(SELECT count(*) FROM saved)
      INTO st_events,st_event_bad FROM diff;
    v_note:=v_note||jsonb_build_object('profiles_written',st_profiles,'profiles_review',st_bad,
      'states_written',st_states,'states_disabled',st_hidden,'states_review',st_skipped,
      'events_written',st_events,'events_review',st_event_bad,
      'state_at_limit',st_profiles=100 OR st_states=500 OR st_events=500);
  END IF;
END;
