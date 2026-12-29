-- Atomic prospective source admission. Both previously rehearsed bodies are unchanged.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '7s';
-- Prospective-only, exact publisher news feed fence. Does not mutate existing data.
-- Do not block gondola.hu domain, genuine publisher RSS or existing genuine episodes.
CREATE OR REPLACE FUNCTION public.reject_gondola_news_feed_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF public.feed_url_key_v1(NEW.rss_url) IN ('https://gondola.hu/gondola.rss','http://gondola.hu/gondola.rss')
      OR public.feed_url_key_v1(NEW.publisher_feed_url) IN ('https://gondola.hu/gondola.rss','http://gondola.hu/gondola.rss') THEN
      RAISE EXCEPTION 'reviewed_non_podcast_news_feed' USING ERRCODE='23514';
    END IF;
  ELSE
    IF (NEW.rss_url IS DISTINCT FROM OLD.rss_url AND public.feed_url_key_v1(NEW.rss_url) IN ('https://gondola.hu/gondola.rss','http://gondola.hu/gondola.rss'))
      OR (NEW.publisher_feed_url IS DISTINCT FROM OLD.publisher_feed_url AND public.feed_url_key_v1(NEW.publisher_feed_url) IN ('https://gondola.hu/gondola.rss','http://gondola.hu/gondola.rss')) THEN
      RAISE EXCEPTION 'reviewed_non_podcast_news_feed' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reject_gondola_news_feed_v1 BEFORE INSERT OR UPDATE OF rss_url,publisher_feed_url ON public.podcasts
FOR EACH ROW EXECUTE FUNCTION public.reject_gondola_news_feed_v1();

CREATE OR REPLACE FUNCTION public.reject_gondola_article_episode_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  IF NEW.podcast_id='d96406cc-ea69-44b6-8ef8-d3bd2a401a34'::uuid
     AND NEW.guid ~ '^https?://gondola[.]hu/(hirek|cikkek)/[0-9]+$'
     AND nullif(btrim(NEW.audio_url),'') IS NULL
     AND nullif(btrim(NEW.youtube_url),'') IS NULL
     AND NEW.youtube_video_id IS NULL
     AND nullif(btrim(NEW.spotify_url),'') IS NULL
     AND nullif(btrim(NEW.apple_url),'') IS NULL THEN
    -- Existing article rows are not changed here. A fresh insertion/reassignment
    -- would extend the contaminated corpus and may trigger more paid processing.
    IF TG_OP='UPDATE' AND NEW.podcast_id IS NOT DISTINCT FROM OLD.podcast_id
      AND NEW.guid IS NOT DISTINCT FROM OLD.guid THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'reviewed_non_podcast_news_article' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reject_gondola_article_episode_v1 BEFORE INSERT OR UPDATE OF podcast_id,guid ON public.episodes
FOR EACH ROW EXECUTE FUNCTION public.reject_gondola_article_episode_v1();

REVOKE ALL ON FUNCTION public.reject_gondola_news_feed_v1() FROM PUBLIC,anon,authenticated,readonly_codex;
REVOKE ALL ON FUNCTION public.reject_gondola_article_episode_v1() FROM PUBLIC,anon,authenticated,readonly_codex;

-- R32 INFOSTART EXACT SOURCE BODY
-- Prospective exact mixed-news admission. Existing rows remain unchanged.
ALTER TABLE public.episodes ADD COLUMN publisher_media_admission_v1 jsonb;

CREATE OR REPLACE FUNCTION public.require_infostart_news_media_admission_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE scoped boolean; proof jsonb; kind text; evidence text; media text;
BEGIN
  IF TG_OP='UPDATE' AND NEW.podcast_id IS NOT DISTINCT FROM OLD.podcast_id THEN
    RETURN NEW; -- Existing episodes, enrichment and later legitimate repair unchanged.
  END IF;
  SELECT NEW.podcast_id='0ea2df6e-2c58-4b86-8125-26e03af56467'::uuid
    OR EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=NEW.podcast_id
      AND public.feed_url_key_v1(p.rss_url) IN ('http://infostart.hu/24ora/rss','https://infostart.hu/24ora/rss'))
    INTO scoped;
  IF NOT scoped THEN RETURN NEW; END IF;
  proof:=NEW.publisher_media_admission_v1;
  IF proof IS NULL OR jsonb_typeof(proof)<>'object'
    OR proof->>'source' IS DISTINCT FROM 'infostart_news_item_v1'
    OR proof->>'source_feed' IS DISTINCT FROM 'https://infostart.hu/24ora/rss'
    OR proof->>'article_guid' IS DISTINCT FROM NEW.guid
    OR NEW.guid IS NULL OR NEW.episode_url IS DISTINCT FROM NEW.guid
    OR NEW.guid !~ '^https://infostart[.]hu/[^#[:space:]]+$'
    OR nullif(btrim(NEW.spotify_url),'') IS NOT NULL OR nullif(btrim(NEW.apple_url),'') IS NOT NULL THEN
    RAISE EXCEPTION 'infostart_news_requires_positive_publisher_media_evidence' USING ERRCODE='23514';
  END IF;
  kind:=proof->>'media_kind'; evidence:=proof->>'evidence'; media:=proof->>'media_url';
  IF media IS NULL OR media='' OR kind IS NULL OR evidence IS NULL THEN
    RAISE EXCEPTION 'infostart_news_requires_positive_publisher_media_evidence' USING ERRCODE='23514';
  END IF;
  IF kind='youtube' THEN
    IF evidence='rss_html_youtube_embed'
      AND NEW.audio_url IS NULL
      AND NEW.youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'
      AND NEW.youtube_url='https://www.youtube.com/watch?v='||NEW.youtube_video_id
      AND media=NEW.youtube_url THEN RETURN NEW; END IF;
  ELSIF kind IN ('audio','video_file') THEN
    IF evidence IN ('rss_enclosure','rss_media_content','rss_html_media')
      AND media=NEW.audio_url
      AND nullif(btrim(NEW.youtube_url),'') IS NULL AND NEW.youtube_video_id IS NULL
      AND (
        (kind='audio' AND (
         media ~ '^https://dts[.]podtrac[.]com/redirect[.]mp3/audio[.]infostart[.]hu/archive/audio/[A-Za-z0-9]+/[A-Za-z0-9]+[.]mp3$'
         OR media ~ '^https://audio[.]infostart[.]hu/archive/audio/[A-Za-z0-9]+/[A-Za-z0-9]+[.]mp3$'
         OR media ~ '^https://infostart[.]hu/assets/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.](mp3|m4a|aac|ogg|opus|wav)$'))
        OR (kind='video_file' AND media ~ '^https://infostart[.]hu/assets/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.](mp4|webm|m4v)$')
      ) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'infostart_news_requires_positive_publisher_media_evidence' USING ERRCODE='23514';
END $$;

CREATE TRIGGER require_infostart_news_media_admission_v1
BEFORE INSERT OR UPDATE OF podcast_id ON public.episodes
FOR EACH ROW EXECUTE FUNCTION public.require_infostart_news_media_admission_v1();
REVOKE ALL ON FUNCTION public.require_infostart_news_media_admission_v1() FROM PUBLIC,anon,authenticated,readonly_codex;
