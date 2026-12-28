import { categoryLabel } from "@/lib/categoryLabels";
import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Download, ExternalLink, Radar, Search } from "lucide-react";
import Layout from "@/components/Layout";
import { setSeo } from "@/lib/seo";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { SPIKE_PRIOR, MIN_COMPARATORS } from "@/lib/trendradarScoring";
import TrendRadarDailyTop from "@/components/trendradar/TrendRadarDailyTop";
import TrendRadarScheduleHealth from "@/components/trendradar/TrendRadarScheduleHealth";
import TrendRadarVideoReview from "@/components/trendradar/TrendRadarVideoReview";

type Coverage = {
  eligible_links: number; eligible_videos: number; eligible_podcasts: number; hu_podcasts_total: number;
  snapshot_rows: number; videos_observed_today: number; videos_observed_7d: number; podcasts_with_data: number;
  first_observed_on: string | null; last_observed_at: string | null; history_days: number;
  last_run_at: string | null; last_complete_cycle: string | null; pending_today: number | null;
  last_run_had_error: boolean; approved: boolean; retention_days: number;
  discovery?: {
    discovery_unhealthy: boolean; collection_unhealthy: boolean; watched_channels: number; subscriptions_verified: number; subscriptions_failed: number;
    feed_fresh_channels: number; feed_overdue_channels: number; feed_interval_minutes: number;
    videos_unmatched_30d: number; videos_waiting_identity_check: number;
    video_first_measurements: number; video_first_measurements_unmatched: number; attached_to_episodes: number;
    d1_eligible: number; d1_captured: number; d1_missed: number; d1_settling_hours: number;
    discovery_latency_median_minutes: number | null; discovery_latency_videos: number;
    last_collection_run_at: string | null; last_discovery_run_at: string | null; last_measurement_at: string | null;
  };
};
type RawRow = {
  youtube_video_id: string; youtube_title: string | null; youtube_published_at: string; view_count: number; observed_at: string;
  podcast_title: string; podcast_slug: string; episode_title: string; episode_slug: string; category: string | null;
};
type RankRow = RawRow & { views_at_window: number; baseline_median: number; comparators: number; observed_ratio: number | null; extra_views: number; spike_score: number };

const nf = new Intl.NumberFormat("hu-HU");
const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString("hu-HU", { dateStyle: "medium", timeStyle: "short" }) : "—");
const fmtDay = (s?: string | null) => (s ? new Date(s).toLocaleDateString("hu-HU", { dateStyle: "medium" }) : "—");
const rpc = (fn: string, args?: Record<string, unknown>): Promise<{ data: any; error: any }> =>
  (supabase as any).rpc(fn, args) as Promise<{ data: any; error: any }>;

function downloadCsv(rows: Record<string, unknown>[], name: string) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [cols.join(";"), ...rows.map((r) => cols.map((c) => esc(r[c])).join(";"))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-4" title={hint}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-[11px] leading-snug text-muted-foreground">{hint}</div>}
    </div>
  );
}

