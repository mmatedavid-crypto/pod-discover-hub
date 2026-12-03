import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("security hardening invariants (2026-12-03)", () => {
  it("gates all privileged background and admin edge functions with caller verification", () => {
    const guarded = [
      "supabase/functions/organizations-backfill-runner/index.ts",
      "supabase/functions/search-text-backfill/index.ts",
      "supabase/functions/episode-chapters-generator/index.ts",
      "supabase/functions/refresh-all-rss/index.ts",
      "supabase/functions/entity-extraction-diff-test/index.ts",
      "supabase/functions/topic-candidates-runner/index.ts",
      "supabase/functions/youtube-chapters-runner/index.ts",
      "supabase/functions/deep-hydrate-runner/index.ts",
      "supabase/functions/live-event-notify/index.ts",
      "supabase/functions/youtube-transcript-fetch/index.ts",
      "supabase/functions/topic-person-confirm/index.ts",
      "supabase/functions/zarandok-biblia-poll/index.ts",
      "supabase/functions/search-backfill/index.ts",
      "supabase/functions/spotify-matcher/index.ts",
      "supabase/functions/title-cleanup-runner/index.ts",
      "supabase/functions/itunes-hu-enumerate/index.ts",
      "supabase/functions/entity-profile-runner/index.ts",
      "supabase/functions/traffic-hourly-report/index.ts",
      "supabase/functions/search-suggest/index.ts",
    ];
    for (const f of guarded) {
      const src = read(f);
      expect(src, f).toContain("denyUntrustedCaller(");
    }
    const ctq = read("supabase/functions/clean-text-repair-queue/index.ts");
    expect(ctq).toContain('isTrustedCaller(req, "clean-text-repair-queue")');
  });

  it("enforces server allowlists and removes hardcoded removed-admin IDs", () => {
    expect(read("supabase/functions/fetch-daily-trends/index.ts")).toContain("ALLOWED_ACTORS");
    expect(read("supabase/functions/ai-feed-scout/index.ts")).toContain("unapproved_source_url");
    expect(read("supabase/functions/queue-drainer-admin/index.ts")).not.toContain("TEMP_ADMIN_USER_ID");
    expect(read("src/pages/AdminAutopilotPage.tsx")).not.toContain("TEMP_ADMIN_USER_ID");
    expect(read("supabase/functions/seo-enrich-admin/index.ts")).not.toContain("...body");
    expect(read("supabase/functions/gsc-weekly-insights/index.ts")).not.toContain("body.recipient_email");
    expect(read("supabase/functions/send-transactional-email/index.ts")).toContain("recipient_not_allowed");
    expect(read("supabase/functions/te-podiverzumod-share/index.ts")).not.toContain("view_count");
    expect(read("supabase/functions/og-image/index.ts")).not.toContain("safePublicFetch(image");
  });

  it("avoids string-interpolated .or() filters in public search lookups", () => {
    expect(read("supabase/functions/search-autocomplete/index.ts")).not.toContain(".or(");
    const hybrid = read("supabase/functions/search-hybrid/index.ts");
    expect(hybrid).not.toContain("normalized_name.eq.${qNorm}");
    expect(hybrid).not.toContain("name.ilike.${infix},short_name.ilike.${infix}");
  });

  it("neutralizes spreadsheet formulas in CSV export scripts", () => {
    for (const f of [
      "scripts/export-clean-text-gold-sample.mjs",
      "scripts/export-clean-text-routing-canary.mjs",
    ]) {
      const src = read(f);
      expect(src, f).toContain("[=+\\-@]");
    }
  });

  it("isolates shadow ranking reports into admin-only podcast_shadow_ranks", () => {
    expect(read("src/pages/AdminHuFormulaShadowPage.tsx")).toContain('.from("podcast_shadow_ranks")');
    expect(read("supabase/functions/hu-formula-v1-shadow/index.ts")).toContain('.from("podcast_shadow_ranks")');
    expect(read("supabase/functions/hu-formula-v2-shadow/index.ts")).toContain('.from("podcast_shadow_ranks")');
  });
});