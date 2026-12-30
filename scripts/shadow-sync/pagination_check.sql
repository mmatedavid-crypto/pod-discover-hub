-- Single-snapshot keyset audit BEFORE client-side alias and placeholder filtering.
-- Compare the complete raw ID sequence with a separate ordered aggregate. Only
-- positional counters leave Postgres. Each indexed seek is per page, never per row.
WITH RECURSIVE inventory AS (
  SELECT podcast_id,id,published_at FROM public.episodes WHERE published_at IS NOT NULL
  UNION ALL
  SELECT podcast_id,id,published_at FROM public.episodes WHERE published_at IS NULL
), reference AS MATERIALIZED (
  SELECT podcast_id,count(*) raw_count,count(*) FILTER (WHERE published_at IS NULL) undated,
    count(*) FILTER (WHERE published_at>now()) future,
    coalesce(array_agg(id ORDER BY published_at DESC NULLS LAST,id DESC)
      FILTER (WHERE published_at<=now() OR published_at IS NULL),'{}'::uuid[]) expected
  FROM inventory WHERE podcast_id IS NOT NULL GROUP BY podcast_id
  HAVING count(*)>=300 OR bool_or(published_at IS NULL)
), dated(show_id,pg,stamp,after_id,ids) AS (
  SELECT podcast_id,0,'infinity'::timestamptz,NULL::uuid,'{}'::uuid[] FROM reference
  UNION ALL
  SELECT p.show_id,p.pg+1,b.stamp,b.ids[cardinality(b.ids)],b.ids
  FROM dated p CROSS JOIN LATERAL (
    SELECT min(x.published_at) stamp,array_agg(x.id ORDER BY x.published_at DESC,x.id DESC) ids
    FROM (
      SELECT e.id,e.published_at FROM public.episodes e
      WHERE e.podcast_id=p.show_id AND e.published_at IS NOT NULL AND e.published_at<=now()
        AND (e.published_at<p.stamp OR (e.published_at=p.stamp AND e.id<p.after_id))
      ORDER BY e.published_at DESC,e.id DESC LIMIT 300
    ) x
  ) b
  WHERE p.pg<40 AND (p.pg=0 OR cardinality(p.ids)=300) AND b.ids IS NOT NULL
), undated(show_id,pg,after_id,ids) AS (
  SELECT podcast_id,0,NULL::uuid,'{}'::uuid[] FROM reference WHERE undated>0
  UNION ALL
  SELECT p.show_id,p.pg+1,b.ids[cardinality(b.ids)],b.ids
  FROM undated p CROSS JOIN LATERAL (
    SELECT array_agg(x.id ORDER BY x.id DESC) ids FROM (
      SELECT e.id FROM public.episodes e
      WHERE e.podcast_id=p.show_id AND e.published_at IS NULL
        AND (p.after_id IS NULL OR e.id<p.after_id)
      ORDER BY e.id DESC LIMIT 300
    ) x
  ) b
  WHERE p.pg<40 AND (p.pg=0 OR cardinality(p.ids)=300) AND b.ids IS NOT NULL
), batches AS (
  SELECT show_id,0 lane,pg,ids FROM dated WHERE pg>0
  UNION ALL SELECT show_id,1,pg,ids FROM undated WHERE pg>0
), assembled AS (
  SELECT b.show_id,array_agg(u.id ORDER BY b.lane,b.pg,u.pos) actual,
    count(*)-count(DISTINCT u.id) duplicates,count(*) FILTER(WHERE u.pos=1) pages,
    count(*) FILTER(WHERE b.lane=1) undated_count
  FROM batches b CROSS JOIN unnest(b.ids) WITH ORDINALITY AS u(id,pos)
  GROUP BY b.show_id
)
SELECT now() checked_at,count(*) shows,count(*) FILTER(WHERE r.raw_count>=300) large_shows,
  count(*) FILTER(WHERE r.undated>0) undated_shows,sum(r.undated) expected_undated,
  sum(coalesce(a.undated_count,0)) read_undated,sum(r.future) excluded_future,
  sum(coalesce(a.pages,0)) nonempty_pages,sum(cardinality(r.expected)) expected_rows,
  sum(coalesce(cardinality(a.actual),0)) actual_rows,sum(coalesce(a.duplicates,0)) duplicate_rows,
  count(*) FILTER(WHERE cardinality(r.expected)<>coalesce(cardinality(a.actual),0)) count_drift,
  count(*) FILTER(WHERE r.expected IS DISTINCT FROM coalesce(a.actual,'{}'::uuid[])) sequence_drift,
  count(*) FILTER(WHERE cardinality(r.expected)-r.undated>=40*300 OR r.undated>=40*300) over_safety_cap
FROM reference r LEFT JOIN assembled a ON a.show_id=r.podcast_id;
