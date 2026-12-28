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

REVOKE ALL ON FUNCTION public.reject_gondola_news_feed_v1() FROM PUBLIC,anon,authenticated,readonly_codex,sandbox_exec;
REVOKE ALL ON FUNCTION public.reject_gondola_article_episode_v1() FROM PUBLIC,anon,authenticated,readonly_codex,sandbox_exec;
