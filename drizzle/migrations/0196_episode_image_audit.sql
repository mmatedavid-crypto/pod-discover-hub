CREATE TABLE public.episode_image_audit (
  episode_id uuid PRIMARY KEY,
  checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  checked_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.episode_image_audit TO anon, authenticated;
GRANT ALL ON public.episode_image_audit TO service_role;
ALTER TABLE public.episode_image_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Image measurements are public" ON public.episode_image_audit FOR SELECT TO anon, authenticated USING (true);