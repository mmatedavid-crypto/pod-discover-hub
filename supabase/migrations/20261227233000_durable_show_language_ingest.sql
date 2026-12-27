-- Durable ingestion boundary. No existing content is modified by this migration.
-- Minimal exact provider identities are added only by a separately source-reviewed purge.
CREATE TABLE IF NOT EXISTS public.foreign_show_identity_blocks_v1 (
  identity_kind text NOT NULL CHECK (identity_kind IN ('spotify_show','apple_show')),
  identity_key text NOT NULL CHECK (length(identity_key) BETWEEN 1 AND 120),
  blocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(identity_kind,identity_key)
);
ALTER TABLE public.foreign_show_identity_blocks_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.foreign_show_identity_blocks_v1 FROM PUBLIC, anon, authenticated, readonly_codex, sandbox_exec;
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
REVOKE ALL ON FUNCTION public.skip_foreign_episode_ingest_v1() FROM PUBLIC, anon, authenticated, readonly_codex, sandbox_exec;
REVOKE ALL ON FUNCTION public.skip_blocked_podcast_feed_v1() FROM PUBLIC, anon, authenticated, readonly_codex, sandbox_exec;

-- Only new/transitioning catalogue states require source proof. Existing accepted rows
-- are never demoted by this guard; an explicit signed-in admin review is preserved.
CREATE OR REPLACE FUNCTION public.guard_new_hungarian_accept_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ev jsonb; words numeric:=0; titles numeric:=0; corpus numeric:=0; accents numeric:=0;
BEGIN
  IF TG_OP='UPDATE' AND OLD.language_decision='accept_hungarian' THEN
    IF NEW.language_decision='accept_hungarian' THEN NEW.is_hungarian:=true; RETURN NEW; END IF;
    IF NOT (coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false)
      OR coalesce((NEW.language_evidence->'manual_correction'->>'preserve_manual_decision'='true'
          AND NEW.language_evidence->'manual_correction'->>'verified_decision'=NEW.language_decision),false)) THEN
      -- A stale automatic writer cannot undo durable acceptance.
      RETURN NULL;
    END IF;
  END IF;
  IF NEW.language_decision IS DISTINCT FROM 'accept_hungarian' THEN
    NEW.is_hungarian := false;
    RETURN NEW;
  END IF;
  ev:=coalesce(NEW.language_evidence,'{}'::jsonb);
  IF ev->'manual_correction'->>'preserve_manual_decision'='true' AND ev->'manual_correction'->>'verified_decision'='accept_hungarian' THEN NEW.is_hungarian:=true; RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND auth.uid() IS NOT NULL AND public.has_role(auth.uid(),'admin'::public.app_role) THEN
    NEW.language_evidence:=ev||jsonb_build_object('manual_correction',jsonb_build_object('preserve_manual_decision',true,'verified_decision','accept_hungarian','source','signed_in_admin_review'));
    NEW.is_hungarian:=true;
    RETURN NEW;
  END IF;
  IF ev->>'hu_words_count' ~ '^[0-9]+(\.[0-9]+)?$' THEN words:=(ev->>'hu_words_count')::numeric; END IF;
  IF ev->>'episode_titles_count' ~ '^[0-9]+(\.[0-9]+)?$' THEN titles:=(ev->>'episode_titles_count')::numeric; END IF;
  IF ev->>'corpus_length' ~ '^[0-9]+(\.[0-9]+)?$' THEN corpus:=(ev->>'corpus_length')::numeric; END IF;
  IF ev->>'hu_accent_ratio' ~ '^[0-9]+(\.[0-9]+)?$' THEN accents:=(ev->>'hu_accent_ratio')::numeric; END IF;
  IF (titles>=3 AND (words>=3 OR accents>0.02)) OR (words>=3 AND corpus>=200)
     OR (ev->'ai'->>'lang'='hu' AND ev->'ai'->>'content_proof'='true') THEN
    NEW.is_hungarian:=true;
    RETURN NEW;
  END IF;
  NEW.language_decision:='review_uncertain';
  NEW.is_hungarian:=false;
  NEW.language_rejection_reason:='insufficient_hungarian_content';
  RETURN NEW;
END $$;
CREATE TRIGGER a_guard_new_hungarian_accept BEFORE INSERT OR UPDATE OF language_decision,is_hungarian
ON public.podcasts FOR EACH ROW EXECUTE FUNCTION public.guard_new_hungarian_accept_v1();
REVOKE ALL ON FUNCTION public.guard_new_hungarian_accept_v1() FROM PUBLIC, anon, authenticated, readonly_codex, sandbox_exec;

-- Restrictive policies apply in addition to old permissive public reads. Admin
-- moderation is preserved; service_role and readonly_codex remain unaffected.
CREATE POLICY catalogue_hu_podcasts_select_v1 ON public.podcasts AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING ((is_hungarian AND language_decision='accept_hungarian') OR (SELECT public.has_role(auth.uid(),'admin'::public.app_role)));
CREATE POLICY catalogue_hu_episodes_select_v1 ON public.episodes AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=episodes.podcast_id AND p.is_hungarian AND p.language_decision='accept_hungarian')
 OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY catalogue_hu_cards_select_v1 ON public.episode_cards AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=episode_cards.podcast_id AND p.is_hungarian AND p.language_decision='accept_hungarian')
 OR public.has_role(auth.uid(),'admin'::public.app_role));

-- Security-definer views bypass table RLS: answer snippets need the same live parent gate.
CREATE OR REPLACE VIEW public.episode_answers_public AS
SELECT a.id,a.episode_id,a.anchor,a."position",a.question,a.answer,a.speaker,a.start_sec,a.end_sec,
 a.timestamp_status,a.youtube_video_id,a.sensitive_domain,a.content_version,p.pilot_group
FROM public.episode_answers a
JOIN public.episode_answer_pilot p ON p.episode_id=a.episode_id AND p.pilot_group='treatment'
JOIN public.app_settings s ON s.key='episode_answers_pilot'
WHERE a.status='published' AND a.content_version=COALESCE(s.value->>'content_version','qa-v1')
 AND COALESCE((s.value->>'enabled')::boolean,false)
 AND EXISTS(SELECT 1 FROM public.episodes e JOIN public.podcasts sh ON sh.id=e.podcast_id
   WHERE e.id=a.episode_id AND sh.is_hungarian AND sh.language_decision='accept_hungarian');
