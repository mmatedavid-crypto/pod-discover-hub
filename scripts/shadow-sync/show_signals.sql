-- Health may change while shadow_computed_at is NULL. Use the podcast change
-- timestamp and keep the original show_shadow_rank evidence intact. A JSON
-- null is meaningful when a previous health flag was cleared.
DECLARE
  sg_added int;
  sg_changed int;
  sg_review int;
  sg_count int;
BEGIN
  WITH inputs AS MATERIALIZED (
    SELECT s.id,p.updated_at stamp,p.shadow_rank_components->>'health_state' health,
      b.id base_id,b.data#>>'{shadow_rank_components,health_state}' original_health,b.captured_at base_at,
      md5('podcasts:current_shadow_rank:'||s.id)::uuid overlay_id,
      o.id prior,o.data prior_data,o.captured_at prior_at,
      (o.id IS NULL OR (o.item_id=s.id AND o.evidence_kind='show_shadow_rank:current'
        AND o.source_ref='public.podcasts.shadow_rank_components.health_state:v7'
        AND o.data=jsonb_build_object('shadow_rank_components',
              jsonb_build_object('health_state',o.data#>>'{shadow_rank_components,health_state}'))
        AND o.decision_id IS NULL AND o.relation_id IS NULL AND o.version_id IS NULL AND o.text_id IS NULL
        AND o.raw_label IS NULL AND o.ordinal IS NULL AND o.excerpt IS NULL
        AND o.start_pos IS NULL AND o.end_pos IS NULL AND o.model IS NULL AND o.confidence IS NULL)) owned
    FROM podiverzum_design.shows s JOIN public.podcasts p ON p.id=s.id
    JOIN podiverzum_design.catalog c ON c.id=s.id AND c.kind='show' AND c.retired_at IS NULL
    LEFT JOIN LATERAL (
      SELECT e.id,e.data,e.captured_at FROM podiverzum_design.evidence e
      WHERE e.id=md5('podcasts:show_shadow_rank:'||s.id)::uuid
        AND e.item_id=s.id AND e.evidence_kind='show_shadow_rank' OFFSET 0
    ) b ON true
    LEFT JOIN LATERAL (
      SELECT e.* FROM podiverzum_design.evidence e
      WHERE e.id=md5('podcasts:current_shadow_rank:'||s.id)::uuid OFFSET 0
    ) o ON true
  ), diff AS MATERIALIZED (
    SELECT *,jsonb_build_object('shadow_rank_components',jsonb_build_object('health_state',health)) payload,
      (owned AND base_id IS NOT NULL AND stamp<=now() AND stamp>greatest(base_at,prior_at)
       AND (health IS NULL OR health IN ('healthy','recovered_rss_url','rss_url_not_found',
         'needs_manual_rss_review','confirmed_dead','quarantined_spam'))) ok
    FROM inputs
    WHERE owned IS NOT TRUE OR base_id IS NULL OR health IS DISTINCT FROM
      CASE WHEN prior IS NULL THEN original_health ELSE prior_data#>>'{shadow_rank_components,health_state}' END
  ), batch AS MATERIALIZED (
    SELECT * FROM diff WHERE ok ORDER BY stamp,id LIMIT 60
  ), added AS (
    INSERT INTO podiverzum_design.evidence(id,item_id,evidence_kind,source_ref,captured_at,data)
    SELECT overlay_id,id,'show_shadow_rank:current','public.podcasts.shadow_rank_components.health_state:v7',
      stamp,payload FROM batch WHERE prior IS NULL ON CONFLICT DO NOTHING RETURNING id
  ), changed AS (
    UPDATE podiverzum_design.evidence e SET data=b.payload,captured_at=b.stamp
    FROM batch b WHERE e.id=b.prior AND e.item_id=b.id AND e.evidence_kind='show_shadow_rank:current'
      AND e.source_ref='public.podcasts.shadow_rank_components.health_state:v7'
      AND e.data=b.prior_data AND e.captured_at=b.prior_at AND e.captured_at<b.stamp
    RETURNING e.id
  )
  SELECT (SELECT count(*) FROM added),(SELECT count(*) FROM changed),
    (SELECT count(*) FROM diff)-(SELECT count(*) FROM added)-(SELECT count(*) FROM changed),
    (SELECT count(*) FROM batch)
    INTO sg_added,sg_changed,sg_review,sg_count;
  v_note:=v_note||jsonb_build_object('show_health_added',sg_added,'show_health_changed',sg_changed,
    'show_health_review',sg_review,'show_health_at_limit',sg_count>=60);
END;
