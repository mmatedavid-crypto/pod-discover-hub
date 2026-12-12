import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TrendRadarVideoReview from "@/components/trendradar/TrendRadarVideoReview";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
const baseRow = {
  youtube_video_id: "abc_DEF-1234", youtube_channel_id: "UCaaaaaaaaaaaaaaaaaaaaaa", title: "A műsor új teljes része",
  published_at: "2026-12-12T10:00:00Z", duration_seconds: 3000, source_url: "https://www.youtube.com/watch?v=abc_DEF-1234",
  review_status: "pending", review_revision: 0, rule_id: null, podcast_id: null, reason: null, blocked_reason: null, d1_views: 4321,
  metadata_fingerprint: "source-v1",
  podcast_candidates: [{ id: "pod", title: "A műsor", language: "hu", language_conflict: false, updated_at: "2026-12-12T10:00:00Z" }],
  series_rules: [{ id: "rule", revision: 1, podcast_id: "pod", series_title: "A műsor", match_kind: "title", title_marker: "A műsor", playlist_id: null,
    source_url: "https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa", source_quote: "A kiadó egyértelműen igazolja a teljes magyar sorozatot." }],
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function open(admin = true, overrides = {}) {
  const row = { ...baseRow, ...overrides };
  mocks.rpc.mockImplementation(async (fn: string) => ({ error: null, data:
    fn === "trendradar_review_allowed_v1" ? admin : fn === "trendradar_video_review_queue_v1" ? { rows: [row], total: 1 } : { revision: 1 } }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TrendRadarVideoReview userId="user" /></QueryClientProvider>);
  return { row, client };
}
async function selectAndFill() {
  fireEvent.click(await screen.findByRole("button", { name: /A műsor új teljes része/ }));
  fireEvent.change(screen.getByLabelText("Igazolt sorozat szabálya"), { target: { value: "rule" } });
  fireEvent.change(screen.getByLabelText("Ezt a videót igazoló forrásszöveg"), { target: { value: "A kiadó teljes magyar epizódként nevezi meg ezt a videót." } });
  fireEvent.change(screen.getByLabelText("A döntés indoka"), { target: { value: "A kiadó forrása alapján ellenőriztem az epizódot." } });
}
describe("private native video review UI", () => {
  it("does not load a review queue for an ordinary signed-in user", async () => {
    open(false);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("trendradar_review_allowed_v1", undefined));
    expect(mocks.rpc.mock.calls.some(([fn]) => fn === "trendradar_video_review_queue_v1")).toBe(false);
    expect(screen.queryByRole("heading", { name: "Videók ellenőrzése" })).toBeNull();
  });
  it("requires two initially unchecked per-video confirmations and carries the current revision", async () => {
    open(); await selectAndFill();
    const confirmations = screen.getAllByRole("checkbox");
    expect(confirmations).toHaveLength(2);
    confirmations.forEach((box) => expect(box).not.toBeChecked());
    const approve = screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" });
    expect(approve).toBeDisabled();
    fireEvent.click(confirmations[0]); expect(approve).toBeDisabled();
    fireEvent.click(confirmations[1]); expect(approve).toBeEnabled();
    fireEvent.click(approve);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("trendradar_video_review_v1", expect.objectContaining({
      p_video_id: baseRow.youtube_video_id, p_status: "verified", p_expected_revision: 0, p_rule_id: "rule",
      p_evidence: expect.objectContaining({ source_url: baseRow.source_url, hungarian_confirmed: true, full_episode_confirmed: true,
        expected_rule_revision: 1, expected_metadata_fingerprint: "source-v1" }),
    })));
  });
  it("keeps a blocked clip unapprovable while allowing an explicit rejection", async () => {
    open(true, { blocked_reason: "excerpt_or_trailer" }); await selectAndFill();
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    expect(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("előzetest vagy kivágott részletet");
    fireEvent.click(screen.getByRole("button", { name: "Elutasítás indokkal" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("trendradar_video_review_v1", expect.objectContaining({ p_status: "rejected", p_rule_id: null, p_evidence: {} })));
  });
  it("requires explicit acceptance after a server conflict even when the row left the current queue", async () => {
    const { row } = open(); await selectAndFill();
    mocks.rpc.mockImplementation(async (fn: string) => fn === "trendradar_video_review_v1" ? {
      data: null, error: { code: "40001", message: "review_conflict", details: JSON.stringify({ ...row, review_revision: 4, review_status: "verified", reason: "Másik döntés", rule_id: "rule" }) },
    } : { error: null, data: fn === "trendradar_review_allowed_v1" ? true : { rows: [], total: 0 } });
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("kitöltött mezők megmaradtak"));
    expect(screen.getByLabelText("A döntés indoka")).toHaveValue("A kiadó forrása alapján ellenőriztem az epizódot.");
    expect(screen.getByLabelText("Ezt a videót igazoló forrásszöveg")).toHaveValue("A kiadó teljes magyar epizódként nevezi meg ezt a videót.");
    expect(screen.getByText(/^Ellenőrzésre vár · döntésváltozat: 0$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Elutasítás indokkal" })).toBeDisabled();
    screen.getAllByRole("checkbox").forEach((box) => expect(box).not.toBeChecked());
    fireEvent.click(screen.getByRole("button", { name: "Friss állapot elfogadása" }));
    await waitFor(() => expect(screen.getByText(/^Ellenőrzött · döntésváltozat: 4$/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" })).toBeDisabled();
    expect(screen.getByLabelText("A döntés indoka")).toHaveValue("A kiadó forrása alapján ellenőriztem az epizódot.");
  });
  it.each([
    ["decision", { review_revision: 2 }],
    ["metadata", { metadata_fingerprint: "source-v2" }],
    ["series rule", { series_rules: baseRow.series_rules.map((rule) => ({ ...rule, revision: 2 })) }],
  ])("blocks a stale draft when a background refetch changes the %s snapshot", async (_kind, patch) => {
    const { row, client } = open(); await selectAndFill();
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    expect(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" })).toBeEnabled();
    const latest = { ...row, ...patch };
    act(() => client.setQueryData(["trendradar-video-review", "user", "pending", 0], { rows: [latest], total: 1 }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("kitöltött mezők megmaradtak"));
    expect(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Elutasítás indokkal" })).toBeDisabled();
    expect(screen.getByLabelText("Ezt a videót igazoló forrásszöveg")).toHaveValue("A kiadó teljes magyar epizódként nevezi meg ezt a videót.");
    screen.getAllByRole("checkbox").forEach((box) => expect(box).not.toBeChecked());
    expect(mocks.rpc.mock.calls.some(([fn]) => fn === "trendradar_video_review_v1")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Friss állapot elfogadása" }));
    expect(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" })).toBeDisabled();
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("trendradar_video_review_v1", expect.objectContaining({
      p_expected_revision: latest.review_revision,
      p_evidence: expect.objectContaining({ expected_metadata_fingerprint: latest.metadata_fingerprint,
        expected_rule_revision: latest.series_rules[0].revision }),
    })));
  });
  it("keeps the reviewed snapshot and confirmations when only a measurement counter changes", async () => {
    const { row, client } = open(); await selectAndFill();
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    act(() => client.setQueryData(["trendradar-video-review", "user", "pending", 0], { rows: [{ ...row, d1_views: 5000 }], total: 1 }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Jóváhagyás teljes epizódként" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Friss állapot elfogadása" })).toBeNull();
    screen.getAllByRole("checkbox").forEach((box) => expect(box).toBeChecked());
  });
});
