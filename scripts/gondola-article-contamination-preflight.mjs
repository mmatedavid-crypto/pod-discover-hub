import { readFileSync } from "node:fs";
const m = JSON.parse(readFileSync(new URL("./gondola-article-contamination-manifest.json", import.meta.url), "utf8"));
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
if (!uuid.test(m.podcast_id) || m.articles.length!==642 || m.known_true_episode_ids.length!==3 ||
    new Set(m.articles.map(x=>x.id)).size!==642 || !m.known_true_episode_ids.every(x=>uuid.test(x)) ||
    !m.articles.every(x=>uuid.test(x.id) && /^https:\/\/gondola[.]hu\/(hirek|cikkek)\/[0-9]+$/.test(x.guid) && /^[a-f0-9]{32}$/.test(x.source_md5) && !m.known_true_episode_ids.includes(x.id))) throw Error("invalid exact manifest");
const values=m.articles.map(x=>`('${x.id}'::uuid,'${x.guid}','${x.source_md5}')`).join(",\n");
const controls=m.known_true_episode_ids.map(x=>`'${x}'::uuid`).join(",");
const sql=`WITH manifest(id,guid,source_md5) AS (VALUES ${values}),
target AS (SELECT * FROM episodes WHERE podcast_id='${m.podcast_id}'),
matched AS (SELECT e.* FROM target e JOIN manifest m ON m.id=e.id AND m.guid=e.guid
  WHERE m.source_md5=md5(jsonb_build_array(e.id,e.podcast_id,e.guid,e.slug,e.title,e.description,e.episode_url,e.audio_url,e.youtube_url,e.youtube_video_id,e.spotify_url,e.apple_url,e.published_at,e.created_at)::text)
  AND e.audio_url IS NULL AND e.youtube_url IS NULL AND e.youtube_video_id IS NULL AND e.spotify_url IS NULL AND e.apple_url IS NULL
  AND e.episode_url ~ '^https://gondola[.]hu/(hirek|cikkek)/'
  AND right(e.episode_url,length(substring(e.guid from '[0-9]+$')))=substring(e.guid from '[0-9]+$')),
controls AS (SELECT * FROM target WHERE id IN(${controls}) AND guid ~ '^Buzzsprout-[0-9]+$' AND audio_url LIKE 'https://www.buzzsprout.com/2542927/episodes/%'),
bad AS (SELECT id FROM target WHERE id IN(SELECT id FROM manifest))
SELECT (SELECT count(*) FROM target) total,
 (SELECT count(*) FROM matched) verified_articles,
 (SELECT count(*) FROM controls) genuine_controls,
 (SELECT count(*) FROM target WHERE id NOT IN(SELECT id FROM matched UNION ALL SELECT id FROM controls)) unmatched,
 (SELECT count(*) FROM podcasts WHERE id='${m.podcast_id}' AND rss_url='https://gondola.hu/gondola.rss' AND language_decision='accept_hungarian') wrong_feed,
 (SELECT count(*) FROM legacy_editorial_review_items i LEFT JOIN legacy_editorial_review_jobs j ON j.id=i.job_id WHERE i.episode_id IN(SELECT id FROM bad) AND coalesce(j.status,'unclaimed') NOT IN('ingested','aborted')) held_legacy,
 (SELECT count(*) FROM episode_enrichment_pilot_items WHERE episode_id IN(SELECT id FROM bad) AND status NOT IN('applied','failed','skipped')) held_pilot,
 (SELECT count(*) FROM person_relevance_batch_items WHERE episode_id IN(SELECT id FROM bad) AND status NOT IN('applied','failed','skipped')) held_person,
 (SELECT count(*) FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id IN(SELECT id FROM bad) AND status NOT IN('done','failed')) held_ai,
 (SELECT count(*) FROM promo_editorial_review_items i LEFT JOIN promo_editorial_review_jobs j ON j.id=i.job_id WHERE i.episode_id IN(SELECT id FROM bad) AND (i.job_id IS NULL OR coalesce(j.status,'missing') NOT IN('ingested','aborted') OR j.lease_until>now() OR i.status IN('selected','prepared','primary_done','reviewed'))) held_promo,
 (SELECT count(DISTINCT j.id) FROM promo_editorial_review_items i JOIN promo_editorial_review_jobs j ON j.id=i.job_id WHERE i.episode_id IN(SELECT id FROM bad) AND j.status NOT IN('ingested','aborted')) held_promo_jobs,
 (SELECT count(*) FROM existing_rss_quality_backfill_batches b WHERE b.status<>'done' AND EXISTS(SELECT 1 FROM bad WHERE id=ANY(b.episode_ids))) held_backfill,
 (SELECT count(*) FROM existing_rss_quality_backfill_priority p JOIN existing_rss_quality_backfill_runs r ON r.id=p.run_id WHERE p.episode_id IN(SELECT id FROM bad) AND r.state='running' AND p.ordinal>r.priority_cursor) pending_backfill_priority,
 (SELECT count(*) FROM existing_rss_quality_backfill_runs r CROSS JOIN bad WHERE r.state='running' AND r.phase='catalog' AND (r.catalog_cursor IS NULL OR bad.id>r.catalog_cursor)) possible_backfill_keyset;`;
process.stdout.write(sql+"\n");
