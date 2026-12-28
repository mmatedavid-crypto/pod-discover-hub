import { useCatalogRequest } from "@/hooks/useCatalogRequest";
import { useCallback, useEffect } from "react";
import ListLoadError from "@/components/ListLoadError";
import Layout from "@/components/Layout";
import { PodcastCard, PodcastLite } from "@/components/PodcastCard";
import { supabase } from "@/integrations/supabase/client";
import { setSeo } from "@/lib/seo";

export default function NewPodcastsPage() {
  useEffect(() => {
    setSeo({
      title: "Új podcastok — Podiverzum",
      description: "A Podiverzum legfrissebben indexelt magyar podcastjai. A listát a minőség és a technikai megbízhatóság alapján állítjuk össze.",
    });

  }, []);

  const request = useCatalogRequest(useCallback(async () => {
    const { data, error } = await supabase
      .from("podcasts")
      .select("id,title,display_title,slug,summary,description,image_url,category,apple_url,spotify_url,youtube_url,website_url,featured,rss_status,podiverzum_rank,rank_label,created_at,language,language_decision")
      .not("rss_status", "in", "(failed,inactive)")
      .eq("language_decision", "accept_hungarian")
      .or("language.ilike.hu%,language.ilike.mag%")
      .order("created_at", { ascending: false, nullsFirst: false })
      .limit(60);
    if (error) throw error;
    return (data || []) as PodcastLite[];
  }, []));
  const items = request.data ?? [];

  return (
    <Layout>
      <div className="container mx-auto py-12 max-w-5xl">
        <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Frissen felfedezve</div>
        <h1 className="text-3xl font-semibold mt-2">Új podcastok</h1>
        <p className="text-muted-foreground mt-2 text-sm max-w-xl">
          A Podiverzum által nemrégiben felfedezett műsorok. A lista folyamatosan frissül.
        </p>
        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {items.map((p) => <PodcastCard key={p.id} p={p} />)}
        </div>
        {request.loading && <p role="status">Betöltés…</p>}
        {request.failed && <ListLoadError message="Az új műsorokat most nem sikerült betölteni." onRetry={request.retry} />}
        {request.data?.length === 0 && (
          <p className="text-muted-foreground mt-8">Jelenleg nincs új műsor. Nézz vissza később.</p>
        )}

      </div>
    </Layout>
  );
}
