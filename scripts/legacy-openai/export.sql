-- PostgreSQL. Csak olvasási jogosultságú kapcsolattal, lehetőleg pillanatképen.
-- A psql -X -qAt -v cursor_id=... beállításával futtatandó. UUID-kurzor, legfeljebb 500 sor.
WITH page AS MATERIALIZED (
 SELECT e.id,e.podcast_id,e.title,e.display_title,e.description,e.published_at,e.ai_summary,e.ai_summary_source,
        e.entity_extraction_evidence->>'source' AS protection,e.is_prefetch_placeholder
 FROM public.episodes e
 WHERE e.ai_enriched_at<'2026-12-21 00:00+01' and nullif(btrim(e.ai_summary),'') is not null and (e.ai_summary_source is null or e.ai_summary_source in ('description','transcript')) and e.is_prefetch_placeholder is not true
 AND e.id > :'cursor_id'::uuid
 ORDER BY e.id LIMIT 500
)
SELECT row_to_json(b)::text FROM (
 SELECT e.*,p.title AS show,p.display_title AS show_display,c.episode_id IS NOT NULL AS has_row,
        c.cleaner_method,c.quality_status,public.clean_text_content_hash(c.cleaned_text) AS clean_hash,c.cleaned_text,
        t.id AS tid,t.content_hash AS transcript_hash,left(t.transcript,4800) AS transcript
 FROM page e JOIN public.podcasts p ON p.id=e.podcast_id
 LEFT JOIN public.episode_clean_text c ON c.episode_id=e.id
 LEFT JOIN LATERAL (
     SELECT id,transcript,content_hash FROM public.episode_transcripts
     WHERE episode_id=e.id AND status='ok' ORDER BY created_at DESC,id DESC LIMIT 1
 ) t ON true
 ORDER BY e.id
) b;