export default function TrendRadarPage() {
  const [sp, setSp] = useSearchParams();
  const days = sp.get("napok") === "7" ? 7 : 30;
  const q = sp.get("q") ?? "";
  const setParam = (k: string, v: string | null) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };

  useEffect(() => {
    setSeo({ title: "TrendRadar – YouTube-nézettség magyar podcastokra | Podiverzum", description: "B2B mérés: nyilvános YouTube-nézettség a Podiverzum által igazolt magyar podcast-epizódokra.", noindex: true });
  }, []);

  const cov = useQuery({
    queryKey: ["trendradar-coverage"],
    queryFn: async () => { const { data, error } = await rpc("trendradar_coverage_v1"); if (error) throw error; return data as Coverage; },
    staleTime: 60_000,
  });
  const { user, loading: authLoading } = useAuth();
  const access = useQuery({
    queryKey: ["trendradar-ranking-access", user?.id ?? "anonymous"],
    enabled: !authLoading,
    queryFn: async () => {
      const { data, error } = await rpc("trendradar_can_rank_v1");
      if (error) throw error;
      return data === true;
    },
  });
  const approved = access.data === true;

  const raw = useQuery({
    queryKey: ["trendradar-raw", days, q],
    enabled: cov.isSuccess && !authLoading && access.isSuccess && !approved,
    queryFn: async () => {
      const { data, error } = await rpc("trendradar_raw_recent_v1", { p_days: days, p_search: q || null, p_limit: 100, p_offset: 0 });
      if (error) throw error; return (data ?? []) as RawRow[];
    },
  });
  const rank = useQuery({
    queryKey: ["trendradar-rank", days, q],
    enabled: approved,
    queryFn: async () => {
      const { data, error } = await rpc("trendradar_ranking_v1", { p_window: 7, p_period_days: days, p_search: q || null, p_limit: 100 });
      if (error) throw error; return (data ?? []) as RankRow[];
    },
  });
  const rows: RawRow[] = (approved ? rank.data : raw.data) ?? [];
  const list = approved ? rank : raw;
  const c = cov.data;

  return (
    <Layout>
      <section className="border-b border-border/70 bg-background">
        <div className="container mx-auto py-8 sm:py-12">
          <Link to="/intelligence" className="text-xs text-muted-foreground hover:text-foreground">← Podiverzum Intelligence</Link>
          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            <Radar className="h-3.5 w-3.5" /> TrendRadar · B2B
          </div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Mely magyar podcast-epizódok mozdulnak meg YouTube-on?</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            A YouTube-videók 1, 3, 7 és 30 napos nézettsége: a megerősített magyar csatornák új videóit már az epizód párosítása előtt figyeljük. A listába csak igazolt podcast-epizódok kerülnek.
            Forrás: YouTube nézettség, nem a Podiverzum saját forgalma.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">Nem listázott tesztoldal. A kísérleti kiugrás-rangsort bejelentkezett adminként használhatod; más látogatók csak a nyers mérési adatokat látják.</p>
        </div>
      </section>

      <div className="container mx-auto space-y-8 py-8">
        {cov.isError && <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">Az állapotadatok most nem tölthetők be. Próbáld újra később.</div>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cov.isLoading ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />) : c && <>
            <Stat label="Figyelt videók" value={nf.format(c.eligible_videos)} hint={`${nf.format(c.eligible_links)} igazolt epizód–videó párosítás`} />
            <Stat label="Podcastok YouTube-adattal" value={`${nf.format(c.eligible_podcasts)}`} hint={`a ${nf.format(c.hu_podcasts_total)} magyar podcastból igazolt YouTube-párral`} />
            <Stat label="Ma mért videók" value={nf.format(c.videos_observed_today)} hint={c.pending_today != null ? `ma még hátra: ${nf.format(c.pending_today)}` : undefined} />
            <Stat label="Mért podcastok" value={nf.format(c.podcasts_with_data)} hint="legalább egy pillanatképpel" />
            <Stat label="Mérési napok" value={nf.format(c.history_days)} hint={`első: ${fmtDay(c.first_observed_on)}`} />
            <Stat label="Utolsó gyűjtés" value={fmtDate(c.last_run_at)} hint={c.last_run_had_error ? "az utolsó futás hibát jelzett, a következő folytatja" : "5 percenként ellenőrizzük az esedékes mérföldköveket"} />
            <Stat label="Utolsó tényleges mérés" value={fmtDate(c.discovery?.last_measurement_at ?? c.last_observed_at)} hint="valódi megfigyelés, nem ütemezési visszajelzés" />
            <Stat label="Adatmegőrzés" value={c.retention_days >= 36500 ? "Korlátlan" : `${c.retention_days} nap`} hint={c.retention_days >= 36500 ? "a mérések nem törlődnek" : "régebbi pillanatképek automatikusan törlődnek"} />
          </>}
        </div>

        {c?.discovery && (
          <section aria-label="Korai videófelfedezés" className="space-y-3">
            <h2 className="text-lg font-semibold">Korai videófelfedezés</h2>
            {(c.discovery.discovery_unhealthy || c.discovery.collection_unhealthy) && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">A felfedezés vagy mérés két egymást követő hibát, elakadt futást vagy késést mutat. A meglévő adatok megmaradnak; a következő korlátozott futás újrapróbálkozik.</p>}
            <p className="text-xs text-muted-foreground">Csak összesített működési adatok. A még nem párosított videók nem lesznek automatikusan podcastok vagy rangsorolt epizódok.</p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Figyelt csatornák" value={nf.format(c.discovery.watched_channels)} hint="igazolt magyar műsorok megerősített YouTube-csatornái" />
              <Stat label="Google által visszaigazolt értesítések" value={`${nf.format(c.discovery.subscriptions_verified)} / ${nf.format(c.discovery.watched_channels)}`} hint={`${nf.format(c.discovery.subscriptions_failed)} sikertelen vagy lejárt; a kérést nem számoljuk visszaigazolásnak`} />
              <Stat label="Frissen ellenőrzött csatornák" value={`${nf.format(c.discovery.feed_fresh_channels)} / ${nf.format(c.discovery.watched_channels)}`} hint={`${nf.format(c.discovery.feed_overdue_channels)} elavult vagy még nem ellenőrzött; cél: ${c.discovery.feed_interval_minutes} perc (25 perces elosztás + legfeljebb 5 perc ütemezés)`} />
              <Stat label="Még nem párosított videók" value={nf.format(c.discovery.videos_unmatched_30d)} hint={`${nf.format(c.discovery.videos_waiting_identity_check)} videó a videóazonosító és a nyilvános elérhetőség ellenőrzésére vár`} />
              <Stat label="Videóalapú mérések" value={nf.format(c.discovery.video_first_measurements)} hint={`${nf.format(c.discovery.video_first_measurements_unmatched)} még epizód nélkül; ${nf.format(c.discovery.attached_to_episodes)} epizódhoz rendelve vagy egyező, eredeti időponttal és számmal`} />
              <Stat label="D1-lefedettség" value={c.discovery.d1_eligible > 0 ? `${nf.format(c.discovery.d1_captured)} / ${nf.format(c.discovery.d1_eligible)}` : "Mérés alatt"} hint={c.discovery.d1_eligible > 0 ? `Az elmúlt 7 napban frissen felfedezett videók közül azok, amelyeknek az egynapos mérési ablaka (${c.discovery.d1_settling_hours} óra) már lezárult. ${nf.format(c.discovery.d1_missed)} lekésett. Ez arány, nem az összes eddig mentett egynapos mérés száma.` : `Még nincs lezárt időablak: a frissen felfedezett videók egynapos mérési ablaka (${c.discovery.d1_settling_hours} óra) még nem zárult le. Ez arány lesz, nem az összes eddig mentett egynapos mérés száma.`} />
              <Stat label="Felfedezés medián késése" value={c.discovery.discovery_latency_median_minutes == null ? "—" : `${nf.format(c.discovery.discovery_latency_median_minutes)} perc`} hint={`${nf.format(c.discovery.discovery_latency_videos)} új normál feltöltés alapján; az indulás előtti archívum nélkül`} />
              <Stat label="Utolsó sikeres felfedező futás" value={fmtDate(c.discovery.last_discovery_run_at)} hint="a valóban befejezett munkafolyamat időpontja" />
            </div>
          </section>
        )}

        {user && <TrendRadarScheduleHealth userId={user.id} />}
        {approved && <TrendRadarDailyTop userId={user?.id ?? null} />}
        {user && <TrendRadarVideoReview userId={user.id} />}

        <section>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold">{approved ? "Relatív kiugrások" : "Friss videók nyers nézettsége"}</h2>
              <p className="text-sm text-muted-foreground">{approved ? "Stabilizált kiugrás szerint, műsoronként egy találat." : "Megjelenés szerint, legújabb elöl. Az utolsó mért nyilvános nézetszám."}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="inline-flex rounded-lg border border-border p-0.5" role="group" aria-label="Időszak">
                {[7, 30].map((d) => (
                  <button key={d} onClick={() => setParam("napok", d === 30 ? null : "7")} aria-pressed={days === d}
                    className={`rounded-md px-3 py-1.5 text-sm ${days === d ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{d} nap</button>
                ))}
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input aria-label="Keresés podcastra vagy epizódra" placeholder="Podcast vagy epizód" defaultValue={q} className="w-56 pl-8"
                  onKeyDown={(e) => { if (e.key === "Enter") setParam("q", (e.target as HTMLInputElement).value.trim() || null); }} />
              </div>
              <Button variant="outline" size="sm" className="h-10" disabled={!rows.length}
                onClick={() => downloadCsv(rows.map((r: any) => ({
                  podcast: r.podcast_title, epizod: r.episode_title, youtube_cim: r.youtube_title, megjelenes: r.youtube_published_at,
                  ...(approved ? { nezettseg_7nap: r.views_at_window, alap_median: r.baseline_median, osszehasonlito: r.comparators, arany: r.observed_ratio, tobblet: r.extra_views, kiugras: r.spike_score }
                               : { nezettseg: r.view_count, mert: r.observed_at }),
                  youtube: `https://www.youtube.com/watch?v=${r.youtube_video_id}`, podiverzum: `https://podiverzum.hu/podcast/${r.podcast_slug}/${r.episode_slug}`,
                  forras: "YouTube nyilvános nézettség",
                })), `trendradar-${approved ? "kiugrasok" : "nyers"}-${days}nap.csv`)}>
                <Download className="mr-1.5 h-4 w-4" /> CSV
              </Button>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {list.isLoading && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
            {(list.isError || access.isError) && <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"><AlertTriangle className="h-4 w-4" /> A lista most nem tölthető be.</div>}
            {list.isSuccess && !rows.length && (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                <Activity className="mx-auto mb-2 h-5 w-5" />
                {q ? "Erre a keresésre nincs mért videó ebben az időszakban." : approved ? "Adatgyűjtés folyamatban: még nincs elég azonos korú mérés a kiugrás számításához." : "Adatgyűjtés folyamatban: ebben az időszakban még nincs mért videó."}
              </div>
            )}
            {rows.map((r: any) => (
              <article key={r.youtube_video_id} className="grid gap-2 rounded-xl border border-border/70 bg-card p-4 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">{r.podcast_title}{r.category ? ` · ${categoryLabel(r.category)}` : ""} · {fmtDay(r.youtube_published_at)}</div>
                  <Link to={`/podcast/${r.podcast_slug}/${r.episode_slug}`} className="mt-0.5 block truncate font-medium hover:underline">{r.episode_title}</Link>
                  <a href={`https://www.youtube.com/watch?v=${r.youtube_video_id}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                    YouTube-videó <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="text-left sm:text-right">
                  {approved ? (<>
                    <div className="text-2xl font-semibold tabular-nums" title="Stabilizált kiugrás">{Number(r.spike_score).toFixed(2)}×</div>
                    <div className="text-xs text-muted-foreground">{nf.format(r.views_at_window)} nézés 7 napnál · alap {nf.format(Math.round(r.baseline_median))} ({r.comparators} rész)</div>
                  </>) : (<>
                    <div className="text-xl font-semibold tabular-nums">{nf.format(r.view_count)}</div>
                    <div className="text-xs text-muted-foreground">YouTube-nézés · mérve {fmtDate(r.observed_at)}</div>
                  </>)}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="grid gap-4 rounded-xl border border-border/70 bg-card p-5 text-sm leading-relaxed lg:grid-cols-2">
          <div>
            <h2 className="text-base font-semibold">Módszertan</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Csak igazolt magyar podcast-epizódok számítanak: katalógusban párosított részek vagy külön ellenőrzött YouTube-epizódok. Egy csatorna többi feltöltése ettől még nem kerül automatikusan a toplistába.</li>
              <li>Egy videó nyilvános nézetszámát a közzététel után 1, 3, 7 és 30 nappal rögzítjük a YouTube hivatalos adatfelületéről, MI nélkül. Öt percenként ellenőrizzük, melyik mérés esedékes; egy mérés a saját időpontja utáni 60 percben készülhet el, utána kimarad, és nem pótoljuk későbbi számmal.</li>
              <li>Törölt, privát vagy elrejtett nézetszámú videóhoz nem rögzítünk számot.</li>
              <li>A témák és szereplők csak a katalógus ellenőrzött adataiból jönnek; az okot nem találgatjuk.</li>
            </ul>
          </div>
          <div>
            <h2 className="text-base font-semibold">Kísérleti kiugrás-számítás</h2>
            <p className="mt-2 text-muted-foreground">
              Egy epizód 7 napos (±1 nap) nézetszámát ugyanannak a műsornak az előző 8–12, legalább 10 perces részének azonos korú mediánjához mérjük.
              Stabilizált kiugrás = (nézés + {SPIKE_PRIOR}) / (alapmedián + {SPIKE_PRIOR}); ez tompítja a kis számok zaját. Legalább {MIN_COMPARATORS} összehasonlító rész és valódi többletnézés kell,
              különben „adatgyűjtés folyamatban”. A rangsor nem az abszolút nézettségen alapul, így a kisebb műsorok kiugrásai is látszanak. Jelenleg csak YouTube-adat szerepel.
            </p>
          </div>
        </section>
      </div>
    </Layout>
  );
}
