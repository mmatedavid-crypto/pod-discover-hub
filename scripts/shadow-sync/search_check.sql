-- Quoted search, candidate stage only. Use a read-only transaction with a 12s statement timeout.
-- Fixed 26 single-phrase holdout cases. No query, episode ID or private content is returned.
-- No transcript lookup, hydration, per-field TypeScript verification or final visitor ordering.
WITH phrases AS MATERIALIZED (
  SELECT id qid, btrim(regexp_replace(lower(query), '[^[:alnum:]]+', ' ', 'g')) raw_phrase
  FROM public.search_quality_items
  WHERE run_id='5b0d414f-8da3-493e-87ac-dcd033014007' AND split='holdout' AND status='done' AND kind='search'
    AND query ~ '^"[^"]+"$' AND length(query)<=300
  ORDER BY id LIMIT 26
), qs AS MATERIALIZED (
  SELECT qid,raw_phrase,public.unaccent(raw_phrase) phrase,
    websearch_to_tsquery('simple','"'||public.unaccent(raw_phrase)||'"') tsq,
    '('||replace(raw_phrase,' ',' <-> ')||')' ||
      CASE WHEN raw_phrase<>public.unaccent(raw_phrase)
           THEN ' | ('||replace(public.unaccent(raw_phrase),' ',' <-> ')||')' ELSE '' END clean_tsq
  FROM phrases WHERE public.unaccent(raw_phrase) ~ '^[a-z0-9]+( [a-z0-9]+){0,11}$'
),
-- Actual search-hybrid exact-mode calls for default lang=hu, before merging the candidate sets.
live AS MATERIALIZED (
  SELECT q.qid,a.episode_id id,a.score,a.lex_rank rk,a.ordinality pos
  FROM qs q CROSS JOIN LATERAL public.search_episodes_hybrid(
    q=>'"'||q.phrase||'"',q_embedding=>NULL,limit_n=>120,lang=>'hu',required_terms=>NULL,
    entity_terms=>NULL,alpha_lex=>1,p_decay_lambda=>0,phrase_terms=>ARRAY[q.phrase]
  ) WITH ORDINALITY a
), clean AS MATERIALIZED (
  SELECT q.qid,c.episode_id id,c.cleaned_text FROM qs q
  CROSS JOIN LATERAL public.search_clean_text_name_candidates(q.clean_tsq,80) c
),
-- Compare inputs independently of tie order. Row 301 detects a tie across the 300-row cutoff.
source_inputs AS MATERIALIZED (
  SELECT q.qid,a.id,a.weight,a.eligible,a.boost
  FROM qs q CROSS JOIN LATERAL (
    SELECT e.id,ts_rank_cd(e.search_tsv,q.tsq) weight,
      (s.id IS NOT NULL AND s.language ILIKE 'hu%' AND (s.featured OR s.rss_status IS NULL OR s.rss_status NOT IN ('failed','inactive'))) IS TRUE eligible,
      length(q.phrase)>=3 AND lower(public.unaccent(coalesce(e.title,'')||' '||coalesce(e.display_title,'')))
        LIKE '%'||q.phrase||'%' boost
    FROM public.episodes e LEFT JOIN public.podcasts s ON s.id=e.podcast_id
    WHERE e.search_tsv @@ q.tsq
    ORDER BY weight DESC,e.id LIMIT 301
  ) a
),
-- The shadow index is inactive. Scan the matching lexical units once for all 26 queries.
shadow_pool AS MATERIALIZED (
  SELECT u.item_id id,u.lexemes, u.active
  FROM podiverzum_design.search_units u
  WHERE u.unit_type='episode_lexical' AND u.recipe='episodes.search_tsv'
    AND u.lexemes @@ (SELECT string_agg('('||tsq::text||')',' | ')::tsquery FROM qs)
), recs AS MATERIALIZED (
  SELECT q.qid,q.phrase,r.* FROM qs q CROSS JOIN LATERAL (
    SELECT p.id,ts_rank_cd(p.lexemes,q.tsq) weight
    FROM shadow_pool p WHERE p.lexemes @@ q.tsq
    ORDER BY weight DESC,id LIMIT 301
  ) r
), shadow_inputs AS MATERIALIZED (
  SELECT r.qid,r.id,r.weight,
    (s.language ILIKE 'hu%' AND (s.featured OR s.status IS NULL OR s.status NOT IN ('failed','inactive'))) IS TRUE eligible,
    length(r.phrase)>=3 AND lower(public.unaccent(coalesce(e.title,'')||' '||coalesce(t.body,'')))
      LIKE '%'||r.phrase||'%' boost
  FROM recs r JOIN podiverzum_design.episodes e ON e.id=r.id
  JOIN podiverzum_design.shows s ON s.id=e.show_id
  LEFT JOIN LATERAL (
    SELECT body FROM podiverzum_design.texts x WHERE x.item_id=e.id AND x.text_kind='display_title'
      AND x.slot='main' AND x.lang=coalesce(nullif(btrim(e.detected_language),''),'und')
    ORDER BY revision_no DESC LIMIT 1
  ) t ON true
), raw_check AS (
  SELECT count(*) candidate_pairs,
    count(*) FILTER(WHERE a.id IS NULL OR b.id IS NULL) missing_candidates,
    count(*) FILTER(WHERE (a.weight,a.eligible,a.boost) IS DISTINCT FROM (b.weight,b.eligible,b.boost)) input_drift
  FROM source_inputs a FULL JOIN shadow_inputs b USING(qid,id)
),
-- The RPC breaks no ties on equal ts_rank_cd values. A stable UUID secondary key here
-- illustrates the possible impact on order and on which 120 candidates survive.
ranks AS MATERIALIZED (
  SELECT *,row_number() OVER(PARTITION BY qid ORDER BY weight DESC,id) rk,
    rank() OVER(PARTITION BY qid ORDER BY weight DESC) first_rk,
    count(*) OVER(PARTITION BY qid,weight) tie_size FROM shadow_inputs
), points AS (
  SELECT *,1.0/(60+rk)+CASE WHEN boost THEN 0.15 ELSE 0 END score
  FROM ranks WHERE rk<=300 AND eligible
), shadow AS MATERIALIZED (
  SELECT * FROM (SELECT *,row_number() OVER(PARTITION BY qid ORDER BY score DESC) pos FROM points) x
  WHERE pos<=120
), cmp AS (
  SELECT qid,pos,a.id live_id,b.id shadow_id,a.rk live_rank,b.rk shadow_rank,a.score live_score,b.score shadow_score,
    b.tie_size
  FROM live a FULL JOIN shadow b USING(qid,pos)
),
-- Was each live rank inside the shadow interval for its weight and its score reproducible
-- at that rank? This test does not claim that both sides actually chose the same order.
live_check AS (
  SELECT count(*) FILTER(WHERE r.tie_size>1) live_tied,
    count(*) FILTER(WHERE r.id IS NULL OR NOT r.eligible OR a.rk<r.first_rk OR a.rk>=r.first_rk+r.tie_size
      OR a.score IS DISTINCT FROM 1.0/(60+a.rk)+CASE WHEN r.boost THEN 0.15 ELSE 0 END) live_unexplained
  FROM live a LEFT JOIN ranks r USING(qid,id)
), lexical AS (
  SELECT count(DISTINCT qid) hit_queries,count(live_id) live_positions,count(shadow_id) shadow_positions,
    count(*) FILTER(WHERE live_id IS DISTINCT FROM shadow_id) changed_positions,
    count(*) FILTER(WHERE live_rank IS DISTINCT FROM shadow_rank) changed_ranks,
    count(*) FILTER(WHERE live_score IS DISTINCT FROM shadow_score) changed_scores,
    count(*) FILTER(WHERE tie_size=1 AND live_id IS DISTINCT FROM shadow_id) changed_at_unique_weight
  FROM cmp
), membership AS (
  SELECT count(*) FILTER(WHERE a.id IS NULL) shadow_only,count(*) FILTER(WHERE b.id IS NULL) live_only,
    count(DISTINCT qid) FILTER(WHERE a.id IS NULL OR b.id IS NULL) query_set_diff
  FROM live a FULL JOIN shadow b USING(qid,id)
),
-- The clean-text RPC has LIMIT 80 without ORDER BY. Check its selected rows against the
-- latest private copies only. This is not a reverse check of the whole clean-text index.
clean_check AS (
  SELECT count(DISTINCT c.qid) clean_hit_queries,count(*) clean_positions,
    count(*) FILTER(WHERE e.id IS NULL) clean_outside_catalog,
    count(*) FILTER(WHERE e.id IS NULL AND p.id IS NULL) clean_orphans,
    count(*) FILTER(WHERE e.id IS NOT NULL AND t.id IS NULL) clean_missing,
    count(*) FILTER(WHERE t.id IS NOT NULL AND (t.body IS DISTINCT FROM c.cleaned_text
      OR coalesce(t.method,'') NOT LIKE 'deterministic_v4%')) clean_changed,
    count(*) FILTER(WHERE t.active OR t.can_index OR t.can_display) enabled_clean
  FROM clean c LEFT JOIN public.episodes p ON p.id=c.id LEFT JOIN podiverzum_design.episodes e ON e.id=c.id
  LEFT JOIN LATERAL (
    SELECT x.id,x.body,x.method,x.active,x.can_index,x.can_display FROM podiverzum_design.texts x WHERE x.item_id=e.id AND x.text_kind='clean_description'
      AND x.slot='main' AND x.lang=coalesce(nullif(btrim(e.detected_language),''),'und')
    ORDER BY revision_no DESC LIMIT 1
  ) t ON true
)
SELECT now() checked_at, (SELECT count(*) FROM qs) queries,
  (SELECT count(*) FROM ranks WHERE rk=301 AND tie_size>1) tied_at_300,
  (SELECT count(*) FROM ranks WHERE rk=301) over_300,
  (SELECT count(*) FROM (SELECT qid FROM clean GROUP BY qid HAVING count(*)=80) x) clean_at_cap,
  (SELECT count(*) FROM shadow_pool WHERE active) enabled_lexical,
  raw_check.*,live_check.*,l.*,m.*,c.*
FROM raw_check CROSS JOIN live_check CROSS JOIN lexical l CROSS JOIN membership m CROSS JOIN clean_check c;
