// Durable scheduled invocations are separate from measurements. A retry never changes
// a video's publication clock or pretends an observation happened at scheduled_for.
import { runLog } from "./runner-run-log.ts";

export type RadarSchedule = { scheduled_for: string; attempt_token: string };
export type RadarRunner = "trendradar-youtube-collector" | "trendradar-discovery";
export type RunResult = { body: Record<string, any>; status?: number };
type Context = { log: ReturnType<typeof runLog> };

const pausedReasons = new Set(["disabled", "milestones_disabled", "background_jobs_paused", "incident_lock", "owner_paused"]);

/** Injectable clock-free orchestration: DB assigns the five-minute slot and attempt.
 * Logging starts BEFORE controls/claim/maintenance. Failure to acquire a durable slot
 * fails closed; the minute watchdog will observe and retry the uncompleted slot.
 */
export async function withTrendradarRun(
  admin: any,
  runner: RadarRunner,
  options: { scheduled: boolean; schedule?: RadarSchedule; meta?: Record<string, unknown> },
  work: (context: Context) => Promise<RunResult>,
): Promise<RunResult> {
  const log = runLog(admin, runner);
  await log.start({ ...options.meta, scheduled: options.scheduled, scheduled_for: options.schedule?.scheduled_for ?? null });
  let slot: { scheduled_for: string; attempt_token: string } | null = null;
  let result: RunResult;
  try {
    if (options.scheduled) {
      const { data, error } = await admin.rpc("trendradar_run_slot_begin_v1", {
        p_runner: runner,
        p_scheduled_for: options.schedule?.scheduled_for ?? null,
        p_attempt_token: options.schedule?.attempt_token ?? null,
        p_pipeline_run_id: log.id,
      });
      if (error) throw new Error(`slot_begin: ${error.message}`);
      if (data?.acquired !== true) {
        const reason = String(data?.reason ?? "slot_not_acquired");
        // A duplicate invocation is NOT a second completed scheduled run.
        const duplicate = reason === "completed" || reason === "running" || reason === "stale_attempt";
        await log.finish(duplicate ? "ok" : "error", { scheduled: true, skipped: reason, completed_work: false, counts_for_health: !duplicate }, duplicate ? null : reason);
        return { body: { ok: duplicate, skipped: reason, completed_work: false }, status: duplicate ? 200 : 503 };
      }
      slot = { scheduled_for: data.scheduled_for, attempt_token: data.attempt_token };
    }
    result = await work({ log });
  } catch (error) {
    result = { body: { ok: false, error: String((error as Error)?.message ?? error).slice(0, 300) }, status: 500 };
  }

  const body = result.body;
  // An acquired collector/discovery lease is required for completed_work. A busy
  // worker is retryable; an explicit owner/incident pause is visible as paused.
  const skipped = typeof body.skipped === "string" ? body.skipped : "";
  const paused = body.paused === true || pausedReasons.has(skipped);
  const successful = body.ok === true && !skipped && (result.status ?? 200) < 400;
  const outcome = successful ? "ok" : paused ? "paused" : "error";
  const reason = String(body.error || body.lastError || body.errors?.[0] || skipped || "run_failed").slice(0, 300);
  if (!successful && !paused && (result.status ?? 200) < 400) {
    result = { body: { ...body, ok: false }, status: 503 };
  }
  if (slot) {
    try {
      const { data, error } = await admin.rpc("trendradar_run_slot_finish_v1", {
        p_runner: runner, p_scheduled_for: slot.scheduled_for, p_attempt_token: slot.attempt_token,
        p_outcome: outcome, p_error: successful ? null : reason,
      });
      if (error || data?.accepted !== true) {
        result = { body: { ...body, ok: false, schedule_error: error?.message ?? "stale_slot_completion" }, status: 503 };
      }
    } catch (error) {
      result = { body: { ...body, ok: false, schedule_error: String((error as Error)?.message ?? error).slice(0, 160) }, status: 503 };
    }
  }
  const finalOk = result.body.ok === true && !result.body.schedule_error;
  const intentionalPause = paused && !result.body.schedule_error;
  await log.finish(finalOk || intentionalPause ? "ok" : "error", {
    ...result.body, scheduled: options.scheduled, scheduled_for: slot?.scheduled_for ?? null,
    attempt_token: slot?.attempt_token ?? null, completed_work: successful && finalOk, counts_for_health: !intentionalPause,
  }, finalOk || intentionalPause ? null : String(result.body.schedule_error ?? reason));
  return result;
}
