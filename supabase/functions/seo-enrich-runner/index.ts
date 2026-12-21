import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// Drains ai_enrichment_jobs (kind = seo_podcast | seo_episode).
// - Respects pause flag and daily $ budget cap.
// - Caches by input_hash (already enforced via unique index at enqueue time).
// - Up to 3 retries (max_attempts).
// - Writes seo_title/seo_description (and ai_summary for episodes).
// - Never overwrites title or description.
import { normalizeSummary } from "../_shared/summary-text.ts";
import { DETAIL_REPAIR_PROMPT_SUFFIX, DETAIL_VERIFY_MODEL, DETAIL_VERIFY_SYSTEM, DETAIL_VERIFY_TOOL, detailVerifyPasses, detailVerifyUserPrompt, judgeDetailRepair, type DetailRepairSource } from "../_shared/summary-detail-repair.ts";
import { NOT_MANUALLY_PRESERVED_OR } from "../_shared/language-manual-guard.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { SYSTEM_PROMPT, PODCAST_SEO_TOOL, EPISODE_SEO_TOOL, podcastUserPrompt, episodeUserPrompt, filterHosts } from "../_shared/seo-prompt.ts";
import { chatTokenCostUsd } from "../_shared/ai-pricing.ts";
import { assertHungarianPublicFields, isHungarianish } from "../_shared/hu-language-guard.ts";
import { literaryFallbackFields } from "../_shared/literary-author-title.ts";
import { callLovableAI } from "../_shared/lovable-ai.ts";
import { activeDerivationCatchup, loadDerivationInputs, markDerivation, persistSeoJobFailure, prebuiltPromptDecision, seoInputProvenance, seoPrimary, seoUsedCleanHash, terminalSeoFailureMark, type SeoInputProvenance } from "../_shared/derivation-state.ts";
import { runLog } from "../_shared/runner-run-log.ts";

const HU_REINFORCE = "KRITIKUS NYELVI SZABÁLY: A seo_title, seo_description ÉS ai_summary mezőket KIZÁRÓLAG MAGYARUL írd. A Podiverzum magyar oldal, angol publikus szöveg nem kerülhet ki. NE keverd a nyelveket. Ha az előző válaszod angol volt, ez hiba volt — most magyarul írj. TÉNYSZABÁLY: számot, évszámot, évfordulót, dátumot vagy statisztikát CSAK akkor írj, ha szó szerint szerepel a forrásszövegben; ne következtess és ne egészíts ki saját tudásból.";

