-- Applied owner-approved data-only CAS, 2026-12-03; no schema migration needed.
-- Reapplying is a no-op; a later owner source choice is not overwritten.
UPDATE public.podcasts
SET publisher_feed_url = 'https://www.youtube.com/feeds/videos.xml?playlist_id=UULFQntW_eIxUkKB9QVvA6YPcQ'
WHERE id = 'f7f80647-4cf9-4eab-8ec4-6d2cb0096b2d'
  AND slug = 'juhi-podcast-9ee9'
  AND publisher_feed_url = 'https://www.youtube.com/feeds/videos.xml?playlist_id=PL3vWFUHgGQ9NNC5xVyzeyYJTCpVX1TPYc';

-- Read-only postconditions: exactly one original row per publisher video, no audio.
SELECT id, guid, published_at, audio_url, youtube_url
FROM public.episodes
WHERE podcast_id = 'f7f80647-4cf9-4eab-8ec4-6d2cb0096b2d'
  AND guid IN ('yt:video:CsN3rzOfltc','yt:video:DuF-K42c5Jo',
               'yt:video:Nkya3PEnza0','yt:video:gWF7BkRF6Pg')
ORDER BY published_at, id;

-- Conditional rollback; episodes, primary RSS, locks and poll cadence stay untouched:
-- UPDATE public.podcasts
-- SET publisher_feed_url = 'https://www.youtube.com/feeds/videos.xml?playlist_id=PL3vWFUHgGQ9NNC5xVyzeyYJTCpVX1TPYc'
-- WHERE id = 'f7f80647-4cf9-4eab-8ec4-6d2cb0096b2d'
-- AND publisher_feed_url = 'https://www.youtube.com/feeds/videos.xml?playlist_id=UULFQntW_eIxUkKB9QVvA6YPcQ';