import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatRadarTime } from "@/lib/trendradarDaily";

interface RunnerHealth {
  runner: string; expected: number; completed: number; recovered: number; paused: number;
  exhausted: number; overdue: number; in_progress: number; last_completed_at: string | null;
  max_completion_delay_seconds: number | null;
}
interface ScheduleHealth { enabled: boolean; last_tick_at: string | null; watchdog_stale: boolean; runners: RunnerHealth[] }
const client = supabase as unknown as { rpc: (name: string) => Promise<{ data: unknown; error: { message: string } | null }> };

export default function TrendRadarScheduleHealth({ userId }: { userId: string }) {
  const allowed = useQuery({
    queryKey: ["trendradar-review-access", userId],
    queryFn: async () => { const { data, error } = await client.rpc("trendradar_review_allowed_v1"); if (error) throw new Error(error.message); return data === true; },
  });
  const health = useQuery({
    queryKey: ["trendradar-schedule-health", userId], enabled: allowed.data === true,
    queryFn: async () => { const { data, error } = await client.rpc("trendradar_schedule_health_admin_v1"); if (error) throw new Error(error.message); return data as ScheduleHealth; },
    refetchInterval: 30_000,
  });
  if (!allowed.data) return null;
  const data = health.data;
  const unhealthy = data && (!data.enabled || data.watchdog_stale || data.runners.some((runner) => runner.overdue > 0 || runner.exhausted > 0));
  return <section aria-label="Ütemezett futások ellenőrzése" className={`space-y-3 rounded-xl border p-5 ${unhealthy ? "border-destructive/50 bg-destructive/5" : "border-border/70 bg-card"}`}>
    <h2 className="text-lg font-semibold">Ütemezett futások · utolsó 24 óra</h2>
    <p className="text-xs text-muted-foreground">Minden tervezett időpontot a valóban befejezett feldolgozással vetünk össze. Az elküldött kérés önmagában nem számít sikernek.</p>
    {health.isError && <p role="alert" className="text-sm text-destructive">A futások állapota most nem ellenőrizhető.</p>}
    {data && <>
      {unhealthy && <p role="alert" className="text-sm font-medium text-destructive">
        {!data.enabled ? "Az automatikus pótlás nincs bekapcsolva." : data.watchdog_stale ? "Az ütemezés ellenőrzése késik. Beavatkozás szükséges." : "Van késő vagy sikertelen futás. A még újrapróbálható időpontokat a rendszer automatikusan pótolja."}
      </p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr className="border-b"><th className="py-2 pr-3">Folyamat</th><th className="pr-3">Tervezett</th><th className="pr-3">Elkészült</th><th className="pr-3">Ebből pótolt</th><th className="pr-3">Folyamatban</th><th className="pr-3">Késik</th><th>Újrapróbálás után hibás</th></tr></thead>
        <tbody>{data.runners.map((runner) => <tr key={runner.runner} className="border-b last:border-0">
          <th className="py-2 pr-3 font-medium">{runner.runner === "trendradar-discovery" ? "Videófelfedezés" : "Nézettségmérés"}</th>
          <td>{runner.expected}</td><td>{runner.completed}</td><td>{runner.recovered}</td><td>{runner.in_progress}</td><td>{runner.overdue}</td><td>{runner.exhausted}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="text-xs text-muted-foreground">Utolsó ütemezésellenőrzés: {formatRadarTime(data.last_tick_at)}.
        {data.runners.some((runner) => runner.paused > 0) && " Az engedélyezetten szüneteltetett időpontokat külön tartjuk nyilván."}</p>
    </>}
  </section>;
}
