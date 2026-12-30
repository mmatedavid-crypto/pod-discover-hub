-- Inspect recent edits and the most recently committed slice. No labels leave Postgres.
-- These are unverified raw tags. They never authorize identity links or publication.
WITH rotation AS (
  SELECT (/* latest slot */ coalesce((SELECT (summary->>'slot')::int FROM podiverzum_design.runs
    WHERE run_type='shadow_signals_v7' AND summary ? 'slot' ORDER BY started_at DESC LIMIT 1),0)
    /* end slot */) % 128 AS n
), source AS MATERIALIZED (
  SELECT x.id,x.updated_at stamp,md5('episodes:current_signals:'||x.id)::uuid overlay_id,
    jsonb_build_object('raw_labels',jsonb_build_object(
      'topics',x.topics,'companies',x.companies,'tickers',x.tickers,'ingredients',x.ingredients,
      'people',x.people,'mentioned',x.mentioned,'parties',x.parties,
      'institutions',x.institutions,'media_outlets',x.media_outlets,'organizations',x.organizations)) payload
  FROM public.episodes x JOIN podiverzum_design.episodes e ON e.id=x.id AND e.show_id=x.podcast_id
  JOIN podiverzum_design.catalog c ON c.id=e.id AND c.kind='episode' AND c.retired_at IS NULL
  WHERE x.updated_at>=now()-interval '18 hours' OR x.id BETWEEN
    (SELECT (lpad(to_hex(n*2),2,'0')||repeat('0',30))::uuid FROM rotation)
    AND (SELECT (lpad(to_hex(n*2+1),2,'0')||repeat('f',30))::uuid FROM rotation)
), compared AS MATERIALIZED (
  SELECT s.*,b.captured_at base_at,o.id prior,o.data prior_data,o.captured_at prior_at,
    CASE WHEN o.id IS NULL THEN b.data->'raw_labels' ELSE o.data->'raw_labels' END AS previous_labels,
    (b.id IS NULL OR (b.item_id=s.id AND b.evidence_kind='episode_signals'
      AND b.decision_id IS NULL AND b.relation_id IS NULL AND b.version_id IS NULL AND b.text_id IS NULL
      AND b.captured_at IS NOT NULL AND jsonb_typeof(b.data->'raw_labels')='object')) base_ok,
    (o.id IS NULL OR (o.item_id=s.id AND o.evidence_kind='episode_signals:current'
      AND o.source_ref='public.episodes.raw_labels:v7' AND o.captured_at IS NOT NULL
      AND jsonb_typeof(o.data->'raw_labels')='object' AND o.data-'raw_labels'='{}'::jsonb
      AND (o.data->'raw_labels')-ARRAY['topics','companies','tickers','ingredients','people','mentioned','parties','institutions','media_outlets','organizations']='{}'::jsonb
      AND o.decision_id IS NULL AND o.relation_id IS NULL AND o.version_id IS NULL AND o.text_id IS NULL
      AND o.raw_label IS NULL AND o.ordinal IS NULL AND o.excerpt IS NULL AND o.start_pos IS NULL
      AND o.end_pos IS NULL AND o.model IS NULL AND o.confidence IS NULL)) owned
  FROM source s LEFT JOIN LATERAL (
    SELECT * FROM podiverzum_design.evidence e WHERE e.id=md5('episodes:signals:'||s.id)::uuid OFFSET 0
  ) b ON true LEFT JOIN LATERAL (
    SELECT * FROM podiverzum_design.evidence e WHERE e.id=s.overlay_id OFFSET 0
  ) o ON true
), diff AS MATERIALIZED (
  SELECT *, (base_ok AND owned AND stamp<=now() AND (base_at IS NULL OR stamp>base_at)
    AND (prior_at IS NULL OR stamp>prior_at) AND octet_length(payload::text)<=65536
    AND payload::text !~* '(://[^/?#[:space:]]+@|bearer[[:space:]]+|sk-[a-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{12,}[.]|[?&#](auth|authorization|access_token|api[_-]?key|credential|key|pass(word)?|secret|sig(nature)?|token|x-amz-(credential|signature|security-token)|x-goog-(credential|signature))=|"(api[_-]?key|auth(orization)?|access_token|refresh_token|token|secret|pass(word|wd)|lease_token|cookie)"[[:space:]]*:|(api[_-]?key|authorization|access_token|refresh_token|secret|pass(word|wd)|lease_token|cookie)[[:space:]]*[:=])') AS ok
  FROM compared WHERE base_ok IS NOT TRUE OR owned IS NOT TRUE OR previous_labels IS DISTINCT FROM payload->'raw_labels'
)
-- Aggregate only
SELECT now() checked_at,(SELECT n FROM rotation) slot,(SELECT count(*) FROM source) examined,
  count(*) missing_or_changed,count(*) FILTER(WHERE ok) eligible,count(*) FILTER(WHERE ok IS NOT TRUE) held,
  count(*) FILTER(WHERE previous_labels IS NULL) missing,
  count(*) FILTER(WHERE previous_labels->'topics' IS DISTINCT FROM payload#>'{raw_labels,topics}') topics,
  count(*) FILTER(WHERE previous_labels->'companies' IS DISTINCT FROM payload#>'{raw_labels,companies}') companies
FROM diff;
