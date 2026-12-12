import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { budapestDay, dailyEditionLabel, formatRadarTime, isPublicationDay, shiftPublicationDay, type DailyEdition } from "@/lib/trendradarDaily";

const nf = new Intl.NumberFormat("hu-HU");
const rpc = supabase as unknown as {
  rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};

export default function TrendRadarDailyTop({ userId }: { userId: string | null }) {
  const [params, setParams] = useSearchParams();
  const today = budapestDay();
  const selected = params.get("nap") ?? "";
  const day = isPublicationDay(selected) && selected <= today ? selected : shiftPublicationDay(today, -1);
  const query = useQuery({
    queryKey: ["trendradar-daily-top", userId ?? "public", day],
    queryFn: async () => {
      const { data, error } = await rpc.rpc("trendradar_daily_top_v1", { p_day: day, p_limit: 10 });
      if (error) throw new Error(error.message);
      return data as DailyEdition;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const edition = query.data;
  return <section aria-label="Első napi toplista" className="space-y-4 rounded-xl border border-primary/25 bg-card p-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="text-xl font-semibold">Új epizódok első napi top 10</h2>
        <p className="mt-1 text-sm text-muted-foreground">A kiválasztott napon megjelent, igazolt epizódok nézettsége a saját első 24 órájuk körül.</p>
      </div>
      <label className="space-y-1 text-sm">Megjelenés napja · Budapest
        <Input type="date" aria-label="A toplista megjelenési napja" value={day} max={today} onChange={(event) => {
          if (!isPublicationDay(event.target.value) || event.target.value > today) return;
          const next = new URLSearchParams(params); next.set("nap", event.target.value); setParams(next, { replace: true });
        }} />
      </label>
    </div>
    {query.isLoading && <Skeleton className="h-28 w-full" />}
    {query.isError && <p role="alert" className="text-sm text-destructive">A napi toplista most nem tölthető be. A korábban elmentett mérések megmaradnak.</p>}
    {edition && <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <strong>{dailyEditionLabel(edition)}</strong>
        <span>{nf.format(edition.measured_count)} / {nf.format(edition.eligible_count)} igazolt epizód megmérve</span>
        {edition.waiting_count > 0 && <span>{nf.format(edition.waiting_count)} mérésre vár</span>}
        {edition.missed_count > 0 && <span className="font-medium text-destructive">{nf.format(edition.missed_count)} első napi mérés hiányzik</span>}
      </div>
      <p className="text-xs text-muted-foreground">A nap utolsó megjelenéseinek mérési ablaka: {formatRadarTime(edition.finalizes_at)}-ig.
        {edition.revision > 0 && <> {edition.revision}. kiadás · Mentve: {formatRadarTime(edition.edition_saved_at)}.</>}
        {" "}A később igazolt epizódok új kiadásba kerülnek; az eredeti nézettség és mérési idő megmarad.</p>
      {edition.pending_classification_count > 0 && <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
        Ezen a napon további {nf.format(edition.pending_classification_count)} csatornavideó besorolása vár ellenőrzésre. Ezek még nem számítanak igazolt podcast-epizódnak, így a lista a jelenleg igazolt mezőnyt mutatja.
      </p>}
      {!edition.rows.length && <p className="py-4 text-sm text-muted-foreground">Ehhez a naphoz még nincs megfelelő első napi mérés. A 24 óránál fiatalabb részek eredménye később érkezik.</p>}
      <ol className="space-y-2">
        {edition.rows.map((row) => <li key={row.youtube_video_id} className="grid grid-cols-[2rem_1fr] gap-3 rounded-lg border border-border/70 p-3 sm:grid-cols-[2rem_1fr_auto]">
          <div className="pt-1 text-lg font-semibold tabular-nums">{row.rank}.</div>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{row.podcast_title}</p>
            {row.episode_slug ? <Link to={`/podcast/${row.podcast_slug}/${row.episode_slug}`} className="font-medium hover:underline">{row.episode_title}</Link>
              : <a href={row.source_url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">{row.episode_title}</a>}
            <p className="mt-1 text-xs text-muted-foreground">Megjelent: {formatRadarTime(row.published_at)} · {row.source_type === "youtube" ? "Ellenőrzött YouTube-epizód" : "Katalógusban párosítva"}</p>
          </div>
          <div className="col-start-2 text-left sm:col-start-auto sm:text-right">
            <div className="text-xl font-semibold tabular-nums">{nf.format(row.view_count)}</div>
            <div className="text-xs text-muted-foreground">YouTube-nézés · {Math.floor(row.measurement_age_seconds / 3600)} óra {Math.floor(row.measurement_age_seconds % 3600 / 60)} percnél</div>
          </div>
        </li>)}
      </ol>
      {!!edition.previous_editions.length && <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">Korábbi kiadások</summary>
        <ul className="mt-2 space-y-1">{edition.previous_editions.map((previous) => <li key={previous.revision}>
          {previous.revision}. kiadás · {formatRadarTime(previous.saved_at)} · {previous.measured_count} megmért epizód
        </li>)}</ul>
      </details>}
    </>}
  </section>;
}
