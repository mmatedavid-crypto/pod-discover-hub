-- Store a current label snapshot separately from the original extraction.
-- Both input and prior snapshot are fixed by the same repeatable-read transaction.
DECLARE
  es_added int;
  es_changed int;
  es_review int;
  es_count int;
  es_seen int;
BEGIN
  /* signal candidates */
  , batch AS MATERIALIZED (
    SELECT * FROM diff WHERE ok ORDER BY stamp,id LIMIT 120
  ), added AS (
    INSERT INTO podiverzum_design.evidence(id,item_id,evidence_kind,source_ref,captured_at,data)
    SELECT overlay_id,id,'episode_signals:current','public.episodes.raw_labels:v7',stamp,payload
    FROM batch WHERE prior IS NULL ON CONFLICT DO NOTHING RETURNING id
  ), changed AS (
    UPDATE podiverzum_design.evidence e SET data=b.payload,captured_at=b.stamp
    FROM batch b WHERE e.id=b.prior AND e.item_id=b.id AND e.evidence_kind='episode_signals:current'
      AND e.source_ref='public.episodes.raw_labels:v7'
      AND e.data=b.prior_data AND e.captured_at=b.prior_at AND e.captured_at<b.stamp
    RETURNING e.id
  )
  SELECT (SELECT count(*) FROM added),(SELECT count(*) FROM changed),
    (SELECT count(*) FROM diff)-(SELECT count(*) FROM added)-(SELECT count(*) FROM changed),
    (SELECT count(*) FROM batch),(SELECT count(*) FROM source)
    INTO es_added,es_changed,es_review,es_count,es_seen;
  v_note:=v_note||jsonb_build_object('labels_added',es_added,'labels_changed',es_changed,
    'labels_review',es_review,'labels_at_limit',es_count>=120,'labels_seen',es_seen);
END;
