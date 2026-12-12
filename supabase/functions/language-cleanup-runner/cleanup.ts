// Deletion core of language-cleanup-runner (kept apart from the HTTP handler so the
// protection rules are testable: cleanup_test.ts).
//
// Deletes shows whose language_decision is a foreign rejection. A show carrying an
// audited manual correction (language_evidence.manual_correction with
// preserve_manual_decision:true and no allow_cleanup:true) is kept for review and is
// never deleted — not from a global run and not when its ID is passed explicitly.
// The marker and the decision are read again from the current row before the first
// destructive step, before the episode-level and the episode deletes, and inside the
// final podcast delete itself, so a selection made earlier cannot delete a row that
// was protected or re-accepted in the meantime.
import { feedBlocklistKey } from "../_shared/feed-blocklist.ts";
import { CLEANUP_ELIGIBLE_OR, isCleanupProtected } from "../_shared/language-manual-guard.ts";

const FOREIGN_DELETE_DECISIONS = ["reject_foreign", "confirmed_foreign", "reject_non_hungarian"];

// Episode-scoped tables without a cascading foreign key (would otherwise keep orphans).
const EPISODE_ORPHAN_TABLES = [
  "episode_derivation_state", "episode_organization_map", "episode_source_change_queue",
  "episode_spotify_meta", "episode_best_source_spotify_queue", "episode_best_source_youtube_queue",
  "episode_chapters", "episode_embedding_skips", "episode_topic_slug_map",
  "person_extractor_episode_inputs", "clean_text_repair_queue", "episode_clean_text_quarantine",
  "episode_transcript_lexical_chunks",
];
const PODCAST_ORPHAN_TABLES = ["podcast_language_review_queue", "podcast_embedding_failures"];

const COLUMNS = "id, title, rss_url, detected_language, hungarian_score, foreign_score, language_evidence, language_rejection_reason, language_decision";
const PRESERVE_PATH = "language_evidence->manual_correction->>preserve_manual_decision";

