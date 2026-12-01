ALTER TABLE public.episode_canonical_mappings DROP CONSTRAINT episode_canonical_mappings_match_method_check;
ALTER TABLE public.episode_canonical_mappings ADD CONSTRAINT episode_canonical_mappings_match_method_check CHECK (match_method IN ('exact_guid','exact_audio_url','exact_publisher_episode'));
ALTER TABLE public.podcasts ADD COLUMN IF NOT EXISTS feed_reconciliation jsonb;
COMMENT ON COLUMN public.podcasts.feed_reconciliation IS 'Bounded registered publisher-feed identity check; unavailable and conditional-not-modified are not proof of current publisher coverage.';
COMMENT ON COLUMN public.episode_canonical_mappings.match_method IS 'exact_publisher_episode requires corroborated same production and exact nonempty publisher page + title + UTC day; never title-only syndication matching.';