// SEO snippet CTA experiment (A/B against Google SERP CTR).
// Applies a "🎧▶️ Hallgasd ingyen: " prefix to episode seo_description for episodes
// with published_at >= this cutoff, so we can measure CTR uplift in GSC by date.
// Start: 2026-07-18 (today). Extend/remove after measurement.
const CTA_PREFIX_CUTOFF_ISO = "2026-07-18T00:00:00Z";
const CTA_PREFIX = "🎧▶️ Hallgasd ingyen: ";
function applyCtaPrefix(desc: string, publishedAt: string | null | undefined): string {
  if (!desc) return desc;
  if (!publishedAt) return desc;
  if (new Date(publishedAt).getTime() < new Date(CTA_PREFIX_CUTOFF_ISO).getTime()) return desc;
  // Idempotent: don't double-prefix.
  if (desc.startsWith("🎧") || desc.startsWith("▶️") || desc.startsWith(CTA_PREFIX)) return desc;
  const body = desc.replace(/^\s+/, "");
  // Keep the original casing: lowercasing broke proper nouns ("fábry Kornél").
  const lc = body;
  const combined = CTA_PREFIX + lc;
  if (combined.length <= 160) return combined;
  // Trim body to fit within 160 chars including prefix + ellipsis.
  const budget = 160 - CTA_PREFIX.length - 1; // 1 for ellipsis
  return CTA_PREFIX + lc.slice(0, budget).replace(/\s+\S*$/, "") + "…";
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: any, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

import { callGeminiOpenAI } from "../_shared/google-gemini-direct.ts";

function isAcceptedHungarian(meta: any): boolean {
  return meta?.language_decision === "accept_hungarian";
}

async function callAI(model: string, messages: any[], tools: any[], toolName: string, targetId?: string, kind?: string) {
  const job_type = kind === "seo_podcast" ? "seo_podcast" : "seo_episode";
  const target_type = kind === "seo_podcast" ? "podcast" : "episode";
  const r = await callGeminiOpenAI({
    model,
    messages,
    tools,
    tool_choice: { type: "function", function: { name: toolName } },
    job_type,
    target_type,
    target_id: targetId,
    prompt_version: "seo_v2",
  });
  if (r.ok) return r.data;

  // Google direct key pool exhausted (429 quota / 402 billing) — fall back to the
  // Lovable AI Gateway with the same cheap model so the backlog can keep draining.
  if (r.status === 429 || r.status === 402 || r.status === 503) {
    const g = await callLovableAI({
      model: `google/${model.replace(/^google\//, "")}`,
      messages,
      tools,
      tool_choice: { type: "function", function: { name: toolName } },
      job_type,
      target_type,
      target_id: targetId,
      prompt_version: "seo_v2_gateway_fallback",
      skip_input_validation: true,
    });
    if (g.ok) return g.data;
    if (g.status === 429) throw new Error("rate_limited");
    if (g.status === 402) throw new Error("budget_exhausted_provider");
    throw new Error(`ai_${g.status || "err"}`);
  }
  throw new Error(`ai_${r.status || "err"}`);
}


Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "seo-enrich-runner"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const startedAt = Date.now();
  const TIME_BUDGET_MS = 80_000;
  let log: ReturnType<typeof runLog> | null = null;

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const __guard = await checkBackgroundJobsAllowed(admin, "seo-enrich-runner");
    if (__guard.blocked) return new Response(JSON.stringify({ ok: true, skipped: true, reason: __guard.reason }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
    const body = await req.json().catch(() => ({}));
    const batch = Math.max(1, Math.min(150, Number(body.batch) || 100));
    // Keep concurrency high, but model policy below keeps this on flash-lite for batch cost control.
    const concurrency = Math.max(1, Math.min(28, Number(body.concurrency) || 20));
    const maxJobsPerRun = Math.max(1, Math.min(250, Number(body.max_jobs_per_run) || 150));

    // Reap stale processing locks before claiming. Best-effort.
    let reaped_stale_locks = 0;
    try {
      const { data: r } = await admin.rpc("reap_ai_stale_locks", { _older_than_minutes: 5 });
      reaped_stale_locks = Number(r) || 0;
    } catch { /* noop */ }

    // Controls
    const { data: ctrlRow } = await admin.from("app_settings").select("value").eq("key", "ai_seo_controls").maybeSingle();
    const ctrl = (ctrlRow?.value || {}) as any;
    if (ctrl.enabled === false) {
      // Slow cadence to minimum while paused — no point waking up every minute.
      try { await admin.rpc("set_seo_enrich_runner_schedule" as any, { _schedule: "*/30 * * * *" }); } catch { /* ignore */ }
      return json({ ok: true, paused: true });
    }
    const dailyBudget = Number(ctrl.daily_budget_usd ?? 1);
    // Model policy v2 (2026-05-20 Tier 1 routing): default flash-lite for batch.
    // Hard-block Pro / Gemini 3 from batch.
    let model = String(ctrl.model || "gemini-2.5-flash-lite");
    if (/(-pro|\bpro\b|gemini-3)/i.test(model)) {
      console.warn("seo-enrich: blocked model from controls, falling back to lite", { blocked: model });
      model = "gemini-2.5-flash-lite";
    }
    const maxAttempts = Number(ctrl.max_attempts || 3);

    // Today's spend (read-only snapshot for the budget check; writes go through merge_ai_spend RPC)
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const dayKey = today.toISOString().slice(0, 10);
    const { data: spendRow } = await admin.from("ai_spend_daily").select("by_kind, spend_usd").eq("day", dayKey).maybeSingle();
    const seoSpend0 = Number(((spendRow?.by_kind || {}) as any).seo_enrich || 0);
    let spend = seoSpend0;
    let runIncrement = 0;
    let runCalls = 0;
    if (spend >= dailyBudget) {
      try { await admin.rpc("set_seo_enrich_runner_schedule" as any, { _schedule: "*/30 * * * *" }); } catch { /* ignore */ }
      return json({ ok: true, budget_reached: true, spend });
    }

    log = runLog(admin, "seo-enrich-runner");
    await log.start({ model, daily_budget_usd: dailyBudget, spend_before_usd: spend });

    let processed = 0, succeeded = 0, failed = 0, skipped = 0, rate_limited = 0, failure_bookkeeping_errors = 0;
    let stop = false;
    let total_claimed = 0;
    let drain_loops = 0;
    // Time we reserve at the end of the budget for spend upsert + adaptive cron RPC
    const TAIL_RESERVE_MS = 5_000;

    // Set when the AI provider refuses for balance/rate reasons (402 / 429 / open credit breaker).
    // Such a failure says nothing about the episode, so it must not use up the job's attempts.
    let providerOutage = false;
    const releaseUncounted = (job: any) => admin.from("ai_enrichment_jobs")
      .update({ status: "pending", locked_until: null, attempts: Math.max(0, (job.attempts || 1) - 1) }).eq("id", job.id);

    const runJob = async (job: any) => {
      if (stop) { if (providerOutage) await releaseUncounted(job); return; }
      if (Date.now() - startedAt > TIME_BUDGET_MS) { stop = true; return; }
      if (spend >= dailyBudget) {
        await admin.from("ai_enrichment_jobs").update({ status: "pending", locked_until: null }).eq("id", job.id);
        return;
      }
      processed++;
      try {
        const isPodcast = job.kind === "seo_podcast";
        let prompt = job.result?.prompt as string | undefined;
        (job as any).__prov = null;
        if (!isPodcast && prompt) {
          // Pre-built prompt: used only with recorded provenance still matching the live
          // approved input; otherwise rebuilt now. Legacy prompts keep unknown freshness.
          const live = (await loadDerivationInputs(admin, [job.target_id])).get(String(job.target_id));
          const liveUsable = !!live && live.method.startsWith("deterministic_v4") && live.text.trim().length >= 80;
          const decision = prebuiltPromptDecision(job.result?.input_provenance, { hash: live?.hash ?? null, usable: liveUsable });
          if (decision === "rebuild") prompt = undefined;
          else if (decision === "use") (job as any).__prov = job.result.input_provenance;
        }
        if (!prompt) {
          if (isPodcast) {
            const { data: p } = await admin.from("podcasts").select("title,display_title,description,category,language,language_decision").eq("id", job.target_id).maybeSingle();
            if (!p) throw new Error("target_missing");
            prompt = podcastUserPrompt(p as any);
          } else {
            const { data: e } = await admin.from("episodes").select("title,display_title,description,published_at,seo_description,podcasts!inner(title,display_title,language,language_decision,hosts)").eq("id", job.target_id).maybeSingle();
            if (!e) throw new Error("target_missing");
            const podName = ((e as any).podcasts?.display_title) || ((e as any).podcasts?.title) || "";
            const podLanguage = ((e as any).podcasts?.language) || null;
            const podHosts = ((e as any).podcasts?.hosts) || [];
            if (isAcceptedHungarian((e as any).podcasts)) (e as any).output_language_code = "hu";
            // Fetch latest transcript (if any) — used as PRIMARY source when present.
            const { data: tr } = await admin
              .from("episode_transcripts")
              .select("transcript")
              .eq("episode_id", job.target_id)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            const transcript = (tr as any)?.transcript || null;
            (job as any).__has_transcript = !!(transcript && String(transcript).trim().length > 200);
            // Episode SEO/summary/entity input policy:
            // transcript wins; otherwise require promoted deterministic clean text.
            // Never spend AI on raw RSS/YT descriptions directly.
            // Clean text is read with its content fingerprint; the exact version that goes
            // into the prompt is recorded as provenance.
            const inp = (await loadDerivationInputs(admin, [job.target_id])).get(String(job.target_id));
            const v4 = inp && inp.method.startsWith("deterministic_v4") ? inp : null;
            (e as any).clean_text = v4?.text || null;
            // Source a detail repair is checked against: exactly what goes into this prompt's facts.
            (job as any).__detail_src = {
              title: String((e as any).display_title || (e as any).title || ""), podcast: podName,
              hosts: podHosts, cleanText: v4?.text || "",
            } satisfies DetailRepairSource;
            (job as any).__prov = seoInputProvenance({ transcript, cleanText: v4?.text, cleanHash: v4?.hash, cleanMethod: v4?.method, description: (e as any).description });
            if (job.result?.summary_repair && ((job as any).__has_transcript || String((e as any).clean_text || "").trim().length < 80)) {
              // A summary repair never takes a normal-writer fallback and never runs on transcript input:
              // without the clean-text version it was queued for, it ends without touching the episode.
              await admin.from("ai_enrichment_jobs").update({
                status: "done", completed_at: new Date().toISOString(), cost_usd: 0, locked_until: null,
                last_error: (job as any).__has_transcript ? "summary_repair_skip_transcript_input_no_ai_call" : "summary_repair_skip_no_usable_clean_text_no_ai_call",
              }).eq("id", job.id);
              skipped++;
              return;
            }
            if (!(job as any).__has_transcript && String((e as any).clean_text || "").trim().length < 80) {
              // No transcript AND no usable text. Waiting forever leaves the episode
              // with NO meta at all (bad for indexing). After a 24h grace period we
              // write a deterministic, AI-free Hungarian title-based meta instead —
              // never over an existing description, and never an ai_summary.
              const jobAgeMs = Date.now() - new Date(job.created_at || Date.now()).getTime();
              const huSource = isAcceptedHungarian((e as any).podcasts);
              const epTitle = String((e as any).display_title || (e as any).title || "").replace(/\s+/g, " ").trim();
              const hasMeta = String((e as any).seo_description || "").trim().length > 0;
              if (hasMeta && jobAgeMs > 24 * 60 * 60 * 1000) {
                await admin.from("ai_enrichment_jobs").update({
                  status: "done", completed_at: new Date().toISOString(), cost_usd: 0, locked_until: null,
                  last_error: "no_usable_text_existing_meta_kept",
                }).eq("id", job.id);
                skipped++;
                return;
              }
              if (jobAgeMs > 24 * 60 * 60 * 1000 && huSource && epTitle.length >= 3) {
                const cut = (s: string, max: number, ellipsis = true) => {
                  s = s.replace(/\s+/g, " ").trim();
                  if (s.length <= max) return s;
                  const c = s.slice(0, max);
                  const sp = c.lastIndexOf(" ");
                  const base = (sp > max * 0.6 ? c.slice(0, sp) : c).replace(/[,;:\-–—\s]+$/, "");
                  return ellipsis ? base + "…" : base;
                };
                // Titles never get an ellipsis — a truncated headline hurts CTR.
                const fbTitle = cut(podName ? `${epTitle} – ${podName}` : epTitle, 70, false);

                const fbDesc = cut(
                  podName
                    ? `Hallgasd meg ingyen: ${epTitle} — a ${podName} podcast epizódja a Podiverzumon.`
                    : `Hallgasd meg ingyen: ${epTitle} — podcast epizód a Podiverzumon.`,
                  160,
                );
                await admin.from("episodes").update({
                  seo_title: fbTitle,
                  seo_description: applyCtaPrefix(fbDesc, (e as any).published_at),
                  ai_enriched_at: new Date().toISOString(),
                }).eq("id", job.target_id);
                await admin.from("ai_enrichment_jobs").update({
                  status: "done",
                  completed_at: new Date().toISOString(),
                  cost_usd: 0,
                  locked_until: null,
                  last_error: "deterministic_title_fallback_no_text",
                }).eq("id", job.id);
                skipped++;
                return;
              }
              await admin.from("ai_enrichment_jobs").update({
                status: "pending",
                locked_until: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
                last_error: "waiting_for_deterministic_v4_clean_text",
              }).eq("id", job.id);
              skipped++;
              return;
            }

            prompt = episodeUserPrompt(e as any, podName, podLanguage, podHosts, transcript);
            if (job.result?.summary_repair?.mode === "detail") prompt += DETAIL_REPAIR_PROMPT_SUFFIX;
          }
        }
        // No paid call for a result that could not become current: a newer SEO result for
        // the live clean-text version already exists (old/unknown-provenance jobs).
        if (!isPodcast) {
          const prov = (job as any).__prov as SeoInputProvenance | null;
          const used = seoUsedCleanHash(prov);
          const independent = seoPrimary(prov) === "transcript" && !used;
          if (job.result?.summary_repair && (independent || seoPrimary(prov) === "transcript" || !used)) {
            // A summary repair is tied to a clean-text version; a transcript-primary run is not.
            await admin.from("ai_enrichment_jobs").update({
              status: "done", completed_at: new Date().toISOString(), cost_usd: 0, locked_until: null,
              last_error: "summary_repair_skip_no_clean_provenance_no_ai_call",
            }).eq("id", job.id);
            skipped++;
            return;
          }
          if (!independent) {
            const { data: ds } = await admin.from("episode_derivation_state").select("seo_status, seo_hash, clean_hash").eq("episode_id", job.target_id).maybeSingle();
            // Summary repair (one shortened summary, queued by enqueue_ai_summary_repair_v1): the only job
            // allowed past the same-version guard, and only while the shortened text, the clean-text
            // version and an unprotected state still hold. Checked again under lock at write time.
            const repairExpected = typeof job.result?.summary_repair?.expected_summary === "string" ? job.result.summary_repair.expected_summary as string : null;
            if (repairExpected !== null) {
              const { data: cur } = await admin.from("episodes").select("ai_summary").eq("id", job.target_id).maybeSingle();
              const why = !used ? "no_clean_provenance"
                : (cur as any)?.ai_summary !== repairExpected ? "summary_changed"
                : ds && !["current", "awaiting_initial"].includes(String(ds.seo_status)) ? "protected_state"
                : ds && ds.clean_hash !== used ? "source_changed"
                : null;
              if (why) {
                await admin.from("ai_enrichment_jobs").update({
                  status: "done", completed_at: new Date().toISOString(), cost_usd: 0, locked_until: null,
                  last_error: `summary_repair_skip_${why}_no_ai_call`,
                }).eq("id", job.id);
                skipped++;
                return;
              }
              (job as any).__repair_expected = repairExpected;
            }
            const settled = ds && ["current", "not_applicable", "blocked"].includes(String(ds.seo_status)) && ds.seo_hash && ds.seo_hash === ds.clean_hash;
            // Same version already current (and this is not a transcript upgrade) → a second run is a no-op.
            const sameVersionDone = settled && used === ds.clean_hash && ds.seo_status === "current" && seoPrimary(prov) !== "transcript";
            if (settled && (used !== ds.clean_hash || sameVersionDone) && (job as any).__repair_expected == null) {
              await admin.from("ai_enrichment_jobs").update({
                status: "done", completed_at: new Date().toISOString(), cost_usd: 0, locked_until: null,
                last_error: sameVersionDone ? "already_current_same_version_no_ai_call" : "superseded_by_current_version_no_ai_call",
              }).eq("id", job.id);
              skipped++;
              return;
            }
          }
        }
        // Literary "author: work" episodes (allowlisted reading shows): no model call. The title only
        // names the author of the work, so the public text is the publisher's own title/description
        // and no speaker is derived. Checked on the live row, so pre-built prompts are covered too.
        let literary: ReturnType<typeof literaryFallbackFields> = null;
        if (!isPodcast) {
          const { data: le } = await admin.from("episodes")
            .select("podcast_id,title,description,podcasts!inner(title,display_title)").eq("id", job.target_id).maybeSingle();
          literary = le ? literaryFallbackFields(le as any, (le as any).podcasts?.display_title || (le as any).podcasts?.title || "") : null;
          if (literary && job.result?.summary_repair) {
            // A summary repair asks the model to rewrite; on these episodes the source text stands.
            await admin.from("ai_enrichment_jobs").update({
              status: "done", completed_at: new Date().toISOString(), cost_usd: 0, locked_until: null,
              last_error: "summary_repair_skip_literary_author_title_no_ai_call",
            }).eq("id", job.id);
            skipped++;
            return;
          }
        }
        const tool = isPodcast ? PODCAST_SEO_TOOL : EPISODE_SEO_TOOL;
        const toolName = isPodcast ? "podcast_seo" : "episode_seo";
        let ai: any = literary ? { usage: {}, choices: [] } : await callAI(model, [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ], [tool], toolName, job.target_id, job.kind);
        let usage = ai.usage || {};
        let inTok = Number(usage.prompt_tokens || 0);
        let outTok = Number(usage.completion_tokens || 0) + Number(usage.completion_tokens_details?.reasoning_tokens || 0);
        let cost = literary ? 0 : chatTokenCostUsd(model, inTok, outTok);

        let args = ai.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
        let parsed = literary
          ? { seo_title: literary.seo_title, seo_description: literary.seo_description, ai_summary: literary.ai_summary,
              people: [], mentioned: literary.mentioned, companies: [], tickers: [], topics: [], detected_language: "hu",
              deterministic: "literary_author_title_v1" }
          : args ? JSON.parse(args) : null;
        if (!parsed) throw new Error("no_tool_call");

        // HU language guard: when the source is Hungarian but the model leaked English
        // (sometimes happens with flash-lite), retry once with explicit Hungarian reinforcement.
        // Looks at podcast.language (episodes inherit). If still not Hungarian after retry,
        // we fail the job (don't write English output to the DB).
        if (!literary) {
          const { data: langTarget } = isPodcast
            ? await admin.from("podcasts").select("language,language_decision").eq("id", job.target_id).maybeSingle()
            : await admin.from("episodes").select("podcasts!inner(language,language_decision)").eq("id", job.target_id).maybeSingle();
          const huSource = isAcceptedHungarian(isPodcast ? langTarget : (langTarget as any)?.podcasts);
          if (huSource) {
            const sample = `${parsed.seo_title || ""} ${parsed.seo_description || ""} ${parsed.ai_summary || ""}`.trim();
            if (sample.length >= 20 && !isHungarianish(sample)) {
              console.warn("seo-enrich: non-HU output on HU source, retrying", { target_id: job.target_id, kind: job.kind, sample: sample.slice(0, 100) });
              ai = await callAI(model, [
                { role: "system", content: SYSTEM_PROMPT + "\n" + HU_REINFORCE },
                { role: "user", content: prompt },
                { role: "assistant", content: `Korábbi (rossz) válaszom angolul készült: "${sample.slice(0, 200)}". Bocsánat, most magyarul írom.` },
                { role: "user", content: HU_REINFORCE },
              ], [tool], toolName, job.target_id, job.kind);
              usage = ai.usage || {};
              inTok += Number(usage.prompt_tokens || 0);
              outTok += Number(usage.completion_tokens || 0) + Number(usage.completion_tokens_details?.reasoning_tokens || 0);
              cost = chatTokenCostUsd(model, inTok, outTok);
              args = ai.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
              const reparsed = args ? JSON.parse(args) : null;
              if (!reparsed) throw new Error("hu_retry_no_tool_call");
              const sample2 = `${reparsed.seo_title || ""} ${reparsed.seo_description || ""} ${reparsed.ai_summary || ""}`.trim();
              if (!isHungarianish(sample2)) {
                throw new Error("hu_language_guard_failed");
              }
              parsed = reparsed;
            }
          }
        }

        const trim = (s: string, max: number, ellipsis = true) => {
          s = s.replace(/\s+/g, " ").trim();
          if (s.length <= max) return s;
          const cut = s.slice(0, max);
          const sp = cut.lastIndexOf(" ");
          const base = (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\-–—\s]+$/, "");
          // Titles never get an ellipsis — a truncated headline hurts CTR.
          return ellipsis ? base + "…" : base;
        };
        // Gemini-detected actual content language (ISO 639-1). If it's not 'en',
        // overwrite podcasts.language so the EN-only public surfaces hide it.
        const detectedLang = String(parsed.detected_language || "").toLowerCase().trim().slice(0, 8) || null;
        if (isPodcast) {
          const seo_title = trim(String(parsed.seo_title || ""), 65, false);
          const seo_description = trim(String(parsed.seo_description || ""), 160);
          (job as any).__candidate = { seo_title, seo_description };
          assertHungarianPublicFields({ seo_title, seo_description });
          const { data: pLang } = await admin.from("podcasts").select("language,language_decision").eq("id", job.target_id).maybeSingle();
          const update: any = { seo_title, seo_description, ai_enriched_at: new Date().toISOString() };
          // Never let a model-side detected language overwrite our accepted-Hungarian decision.
          await admin.from("podcasts").update(update).eq("id", job.target_id);
          // Separate, conditional write: the SEO fields above always land, the model-detected
          // language never over an explicit human language decision (checked on the current row).
          if (detectedLang && detectedLang !== "mul" && !isAcceptedHungarian(pLang)) {
            await admin.from("podcasts").update({ language: detectedLang }).eq("id", job.target_id).or(NOT_MANUALLY_PRESERVED_OR);
          }
        } else {
          const seo_title = trim(String(parsed.seo_title || ""), 70, false);
          const seo_description = trim(String(parsed.seo_description || ""), 160);
          // The full generated summary is stored; excerpts are cut at display time only.
          const ai_summary = normalizeSummary(parsed.ai_summary);
          // Entities: arrays from Gemini tool call. Cap each list to 6, dedupe, drop empties.
          const cleanArr = (a: any, max = 6): string[] => {
            if (!Array.isArray(a)) return [];
            const seen = new Set<string>();
            const out: string[] = [];
            for (const v of a) {
              const s = String(v || "").replace(/\s+/g, " ").trim().slice(0, 80);
              if (!s) continue;
              const k = s.toLowerCase();
              if (seen.has(k)) continue;
              seen.add(k); out.push(s);
              if (out.length >= max) break;
            }
            return out;
          };
          // For episode jobs we need the podcast hosts to scrub them out
          // (the runner-side filter is a belt-and-braces guard on top of the prompt rule).
          let epHosts: string[] = [];
          let epPodcastId: string | null = null;
          let epPodcastMeta: any = null;
          let epPublishedAt: string | null = null;
          {
            const { data: ep2 } = await admin.from("episodes").select("podcast_id, published_at, podcasts!inner(hosts,language,language_decision)").eq("id", job.target_id).maybeSingle();
            epPodcastId = (ep2 as any)?.podcast_id || null;
            epHosts = ((ep2 as any)?.podcasts?.hosts) || [];
            epPodcastMeta = (ep2 as any)?.podcasts || null;
            epPublishedAt = (ep2 as any)?.published_at || null;
          }
          (job as any).__candidate = { seo_title, seo_description, ai_summary };
          // A summary repair writes only the summary, so only the summary is language-checked.
          // Publisher text is not generated prose: the database language check still applies on write.
          if (!literary) assertHungarianPublicFields(job.result?.summary_repair ? { ai_summary } : { seo_title, seo_description, ai_summary });
          const people = filterHosts(cleanArr(parsed.people), epHosts);
          const mentioned = filterHosts(cleanArr(parsed.mentioned), epHosts);
          const companies = cleanArr(parsed.companies);
          const tickers = cleanArr(parsed.tickers).map((t) => t.replace(/[^a-zA-Z0-9.]+/g, "").toUpperCase()).filter(Boolean);
          const topics = cleanArr(parsed.topics).map((t) => t.toLowerCase());
          // Source flag: either we fetched a transcript in this run, OR the enqueuer
          // pre-baked the prompt with `source: 'transcript'` in result.
          const fromTranscript = !!(job as any).__has_transcript || job.result?.source === "transcript";
          // CTR experiment: prefix "🎧▶️ Hallgasd ingyen:" for episodes published on/after cutoff.
          const seo_description_final = applyCtaPrefix(seo_description, epPublishedAt);
          // Result write + derivation state in one transaction (apply_episode_seo_result_v1):
          // recorded against the exact clean-text version that went into the prompt; an
          // older version never becomes current and never overwrites a newer result; a
          // failed write throws (job retried), it is never marked done. Entity arrays are
          // written only to episodes without entity extraction (evidence entities kept).
          const prov = (job as any).__prov as SeoInputProvenance | null;
          const repairExpected = (job as any).__repair_expected as string | undefined;
          // Detail repair (generic summary → names what the source names): written only when the text
          // check against the stored source passes; otherwise the stored summary stays as it is.
          const detailMode = repairExpected != null && job.result?.summary_repair?.mode === "detail";
          const detailSrc = (job as any).__detail_src as DetailRepairSource | undefined;
          let detailVerdict: { ok: boolean; reason?: string; detail?: string; [k: string]: unknown } | null = !detailMode ? null
            : detailSrc ? judgeDetailRepair(repairExpected!, ai_summary, detailSrc) : { ok: false as const, reason: "no_source" };
          if (detailVerdict?.ok && detailSrc) {
            // Second opinion by a stricter model: any unsupported statement or listener call refuses the write.
            const vr = await callLovableAI({
              model: DETAIL_VERIFY_MODEL,
              messages: [{ role: "system", content: DETAIL_VERIFY_SYSTEM }, { role: "user", content: detailVerifyUserPrompt(detailSrc, ai_summary) }],
              tools: [DETAIL_VERIFY_TOOL],
              tool_choice: { type: "function", function: { name: "summary_support_check" } },
              job_type: "seo_episode", target_type: "episode", target_id: job.target_id,
              prompt_version: "summary_detail_verify_v1", skip_input_validation: true,
            });
            if (!vr.ok && vr.status === 429) throw new Error("rate_limited");
            if (!vr.ok && vr.status === 402) throw new Error("budget_exhausted_provider");
            const vu = vr.data?.usage || {};
            const vIn = Number(vu.prompt_tokens || 0);
            const vOut = Number(vu.completion_tokens || 0) + Number(vu.completion_tokens_details?.reasoning_tokens || 0);
            inTok += vIn; outTok += vOut; cost += chatTokenCostUsd(DETAIL_VERIFY_MODEL, vIn, vOut);
            let vArgs: unknown = null;
            try { vArgs = JSON.parse(vr.data?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments || "null"); } catch { vArgs = null; }
            const vv = vr.ok ? detailVerifyPasses(vArgs) : { ok: false as const, reason: "verifier_unavailable" };
            detailVerdict = vv.ok ? { ...detailVerdict, verified: true } : { ...vv, text_check: detailVerdict };
          }
          (job as any).__detail_verdict = detailVerdict;
          const { data: applied, error: applyErr } = detailVerdict && !detailVerdict.ok
            ? { data: `skip_gate_${detailVerdict.reason}`, error: null }
            : detailMode
            ? await admin.rpc("apply_episode_summary_detail_repair_v1", {
              p_episode_id: job.target_id, p_job_id: job.id, p_used_hash: seoUsedCleanHash(prov),
              p_expected: repairExpected, p_new: ai_summary,
            })
            : repairExpected != null
            // Summary repair writes the summary only (expected-text + clean-text version CAS, backup kept).
            ? await admin.rpc("apply_episode_summary_repair_v1", {
              p_episode_id: job.target_id, p_job_id: job.id, p_used_hash: seoUsedCleanHash(prov),
              p_expected: repairExpected, p_new: ai_summary,
            })
            : await admin.rpc("apply_episode_seo_result_v1", {
            p_episode_id: job.target_id,
            p_used_hash: seoUsedCleanHash(prov),
            p_primary: seoPrimary(prov),
            p_fields: {
              seo_title, seo_description: seo_description_final, ai_summary,
              people, mentioned, companies, tickers, topics,
              ai_entities_version: fromTranscript ? 3 : 2,
              ai_summary_source: fromTranscript ? "transcript" : "description",
            },
          });
          if (applyErr) throw new Error(`persist_failed:${applyErr.message}`);
          (job as any).__applied = applied;
          // If a real (non-mul) language is detected for the episode and it disagrees with
          // the parent podcast's tag, fix the parent. Handles both wrong-EN→other AND wrong-HU→EN.
          if (repairExpected == null && detectedLang && detectedLang !== "mul" && !isAcceptedHungarian(epPodcastMeta)) {
            const { data: ep } = await admin.from("episodes").select("podcast_id").eq("id", job.target_id).maybeSingle();
            if (ep?.podcast_id) {
              const { data: parent } = await admin.from("podcasts").select("language").eq("id", ep.podcast_id).maybeSingle();
              const parentLang = String(parent?.language || "").toLowerCase();
              if (!parentLang || !parentLang.startsWith(detectedLang)) {
                // Never over an explicit human language decision (re-checked on the current row).
                await admin.from("podcasts").update({ language: detectedLang }).eq("id", ep.podcast_id).or(NOT_MANUALLY_PRESERVED_OR);
              }
            }
          }
        }

        await admin.from("ai_enrichment_jobs").update({
          status: "done",
          completed_at: new Date().toISOString(),
          model, cost_usd: cost, input_tokens: inTok, output_tokens: outTok,
          result: { ...job.result, parsed, input_provenance: (job as any).__prov ?? job.result?.input_provenance ?? null, applied: (job as any).__applied ?? null, ...((job as any).__detail_verdict ? { detail_verdict: (job as any).__detail_verdict } : {}) },
          last_error: (job as any).__applied === "superseded" ? "superseded_by_newer_version"
            : (job as any).__repair_expected != null && String((job as any).__applied).startsWith("skip") ? `summary_repair_${(job as any).__applied}` : null,
        }).eq("id", job.id);

        succeeded++;
        spend += cost; runIncrement += cost; runCalls++;
      } catch (err: any) {
        failed++;
        const msg = err?.message || "error";
        if (msg === "rate_limited" || msg === "budget_exhausted_provider") {
          rate_limited++; stop = true; providerOutage = true;
          // Provider outage: back to pending with the attempt refunded, never terminal/blocked.
          const { error: relErr } = await releaseUncounted(job);
          if (relErr) { failure_bookkeeping_errors++; console.error("seo job release failed", job.id, relErr.message); }
          return;
        }
        const giveUp = (job.attempts || 0) >= maxAttempts;
        // Keep the rejected candidate (internal job row only) so a guard rejection can be told
        // apart from a proper-name false positive; it is never written to the episode.
        const candidate = (job as any).__candidate;
        const rejected = msg.startsWith("hu_language_guard_failed") && candidate
          ? { rejected_output: { at: new Date().toISOString(), attempt: job.attempts || 0, reason: msg, ...candidate } }
          : {};
        // Job row first (confirmed), then — only on terminal failure and only if that write
        // succeeded — the matching clean-text version's stage is marked blocked (never current;
        // a newer version is left untouched). Retried only by a clean-text change or the bounded
        // admin retry RPC. A failed write is reported, never counted as done bookkeeping.
        const outcome = await persistSeoJobFailure(admin, job.id, {
          status: giveUp ? "failed" : "pending",
          locked_until: null,
          last_error: msg,
          ...(Object.keys(rejected).length ? { result: { ...(job.result || {}), ...rejected } } : {}),
          // A failed summary repair leaves the episode's freshness state exactly as it was.
        }, giveUp && !job.result?.summary_repair ? terminalSeoFailureMark(job, (job as any).__prov ?? job.result?.input_provenance ?? null, msg) : null);
        if (!outcome.ok) {
          failure_bookkeeping_errors++;
          console.error("seo job failure bookkeeping failed", job.id, outcome.step, outcome.error);
        }
      }
    };

    // Drain loop: keep claiming new batches until time/budget runs out or queue is empty.
    // Eliminates the ~93% idle-time-per-cron-tick problem when each batch finishes in 3-8s.
    while (!stop) {
      if (Date.now() - startedAt > TIME_BUDGET_MS - TAIL_RESERVE_MS) break;
      if (spend >= dailyBudget) break;

      // Per-run job cap: a 2026-10-24 17:21 catch-up run that kept draining a refilled queue hit
      // the edge CPU limit (killed: claimed jobs lose an attempt, spend merge never runs).
      // 238 jobs/run completed fine; 150 keeps margin. More throughput = more frequent runs.
      const capLeft = maxJobsPerRun - total_claimed;
      if (capLeft <= 0) break;
      const { data: claimed, error: cErr } = await admin.rpc("claim_ai_jobs", { _limit: Math.min(batch, capLeft), _lock_seconds: 120 });
      if (cErr) throw cErr;
      const jobs = (claimed || []) as any[];
      if (!jobs.length) break;
      total_claimed += jobs.length;
      drain_loops++;

      let i = 0;
      const workers = Array.from({ length: concurrency }, async () => {
        while (true) {
          const idx = i++;
          if (idx >= jobs.length || stop) return;
          if (Date.now() - startedAt > TIME_BUDGET_MS - TAIL_RESERVE_MS) { stop = true; return; }
          await runJob(jobs[idx]);
        }
      });
      await Promise.all(workers);
    }

    // Atomic per-key merge — does NOT clobber other runners' by_kind entries.
    if (runIncrement > 0) {
      await admin.rpc("merge_ai_spend", {
        p_day: dayKey,
        p_delta: { seo_enrich: runIncrement } as any,
        p_total_amount: runIncrement,
        p_calls: runCalls,
      } as any);
    }

    // Auto-pause if budget reached
    if (spend >= dailyBudget) {
      const newCtrl = { ...ctrl, enabled: false, auto_paused_reason: "daily_budget_reached", auto_paused_at: new Date().toISOString() };
      await admin.from("app_settings").upsert({ key: "ai_seo_controls", value: newCtrl, updated_at: new Date().toISOString() });
    }

    // Adaptive cron — STEPPED backoff. Never crash to */30 while backlog>0.
    // Allowed: *, */2, */5, */10, */30. Steps: rate-limit gently slows but
    // keeps cadence proportional to remaining work.
    let next_schedule: string | null = null;
    try {
      const { count: pending } = await admin.from("ai_enrichment_jobs").select("id", { count: "exact", head: true }).eq("status", "pending");
      const p = Number(pending || 0);
      // 2026-05-12: drain-loop processes hundreds per minute @ conc 16, so keep
      // every-minute cadence as long as there's any meaningful backlog. Old thresholds
      // (>500 → *, 100–500 → */2) wasted time idling whenever backlog dipped under 500.
      if (rate_limited > 0) {
        // Gentle stepdown on rate limits, but still keep cadence proportional.
        if (p > 100) next_schedule = "*/2 * * * *";
        else if (p >= 10) next_schedule = "*/5 * * * *";
        else if (p >= 1) next_schedule = "*/10 * * * *";
        else next_schedule = "*/30 * * * *";
      } else {
        if (p > 50) next_schedule = "* * * * *";
        else if (p >= 10) next_schedule = "*/2 * * * *";
        else if (p >= 1) next_schedule = "*/10 * * * *";
        else next_schedule = "*/30 * * * *";
      }
      // During an active catch-up the queue-health-controller owns this cron (catch-up cadence);
      // a second writer would flap it.
      const { data: cuRow } = await admin.from("app_settings").select("value").eq("key", "pipeline_catchup_state").maybeSingle();
      if (activeDerivationCatchup(cuRow?.value)?.runner_cadence?.seo_enrich) next_schedule = `catchup:${next_schedule}`;
      else try { await admin.rpc("set_seo_enrich_runner_schedule" as any, { _schedule: next_schedule }); } catch { /* ignore */ }
    } catch { /* ignore */ }

    const summary = { ok: failure_bookkeeping_errors === 0, claimed: total_claimed, drain_loops, processed, succeeded, failed, failure_bookkeeping_errors, skipped, rate_limited, concurrency, spend_usd: spend, run_increment_usd: runIncrement, reaped_stale_locks, next_schedule, elapsed_ms: Date.now() - startedAt };
    // A failed job/stage write is not successful bookkeeping: the run is logged as an error.
    await log?.finish(failure_bookkeeping_errors === 0 ? "ok" : "error", summary,
      failure_bookkeeping_errors ? `failure_bookkeeping_errors:${failure_bookkeeping_errors}` : null);
    return json(summary);
  } catch (e: any) {
    await log?.finish("error", { elapsed_ms: Date.now() - startedAt }, e?.message || "error");
    return json({ error: e?.message || "error" }, 500);
  }
});