function chunks<T>(a: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

export type CleanupOptions = {
  dryRun: boolean; blockFeed: boolean; blockReason: string; limit: number;
  explicitIds: string[] | null; started?: number;
};

export async function runLanguageCleanup(admin: any, opts: CleanupOptions) {
  const { dryRun, blockFeed, blockReason, limit, explicitIds } = opts;
  const started = opts.started ?? Date.now();
  {
    let q = admin.from("podcasts").select(COLUMNS)
      .in("language_decision", FOREIGN_DELETE_DECISIONS)
      .or(CLEANUP_ELIGIBLE_OR)
      .limit(limit);
    if (explicitIds && explicitIds.length) q = q.in("id", explicitIds);
    const { data: targets, error } = await q;
    if (error) throw error;

    const summary = {
      ok: true,
      dry_run: dryRun,
      block_feed: blockFeed,
      scanned: targets?.length || 0,
      protected_skipped: 0,
      state_changed_skipped: 0,
      protected: [] as any[],
      podcasts_deleted: 0,
      episodes_deleted: 0,
      episode_embeddings_deleted: 0,
      podcast_embeddings_deleted: 0,
      chunks_deleted: 0,
      transcripts_deleted: 0,
      clean_text_deleted: 0,
      ai_jobs_deleted: 0,
      staging_deleted: 0,
      discovery_deleted: 0,
      youtube_links_deleted: 0,
      youtube_candidates_deleted: 0,
      orphan_rows_deleted: 0,
      feeds_blocked: 0,
      errors: [] as string[],
      details: [] as any[],
      elapsed_ms: 0,
    };

    const noted = new Set<string>();
    function note(id: string, title: string | null, reason: string) {
      if (noted.has(id)) return;
      noted.add(id);
      if (reason.startsWith("manual_correction_protected")) summary.protected_skipped++;
      else summary.state_changed_skipped++;
      summary.protected.push({ podcast_id: id, title, skipped: reason });
    }
    /** Current row if it may be deleted right now, else why not. */
    async function eligibleNow(id: string): Promise<{ row: any | null; reason: string }> {
      const { data: row, error } = await admin.from("podcasts").select(COLUMNS).eq("id", id).maybeSingle();
      if (error) return { row: null, reason: "state_unavailable" };
      if (!row) return { row: null, reason: "state_changed:gone" };
      if (isCleanupProtected(row.language_evidence)) return { row: null, reason: "manual_correction_protected" };
      if (!FOREIGN_DELETE_DECISIONS.includes(row.language_decision)) return { row: null, reason: "state_changed:no_longer_foreign" };
      return { row, reason: "" };
    }

    // Report (never delete) foreign-rejected shows held back by a manual correction.
    {
      let pq = admin.from("podcasts").select("id, title, language_evidence")
        .in("language_decision", FOREIGN_DELETE_DECISIONS)
        .eq(PRESERVE_PATH, "true").limit(500);
      if (explicitIds && explicitIds.length) pq = pq.in("id", explicitIds);
      const { data: held } = await pq;
      for (const h of (held || [])) if (isCleanupProtected(h.language_evidence)) note(h.id, h.title, "manual_correction_protected");
    }

    for (const selected of (targets || [])) {
      // The selection above can be stale: decide on the row as it is now.
      const first = await eligibleNow(selected.id);
      if (!first.row) { note(selected.id, selected.title, first.reason); continue; }
      const t = first.row;
      const counts = await Promise.all([
        admin.from("episodes").select("id", { count: "exact", head: true }).eq("podcast_id", t.id),
        admin.from("episode_embeddings").select("episode_id", { count: "exact", head: true }).eq("podcast_id", t.id),
        admin.from("podcast_embeddings").select("podcast_id", { count: "exact", head: true }).eq("podcast_id", t.id),
      ]);
      const epCount = counts[0].count || 0;
      const detail: any = {
        podcast_id: t.id, title: t.title, rss_url: t.rss_url,
        will_delete_episodes: epCount,
        will_delete_embeddings: (counts[1].count || 0) + (counts[2].count || 0),
      };

      if (dryRun) { summary.details.push(detail); continue; }

      // Block the feed first: if anything below fails, the show still cannot come back.
      if (blockFeed && t.rss_url) {
        const { error: bErr } = await admin.from("podcast_feed_blocklist").upsert({
          rss_url_key: feedBlocklistKey(t.rss_url), rss_url: t.rss_url, title: t.title,
          reason: blockReason, blocked_by: "language-cleanup-runner",
        }, { onConflict: "rss_url_key" });
        if (bErr) { summary.errors.push(`${t.id}:block:${bErr.message}`); continue; }
        summary.feeds_blocked++;
      }

      // Re-checked before each destructive stage; the final podcast delete repeats it atomically.
      const stillEligible = async (stage: string) => {
        const again = await eligibleNow(t.id);
        if (again.row) return true;
        note(t.id, t.title, `${again.reason}:before_${stage}`);
        return false;
      };

      const { data: eps } = await admin.from("episodes").select("id").eq("podcast_id", t.id).limit(50000);
      const epIds = (eps || []).map((e: any) => e.id);
      const epBatches = chunks(epIds, 150);

      const aiJobsPod = await admin.from("ai_enrichment_jobs").delete({ count: "exact" }).eq("target_type", "podcast").eq("target_id", t.id);
      let aiJobsEp = 0, epClean = 0;
      for (const b of epBatches) {
        aiJobsEp += (await admin.from("ai_enrichment_jobs").delete({ count: "exact" }).eq("target_type", "episode").in("target_id", b)).count || 0;
        epClean += (await admin.from("episode_clean_text").delete({ count: "exact" }).in("episode_id", b)).count || 0;
        for (const table of EPISODE_ORPHAN_TABLES) {
          const r = await admin.from(table).delete({ count: "exact" }).in("episode_id", b);
          if (r.error) summary.errors.push(`${table}:${r.error.message}`.slice(0, 160));
          else summary.orphan_rows_deleted += r.count || 0;
        }
      }
      for (const table of PODCAST_ORPHAN_TABLES) {
        const r = await admin.from(table).delete({ count: "exact" }).eq("podcast_id", t.id);
        if (r.error) summary.errors.push(`${table}:${r.error.message}`.slice(0, 160));
        else summary.orphan_rows_deleted += r.count || 0;
      }

      if (!(await stillEligible("episode_data"))) continue;
      const chunksDel = await admin.from("episode_chunks").delete({ count: "exact" }).eq("podcast_id", t.id);
      const epEmb  = await admin.from("episode_embeddings").delete({ count: "exact" }).eq("podcast_id", t.id);
      const trans  = await admin.from("episode_transcripts").delete({ count: "exact" }).eq("podcast_id", t.id);
      const yt     = await admin.from("episode_youtube_links").delete({ count: "exact" }).eq("podcast_id", t.id);
      const podEmb = await admin.from("podcast_embeddings").delete({ count: "exact" }).eq("podcast_id", t.id);
      const podYt  = await admin.from("podcast_youtube_candidates").delete({ count: "exact" }).eq("podcast_id", t.id);
      await admin.from("podcast_boilerplate_blocks").delete().eq("podcast_id", t.id);
      await admin.from("rss_url_history").delete().eq("podcast_id", t.id);
      if (!(await stillEligible("episodes"))) continue;
      const eps2   = await admin.from("episodes").delete({ count: "exact" }).eq("podcast_id", t.id);
      if (eps2.error) { summary.errors.push(`${t.id}:episodes:${eps2.error.message}`.slice(0, 200)); continue; }
      if (t.rss_url) {
        const st = await admin.from("pi_feed_staging").delete({ count: "exact" }).eq("rss_url", t.rss_url);
        const dq = await admin.from("discovery_queue").delete({ count: "exact" }).eq("rss_url", t.rss_url);
        summary.staging_deleted += st.count || 0;
        summary.discovery_deleted += dq.count || 0;
      }

      // Audit log BEFORE removing the podcast row
      await admin.from("podcast_language_cleanup_log").insert({
        podcast_id: t.id,
        title: t.title,
        rss_url: t.rss_url,
        detected_language: t.detected_language,
        hungarian_score: t.hungarian_score,
        foreign_score: t.foreign_score,
        deletion_reason: blockFeed ? `${blockReason}:feed_blocked` : (t.language_rejection_reason || t.language_decision || "non_hungarian"),
        deleted_related_episode_count: eps2.count || 0,
        deleted_embedding_count: (epEmb.count || 0) + (podEmb.count || 0),
        deleted_ai_job_count: (aiJobsPod.count || 0) + aiJobsEp,
        evidence: t.language_evidence || {},
      });
      // Atomic: the row is removed only if it is still foreign-rejected and not protected right now.
      const podDel = await admin.from("podcasts").delete({ count: "exact" }).eq("id", t.id)
        .in("language_decision", FOREIGN_DELETE_DECISIONS).or(CLEANUP_ELIGIBLE_OR);
      if (podDel.error) { summary.errors.push(`${t.id}:podcast:${podDel.error.message}`.slice(0, 200)); continue; }
      if (!podDel.count) { note(t.id, t.title, "state_changed:before_podcast"); continue; }

      summary.podcasts_deleted          += podDel.count || 0;
      summary.episodes_deleted          += eps2.count || 0;
      summary.episode_embeddings_deleted += epEmb.count || 0;
      summary.podcast_embeddings_deleted += podEmb.count || 0;
      summary.chunks_deleted            += chunksDel.count || 0;
      summary.transcripts_deleted       += trans.count || 0;
      summary.clean_text_deleted        += epClean;
      summary.ai_jobs_deleted           += (aiJobsPod.count || 0) + aiJobsEp;
      summary.youtube_links_deleted     += yt.count || 0;
      summary.youtube_candidates_deleted += podYt.count || 0;
      summary.details.push({ ...detail, deleted: true });
      if (Date.now() - started > 120_000) break;
    }

    return summary;
  }
}
