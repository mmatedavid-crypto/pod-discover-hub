import { classifyHungarianPodcastCandidate } from "../_shared/hu-language-classifier.ts";
import { hasDurableHungarianDecision } from "../_shared/hu-language-reeval.ts";
import { hasManualLanguageDecision, NOT_MANUALLY_PRESERVED_OR } from "../_shared/language-manual-guard.ts";
import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// AI-based exact language verifier for podcasts.
// Uses Gemini on title + description (+ up to 3 recent episode titles) to decide
// the primary spoken language. Authoritative: overrides the heuristic gate.
//
// POST body:
//   {
//     mode?: "accepted" | "ungated" | "ids",   // default "accepted"
//     ids?: string[],                          // when mode="ids"
//     limit?: number,                          // default 50, max 300
//     dry_run?: boolean,                       // default false
//     min_confidence?: number,                 // default 0.7
//     model?: string,                          // default google/gemini-2.5-flash-lite
//   }
//
// Behaviour:
//   - HU with conf >= min_confidence  → is_hungarian=true, language_decision=accept_hungarian, language='hu'
//   - non-HU with conf >= min_confidence → is_hungarian=false, language_decision=reject_foreign, language=<code>
//   - otherwise → language_decision=review_uncertain (no flip)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { callLovableAI } from "../_shared/lovable-ai.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const DEFAULT_MODEL = "google/gemini-2.5-flash-lite";

async function deleteRejectedForeignPodcasts(limit: number) {
  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")!}/functions/v1/language-cleanup-runner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!}`,
      },
      body: JSON.stringify({ dry_run: false, limit }),
    });
    if (!r.ok) console.warn("language cleanup failed", r.status, await r.text().catch(() => ""));
  } catch (e) {
    console.warn("language cleanup invoke failed", String((e as Error)?.message || e));
  }
}

async function detectLanguage(model: string, title: string, description: string, epTitles: string[]) {
  const block = [
    `TITLE: ${title || "(none)"}`,
    `DESCRIPTION: ${(description || "").slice(0, 2500) || "(none)"}`,
    epTitles.length ? `RECENT EPISODE TITLES:\n- ${epTitles.slice(0, 3).join("\n- ")}` : "",
  ].filter(Boolean).join("\n\n");

  const ai = await callLovableAI({
    model,
    job_type: "ai_language_verifier",
    target_type: "podcast",
    prompt_version: "language-verifier-v2",
    input_text: block,
    min_input_chars: 40,
    messages: [
        {
          role: "system",
          content: "You determine the PRIMARY SPOKEN language of a podcast based on its title and description metadata. Reply ONLY via the set_language tool. Be strict: English text means 'en', Spanish 'es', Czech 'cs', etc. A podcast is Hungarian ONLY if the title/description is actually written in Hungarian (e.g. uses Hungarian words, accents, grammar). Marketing fluff in Hungarian inside an otherwise English show does NOT make it Hungarian.",
        },
        { role: "user", content: block },
    ],
    tools: [{
        type: "function",
        function: {
          name: "set_language",
          description: "Set the detected primary language",
          parameters: {
            type: "object",
            properties: {
              lang: { type: "string", description: "ISO-639-1 lowercase code (hu, en, de, es, fr, it, cs, ro, sk, etc.). Use 'unknown' if truly unclear." },
              confidence: { type: "number", description: "0..1, how confident in the language decision" },
              reason: { type: "string", description: "One short sentence of justification" },
            },
            required: ["lang", "confidence", "reason"],
            additionalProperties: false,
          },
        },
    }],
    tool_choice: { type: "function", function: { name: "set_language" } },
  });
  if (!ai.ok) throw new Error(ai.error || `ai_http_${ai.status}`);
  const j = ai.data;
  const args = j?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) throw new Error("ai_no_tool_call");
  return JSON.parse(args) as { lang: string; confidence: number; reason: string };
}

