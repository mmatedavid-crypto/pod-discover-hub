-- Manual two-way snapshot audit. Returns only counts, never account IDs, preferences or history.
-- Use a read-only transaction and a statement timeout on large databases. A successful
-- snapshot comparison does not imply public access or authorization to restore roles.
WITH base_profiles AS MATERIALIZED (
  SELECT p.*,
    (p.updated_at IS NOT NULL AND p.updated_at<=now() AND coalesce(p.avatar_url,'') !~ '[?#@]'
     AND concat_ws(' ',p.avatar_url,p.username,p.display_name,p.archetype_slug,
       p.archetype_result::text,p.mood_preferences::text)
       !~* '(bearer[[:space:]]|password|secret|cookie|token[[:space:]"=:]|session[_-]?id|authorization|api[_-]?key|eyJ[a-z0-9_-]+[.])') eligible
  FROM public.profiles p
), states AS (
  SELECT md5('playback_progress:'||x.user_id||':'||x.episode_id)::uuid id,
    x.user_id owner_id,x.episode_id item_id,'episode' item_kind,'playback_progress' subtype,
    x.position_seconds::numeric position_sec,x.duration_seconds::numeric duration_sec,
    x.completed flag,NULL::text note,x.updated_at stamp
  FROM public.playback_progress x
  UNION ALL
  SELECT x.id,x.user_id,x.episode_id,'episode','mark:'||x.mark_type,
    NULL,NULL,true,NULL,x.created_at
  FROM public.user_episode_marks x
  UNION ALL
  SELECT x.id,x.user_id,x.podcast_id,'show','follow',
    NULL,NULL,true,CASE WHEN x.last_notified_at IS NOT NULL THEN
      jsonb_build_object('last_notified_at_utc',x.last_notified_at AT TIME ZONE 'UTC')::text
    END,x.created_at
  FROM public.user_podcast_follows x
), expected(family,id,owner_id,item_id,item_kind,subtype,stamp,payload) AS MATERIALIZED (
  SELECT 'profile',p.user_id,p.user_id,NULL::uuid,NULL::text,'profile',p.updated_at,
    jsonb_build_array(p.display_name,jsonb_build_object(
      'avatar_url',p.avatar_url,'username',p.username,'archetype_slug',p.archetype_slug,
      'archetype_result',p.archetype_result,'mood_preferences',p.mood_preferences,
      'is_public_profile',p.is_public_profile,'email_notifications_enabled',p.email_notifications_enabled,
      'created_at_utc',p.created_at AT TIME ZONE 'UTC','taste_vec_updated_at_utc',p.taste_vec_updated_at AT TIME ZONE 'UTC',
      'taste_signal_count',p.taste_signal_count),public.vector_send(p.taste_vec),NULL::text)
  FROM base_profiles p
  UNION ALL
  SELECT 'membership',r.id,r.user_id,NULL,NULL,'role_snapshot',r.created_at,
    jsonb_build_array('snapshot:'||r.role::text,'legacy:user_roles',NULL::timestamptz,NULL::uuid)
  FROM public.user_roles r
  UNION ALL
  SELECT 'state',id,owner_id,item_id,item_kind,subtype,stamp,jsonb_build_array(position_sec,duration_sec,flag,note)
  FROM states
  UNION ALL
  SELECT 'event',x.id,x.user_id,x.episode_id,'episode','legacy:interaction:'||x.kind,x.created_at,
    jsonb_build_array(NULL::numeric,1,jsonb_build_object('weight',x.weight,'has_source',x.source IS NOT NULL,
      'source_ref','public.user_episode_interactions:'||x.id),true)
  FROM public.user_episode_interactions x
  UNION ALL
  SELECT 'event',x.id,x.user_id,x.episode_id,'episode','legacy:user_listen_history',x.played_at,
    jsonb_build_array(x.progress_seconds::numeric,1,jsonb_build_object('source_ref','public.user_listen_history:'||x.id),true)
  FROM public.user_listen_history x
), copied(family,id,owner_id,item_id,subtype,stamp,payload) AS MATERIALIZED (
  SELECT 'profile',p.id,p.auth_user,NULL::uuid,'profile',p.updated_at,
    jsonb_build_array(p.display_name,p.preferences,public.vector_send(p.taste_vector),p.vector_model)
  FROM podiverzum_design.profiles p
  UNION ALL
  SELECT 'membership',r.id,r.profile_id,NULL,'role_snapshot',r.issued_at,
    jsonb_build_array(r.role,r.scope_key,r.revoked_at,r.issued_by)
  FROM podiverzum_design.memberships r
  UNION ALL
  SELECT 'state',s.id,s.profile_id,s.item_id,s.state_type,s.updated_at,
    jsonb_build_array(s.position_sec,s.duration_sec,s.flag,s.note)
  FROM podiverzum_design.user_state s
  UNION ALL
  SELECT 'event',e.id,e.user_id,e.item_id,e.event_type,e.event_at,
    jsonb_build_array(e.position_sec,e.schema_version,e.details,
      e.session_key IS NULL AND e.source_id IS NULL AND e.path IS NULL AND e.query_text IS NULL
      AND e.duration_sec IS NULL AND e.result_count IS NULL AND e.expires_at IS NULL)
  FROM podiverzum_design.events e
  WHERE e.event_type='legacy:user_listen_history' OR starts_with(e.event_type,'legacy:interaction:')
), compared AS (
  SELECT CASE
      WHEN coalesce(s.subtype,t.subtype) IN ('profile','role_snapshot','playback_progress','mark:favorite','mark:listen_later','follow')
        THEN coalesce(s.subtype,t.subtype)
      WHEN coalesce(s.subtype,t.subtype)='legacy:user_listen_history' THEN 'history'
      WHEN starts_with(coalesce(s.subtype,t.subtype),'legacy:interaction:') THEN 'interaction'
      ELSE 'other' END AS category,
    s.id IS NOT NULL AS in_source,t.id IS NOT NULL AS in_copy,
    s.id IS NULL AND t.family='state' AND t.subtype IN ('mark:favorite','mark:listen_later','follow')
      AND t.payload='[null,null,false,null]'::jsonb AS disabled,
    (s.owner_id,s.item_id,s.subtype) IS DISTINCT FROM (t.owner_id,t.item_id,t.subtype) AS key_changed,
    (s.stamp,s.payload) IS DISTINCT FROM (t.stamp,t.payload) AS value_changed,
    t.stamp>s.stamp AS copy_newer,
    p.eligible IS NOT TRUE AS excluded_owner,
    d.id IS NULL OR d.auth_user IS DISTINCT FROM t.owner_id AS invalid_owner,
    s.item_kind IS NOT NULL AND (c.id IS NULL OR c.retired_at IS NOT NULL
      OR (s.item_kind='episode' AND (e.id IS NULL OR e.podcast_id IS DISTINCT FROM de.show_id))
      OR (s.item_kind='show' AND (sh.id IS NULL OR ds.id IS NULL))) AS invalid_item,
    s.family='state' AND t.id IS NULL AND EXISTS (
      SELECT FROM podiverzum_design.user_state prior WHERE prior.profile_id=s.owner_id
        AND prior.item_id=s.item_id AND prior.state_type=s.subtype AND prior.id<>s.id
    ) AS key_reused
  FROM expected s FULL JOIN copied t ON t.family=s.family AND t.id=s.id
  LEFT JOIN base_profiles p ON p.user_id=coalesce(s.owner_id,t.owner_id)
  LEFT JOIN podiverzum_design.profiles d ON d.id=t.owner_id
  LEFT JOIN podiverzum_design.catalog c ON c.id=s.item_id AND c.kind=s.item_kind
  LEFT JOIN public.episodes e ON e.id=s.item_id AND s.item_kind='episode'
  LEFT JOIN podiverzum_design.episodes de ON de.id=s.item_id AND s.item_kind='episode'
  LEFT JOIN public.podcasts sh ON sh.id=s.item_id AND s.item_kind='show'
  LEFT JOIN podiverzum_design.shows ds ON ds.id=s.item_id AND s.item_kind='show'
), categories(category) AS (
  VALUES ('profile'),('role_snapshot'),('playback_progress'),('mark:favorite'),('mark:listen_later'),
    ('follow'),('history'),('interaction'),('other')
)
SELECT category,count(*) FILTER (WHERE in_source) AS source_rows,
  count(*) FILTER (WHERE in_copy) AS shadow_rows,
  count(*) FILTER (WHERE in_source AND NOT in_copy) AS missing,
  count(*) FILTER (WHERE in_copy AND NOT in_source AND NOT disabled) AS shadow_only,
  count(*) FILTER (WHERE disabled) AS disabled,
  count(*) FILTER (WHERE in_source AND in_copy AND key_changed) AS owner_item_or_type_drift,
  count(*) FILTER (WHERE in_source AND in_copy AND value_changed) AS value_or_time_drift,
  count(*) FILTER (WHERE copy_newer) AS shadow_newer,
  count(*) FILTER (WHERE excluded_owner) AS absent_or_excluded_profile,
  count(*) FILTER (WHERE in_copy AND invalid_owner) AS invalid_shadow_owner,
  count(*) FILTER (WHERE invalid_item) AS invalid_catalog_parent,
  count(*) FILTER (WHERE key_reused) AS reused_natural_key
FROM categories LEFT JOIN compared USING (category)
GROUP BY category ORDER BY category;
