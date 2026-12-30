CREATE OR REPLACE FUNCTION public.refresh_person_show_credits_v1()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '170s'
AS $function$
DECLARE written integer;
BEGIN
  WITH source_rows AS MATERIALIZED (
    SELECT coalesce(r.canonical_person_id,m.person_id) AS person_id,m.episode_id,m.podcast_id 
    FROM public.person_episode_mentions m LEFT JOIN public.person_identity_merge_rules r ON r.source_person_id=m.person_id AND r.active WHERE m.source='rss_author'
  ), pairs AS (
    SELECT m.person_id, m.podcast_id, count(DISTINCT m.episode_id) n_pairs,
      count(DISTINCT m.episode_id) FILTER (WHERE d.disposition IS NOT NULL AND d.reason_code NOT LIKE 'rss_author_credit%') n_text
    FROM source_rows m
    LEFT JOIN person_pair_dispositions d ON d.person_id = m.person_id AND d.episode_id = m.episode_id

    GROUP BY 1, 2),
  src AS (
    SELECT pr.*, pe.name, p.hosts, p.title ptitle, p.description pdesc,
      public.person_text_fold_v1(pe.name) fname,
      public.person_text_fold_v1(concat_ws(' . ', p.title, p.description)) fshow,
      concat_ws(' . ', p.title, regexp_replace(COALESCE(p.description,''), '<[^>]+>', ' ', 'g')) rawshow
    FROM pairs pr JOIN people pe ON pe.id = pr.person_id JOIN podcasts p ON p.id = pr.podcast_id)
  INSERT INTO person_show_credits AS c (person_id, podcast_id, credit_kind, show_confirmed, show_quote, source_field, source_hash,
    rule_version, episode_pairs, episode_text_pairs, updated_at)
  SELECT person_id, podcast_id, 'rss_author_host', position(fname IN fshow) > 0,
    CASE WHEN position(fname IN fshow) > 0 THEN left(substr(rawshow, GREATEST(position(fname IN public.person_text_fold_v1(rawshow)) - 60, 1), 200), 200) END,
    'podcasts.hosts', md5(concat_ws('|', array_to_string(hosts, ','), md5(COALESCE(ptitle,'')), md5(COALESCE(pdesc,'')))),
    'show-credit-v1', n_pairs, n_text, now()
  FROM src
  ON CONFLICT (person_id, podcast_id, credit_kind) DO UPDATE SET show_confirmed = EXCLUDED.show_confirmed, show_quote = EXCLUDED.show_quote,
    source_hash = EXCLUDED.source_hash, episode_pairs = EXCLUDED.episode_pairs, episode_text_pairs = EXCLUDED.episode_text_pairs, updated_at = now()
  WHERE (c.source_hash, c.episode_pairs, c.episode_text_pairs, c.show_confirmed) IS DISTINCT FROM
        (EXCLUDED.source_hash, EXCLUDED.episode_pairs, EXCLUDED.episode_text_pairs, EXCLUDED.show_confirmed);
  GET DIAGNOSTICS written = ROW_COUNT;
  RETURN jsonb_build_object('written', written, 'total', (SELECT count(*) FROM person_show_credits),
    'show_confirmed', (SELECT count(*) FROM person_show_credits WHERE show_confirmed));
END $function$;