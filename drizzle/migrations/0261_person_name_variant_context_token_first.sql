CREATE OR REPLACE FUNCTION public.person_name_variant_context_ok_v1(_person uuid, _episode uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT EXISTS(
  SELECT 1 FROM people p JOIN episodes e ON e.id=_episode JOIN podcasts po ON po.id=e.podcast_id
  WHERE p.id=_person AND (
    public.person_name_in_text_hu_v1(p.name,concat_ws(' ',e.title,e.description),false)
    OR (
      (public.match_person_host_rule_v1(_person,_episode) IS NOT NULL
       OR public.person_name_in_text_hu_v1(p.name,po.title,false)
       OR public.person_name_in_text_hu_v1(p.name,po.description,false))
      AND NOT EXISTS(
        WITH possible AS MATERIALIZED (
          SELECT o.name FROM people o
          WHERE o.id<>p.id AND o.identity_status IS DISTINCT FROM 'merged_into'
            AND split_part(public.person_text_fold_v1(o.name),' ',1)=(SELECT split_part(public.person_text_fold_v1(p.name),' ',1))
        )
        SELECT 1 FROM possible o WHERE public.person_name_in_text_hu_v1(o.name,concat_ws(' ',e.title,e.description),false)
      )
    )
  )
 )
$function$;