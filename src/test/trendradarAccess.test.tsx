import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import TrendRadarPage from "@/pages/TrendRadarPage";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), auth: { user: null as null | { id: string }, loading: false } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/lib/seo", () => ({ setSeo: vi.fn() }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });
function open(canRank: boolean, user: null | { id: string }) {
  mocks.auth = { user, loading: false };
  mocks.rpc.mockImplementation(async (fn: string) => ({ error: null, data:
    fn === "trendradar_can_rank_v1" ? canRank : fn === "trendradar_coverage_v1" ? {
      approved: false, eligible_videos: 0, eligible_links: 0, eligible_podcasts: 0,
      hu_podcasts_total: 0, videos_observed_today: 0, podcasts_with_data: 0,
      history_days: 0, retention_days: 36500,
    } : [] }));
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><TrendRadarPage /></MemoryRouter>
  </QueryClientProvider>);
}
describe("TrendRadar private test access", () => {
  it("requests ranking for server-authorized owner even without public approval", async () => {
    open(true, { id: "owner" });
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("trendradar_ranking_v1", expect.any(Object)));
    expect(mocks.rpc.mock.calls.some(([fn]) => fn === "trendradar_raw_recent_v1")).toBe(false);
  });
  it.each([null, { id: "ordinary-user" }])("keeps raw data for unauthorized caller %j", async (user) => {
    open(false, user);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("trendradar_raw_recent_v1", expect.any(Object)));
    expect(mocks.rpc.mock.calls.some(([fn]) => fn === "trendradar_ranking_v1")).toBe(false);
  });
});