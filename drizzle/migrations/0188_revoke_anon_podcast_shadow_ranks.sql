REVOKE ALL ON TABLE public.podcast_shadow_ranks FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.podcast_shadow_ranks TO authenticated;
GRANT ALL ON TABLE public.podcast_shadow_ranks TO service_role;