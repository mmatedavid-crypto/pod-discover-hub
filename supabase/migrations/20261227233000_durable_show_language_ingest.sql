-- Durable ingestion boundary. No existing content is modified by this migration.
-- Minimal exact provider identities are added only by a separately source-reviewed purge.
CREATE TABLE IF NOT EXISTS public.foreign_show_identity_blocks_v1 (
  identity_kind text NOT NULL CHECK (identity_kind IN ('spotify_show','apple_show')),
  identity_key text NOT NULL CHECK (length(identity_key) BETWEEN 1 AND 120),
  blocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(identity_kind,identity_key)
);
ALTER TABLE public.foreign_show_identity_blocks_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.foreign_show_identity_blocks_v1 FROM PUBLIC, anon, authenticated, readonly_codex;
GRANT SELECT, INSERT, DELETE ON public.foreign_show_identity_blocks_v1 TO service_role;

CREATE OR REPLACE FUNCTION public.skip_blocked_podcast_feed_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE apple_key text;
BEGIN
  IF NEW.rss_url IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.podcast_feed_blocklist b WHERE b.rss_url_key = public.feed_url_key_v1(NEW.rss_url)
  ) THEN RETURN NULL; END IF;
  IF NEW.publisher_feed_url IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.podcast_feed_blocklist b WHERE b.rss_url_key = public.feed_url_key_v1(NEW.publisher_feed_url)
  ) THEN RETURN NULL; END IF;
  apple_key := substring(NEW.apple_url from '/id([0-9]+)(?:[/?#]|$)');
  IF EXISTS (SELECT 1 FROM public.foreign_show_identity_blocks_v1 b
      WHERE (b.identity_kind='spotify_show' AND b.identity_key=NEW.spotify_id)
         OR (b.identity_kind='apple_show' AND b.identity_key=apple_key)) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_skip_blocked_podcast_feed ON public.podcasts;
CREATE TRIGGER trg_skip_blocked_podcast_feed BEFORE INSERT OR UPDATE OF rss_url,publisher_feed_url,spotify_id,apple_url
ON public.podcasts FOR EACH ROW EXECUTE FUNCTION public.skip_blocked_podcast_feed_v1();

CREATE OR REPLACE FUNCTION public.skip_foreign_episode_ingest_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE decision text;
BEGIN
  SELECT p.language_decision INTO decision FROM public.podcasts p WHERE p.id=NEW.podcast_id FOR SHARE;
  IF NOT FOUND OR decision IN ('reject_foreign','confirmed_foreign','reject_non_hungarian') THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a_skip_foreign_episode_ingest ON public.episodes;
CREATE TRIGGER a_skip_foreign_episode_ingest BEFORE INSERT OR UPDATE OF podcast_id
ON public.episodes FOR EACH ROW EXECUTE FUNCTION public.skip_foreign_episode_ingest_v1();
REVOKE ALL ON FUNCTION public.skip_foreign_episode_ingest_v1() FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.skip_blocked_podcast_feed_v1() FROM PUBLIC, anon, authenticated, readonly_codex;