// Only internal callers (service role) or a signed-in admin: a non-dry run rewrites
// language decisions and triggers deletion of foreign shows.
async function authorized(admin: any, req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return false;
  if (jwt === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  const { data: u } = await admin.auth.getUser(jwt).catch(() => ({ data: null as any }));
  if (!u?.user?.id) return false;
  const { data: role } = await admin.from("user_roles").select("role").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
  return !!role;
}

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "ai-language-verifier"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (!(await authorized(supabase, req))) {
    return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const started = Date.now();
  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const mode: "accepted" | "ungated" | "ids" | "uncertain" | "foreign_lang_accepted" = body?.mode || "accepted";
    const limit = Math.max(1, Math.min(300, Number(body?.limit) || 50));
    const dryRun = body?.dry_run === true;
    const minConf = Math.max(0.5, Math.min(0.99, Number(body?.min_confidence) || 0.7));
    const model = String(body?.model || DEFAULT_MODEL);
    const ids: string[] = Array.isArray(body?.ids) ? body.ids : [];

    let q = supabase
      .from("podcasts")
      .select("id,title,description,language,is_hungarian,language_decision,rank_label,language_evidence,language_checked_at")
      .limit(limit);

    if (mode === "ids") {
      if (!ids.length) throw new Error("mode=ids requires ids[]");
      q = q.in("id", ids);
    } else if (mode === "uncertain") {
      // review_uncertain backlog: decide HU vs foreign so foreign rows can be cleaned up
      q = q.eq("language_decision", "review_uncertain").order("language_checked_at", { ascending: true, nullsFirst: true });
    } else if (mode === "foreign_lang_accepted") {
      // accepted as Hungarian but carrying a non-hu language code
      q = q.eq("language_decision", "accept_hungarian").not("language", "is", null)
        .not("language", "ilike", "hu%").order("id", { ascending: true });
    } else if (mode === "ungated") {
      q = q.is("language_decision", null).in("rank_label", ["S", "A", "B", "C", "D", "E"]).order("rank_label", { ascending: true });
    } else {
      // accepted: re-verify the heuristic-accepted set, oldest checked first
      q = q.eq("language_decision", "accept_hungarian").order("language_checked_at", { ascending: true, nullsFirst: true });
    }

    const { data: rows, error } = await q;
    if (error) throw error;

    const CONCURRENCY = Math.max(1, Math.min(8, Number(body?.concurrency) || 6));
    const TIME_BUDGET_MS = 100_000;
    const results: any[] = [];
    let flipped_to_hu = 0, flipped_to_foreign = 0, kept = 0, review = 0, errors = 0;
    let marked_foreign = 0;

    const queue = [...(rows || [])];
    const processOne = async (p: any) => {
      try {
        // An explicit human decision is final: no AI call, no overwrite.
        if (hasManualLanguageDecision(p.language_evidence) || p.language_decision === 'accept_hungarian' || p.language_decision === 'reject_foreign') { kept++; return; }
        const { data: eps } = await supabase
          .from("episodes")
          .select("title")
          .eq("podcast_id", p.id)
          .order("published_at", { ascending: false, nullsFirst: false })
          .limit(3);
        const epTitles = (eps || []).map((e: any) => e.title).filter(Boolean);

        // Do not pay for a title-only or empty show. Hungarian acceptance must
        // independently have real source text; a model saying HU is insufficient.
        if (epTitles.length < 3 && String(p.description || "").trim().length < 200) { kept++; return; }
        const text = classifyHungarianPodcastCandidate({ title:p.title, description:p.description, episode_titles:epTitles });
        const contentProof = hasDurableHungarianDecision(text.language_decision,text.evidence);
        const det = await detectLanguage(model, p.title || "", p.description || "", epTitles);
        const isHu = det.lang === "hu";
        const confident = det.confidence >= minConf;

        let action = "review";
        const patch: Record<string, unknown> = {
          language_checked_at: new Date().toISOString(),
          language_evidence: { ai: { lang: det.lang, conf: det.confidence, reason: det.reason, model, content_proof: contentProof, at: new Date().toISOString() } },
        };

        if (confident && isHu && contentProof) {
          action = (!p.is_hungarian || p.language_decision !== "accept_hungarian") ? "flip_to_hu" : "kept_hu";
          patch.is_hungarian = true;
          patch.language_decision = "accept_hungarian";
          patch.language = "hu";
          patch.detected_language = "hu";
          patch.language_rejection_reason = null;
        } else if (confident && !isHu && det.lang !== "unknown") {
          action = p.is_hungarian ? "flip_to_foreign" : "kept_foreign";
          marked_foreign++;
          patch.is_hungarian = false;
          patch.language_decision = "reject_foreign";
          patch.language = det.lang;
          patch.language_rejection_reason = `ai_verifier:${det.lang}:${det.confidence.toFixed(2)}`;
        } else {
          patch.language_decision = "review_uncertain";
          patch.language_rejection_reason = `ai_low_confidence:${det.lang}:${det.confidence.toFixed(2)}`;
        }

        // The marker is re-checked on the current row: a correction written during the AI call wins.
        if (!dryRun) {
          let write=supabase.from("podcasts").update(patch).eq("id",p.id).or(NOT_MANUALLY_PRESERVED_OR);
          write=p.language_decision ? write.eq("language_decision",p.language_decision) : write.is("language_decision",null);
          write=p.language_checked_at ? write.eq("language_checked_at",p.language_checked_at) : write.is("language_checked_at",null);
          const {data:written,error:writeError}=await write.select("id,language_decision");
          if(writeError || !written?.length || written[0].language_decision!==patch.language_decision){kept++;return;}
        }

        if (action === "flip_to_hu") flipped_to_hu++;
        else if (action === "flip_to_foreign") flipped_to_foreign++;
        else if (action === "review") review++;
        else kept++;

        results.push({ id: p.id, title: p.title, was_lang: p.language, was_hu: p.is_hungarian, ai_lang: det.lang, conf: det.confidence, reason: det.reason, action });
      } catch (e) {
        errors++;
        results.push({ id: p.id, title: p.title, error: String((e as Error)?.message || e) });
      }
    };

    const workers = Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length && Date.now() - started < TIME_BUDGET_MS) {
        const next = queue.shift();
        if (!next) break;
        await processOne(next);
      }
    });
    await Promise.all(workers);
    const remaining = queue.length;
    if (!dryRun && marked_foreign > 0) {
      await deleteRejectedForeignPodcasts(Math.max(50, Math.min(2000, marked_foreign * 2)));
    }

    return new Response(JSON.stringify({
      ok: true, mode, dry_run: dryRun, model, min_confidence: minConf,
      scanned: (rows?.length || 0) - remaining,
      remaining_in_batch: remaining,
      flipped_to_hu, flipped_to_foreign, marked_foreign, kept, review_uncertain: review, errors,
      elapsed_ms: Date.now() - started,
      results,
    }, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error)?.message || e) }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
