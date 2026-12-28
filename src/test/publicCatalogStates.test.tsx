import { renderHook } from "@testing-library/react";
import { useCatalogRequest } from "@/hooks/useCatalogRequest";
import PeopleHubPage from "@/pages/PeopleHubPage";
import CompaniesHubPage from "@/pages/CompaniesHubPage";
import PartiesHubPage from "@/pages/PartiesHubPage";
import CategoriesPage from "@/pages/CategoriesPage";
import IndexAZPage from "@/pages/IndexAZPage";
import ToplistaAllTimePage from "@/pages/ToplistaAllTimePage";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { setSeo } from "@/lib/seo";
import { categoryLabel, categoryHref } from "@/lib/categoryLabels";
import { REVIEWED_SHOW_INTENTS } from "../../supabase/functions/_shared/reviewed-show-intent";
import PodcastDetail from "@/pages/PodcastDetail";
import ToplistaPage from "@/pages/ToplistaPage";
import CategoryDetail from "@/pages/CategoryDetail";
import NewPodcastsPage from "@/pages/NewPodcastsPage";

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: db }));
vi.mock("@/components/Layout", () => ({ default: ({children}: {children: React.ReactNode}) => <main>{children}</main> }));
vi.mock("@/components/smart-player/SmartPlayerProvider", () => ({ useSmartPlayer: () => ({}) }));
vi.mock("@/components/SimilarPodcasts", () => ({ SimilarPodcasts: () => null }));
vi.mock("@/components/PodcastEntitiesCompact", () => ({ PodcastEntitiesCompact: () => null }));
vi.mock("@/components/PodcastFollow", () => ({ PodcastFollow: () => null }));
vi.mock("@/components/PodcastNewEpisodeSubscribe", () => ({ PodcastNewEpisodeSubscribe: () => null }));
vi.mock("@/components/SharePanel", () => ({ SharePanel: () => null }));
vi.mock("@/components/Skeletons", () => ({ PodcastDetailSkeleton: () => <div role="status">Betöltés…</div> }));

function query(result: unknown) {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "in", "gt", "gte", "ilike", "or", "not", "order", "limit", "range", "maybeSingle"]) {
    chain[op] = () => chain;
  }
  const response = Promise.resolve(result);
  chain.then = response.then.bind(response);
  return chain;
}

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((done) => { resolve = done; });
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  document.head.replaceChildren();
  vi.resetAllMocks();
});

describe("Public catalogue states", () => {
  it("updates the existing citation tag on every navigation, including truncated titles", () => {
    document.head.innerHTML = '<meta name="citation_title" content="Kezdőlap">';
    for (const title of ["Kultúra", "Magyar podcastok ".repeat(8) + "| Podiverzum", "Öt"]) {
      setSeo({title});
      const tags = document.head.querySelectorAll<HTMLMetaElement>('meta[name="citation_title"]');
      expect(tags).toHaveLength(1);
      expect(tags[0].content).toBe(document.title);
    }
  });

  it("translates the catalogue without changing the category URL or inventing unknown labels", () => {
    expect(categoryLabel("Comedy")).toBe("Humor");
    expect(categoryHref("Comedy")).toBe("/kategoria/humor");
    expect(categoryLabel("Egyéb")).toBe("Egyéb");
    expect(categoryLabel(null)).toBeNull();
  });

  it("does not present an archive as active or empty while the episodes are in flight", async () => {
    const r = REVIEWED_SHOW_INTENTS.find((s) => s.slug === "podkedd")!;
    const podcast = { id:r.id, title:r.sourceTitle, slug:r.slug, description:r.sourceDescription,
      rss_url:r.rssUrl, language_decision:"accept_hungarian", rss_status:"active", category:"Comedy" };
    const episodes = deferred();
    db.rpc.mockResolvedValue({data:[]});
    db.from.mockImplementation((name) => query(name === "episodes" ? episodes.promise : {data: name === "podcasts" ? podcast : []}));
    render(<MemoryRouter initialEntries={["/podcast/podkedd"]}><Routes>
      <Route path="/podcast/:podcastSlug" element={<PodcastDetail />} />
    </Routes></MemoryRouter>);
    await waitFor(() => expect(db.from).toHaveBeenCalledWith("episodes"));
    expect(screen.getByRole("status")).toBeVisible();
    expect(screen.queryByText("Frissül")).toBeNull();
    expect(screen.queryByText(/még nincsenek epizódjai/)).toBeNull();
    await act(async () => episodes.resolve({data:[{id:"1",slug:"e200",title:"Utolsó adás",published_at:"2018-05-08T00:00:00Z"}]}));
    expect(await screen.findByText("Korábbi adások")).toBeVisible();
    expect(screen.queryByText("Frissül")).toBeNull();
    expect(document.title).toContain(r.title);
  });

  it("keeps the category pending until discovery resolves and reports failure separately", async () => {
    const rows = deferred();
    db.from.mockReturnValueOnce(query({data:[]})).mockImplementation((name) => query(name === "categories" ? {data: {name:"Humor",slug:"humor"}} :
      name === "podcasts" ? {data:null,error:{message:"unavailable"}} : {data:[]}));
    db.rpc.mockReturnValue(rows.promise);
    render(<MemoryRouter initialEntries={["/kategoria/humor"]}><Routes>
      <Route path="/kategoria/:slug" element={<CategoryDetail />} />
    </Routes></MemoryRouter>);
    await waitFor(() => expect(db.rpc).toHaveBeenCalled());
    expect(screen.queryByText(/még nincsenek podcast epizódok/)).toBeNull();
    await act(async () => rows.resolve({data:null,error:{message:"timeout"}}));
    expect(await screen.findByRole("alert")).toBeVisible();
  });

  it("allows retry after a failed chart request without showing an empty filter", async () => {
    db.rpc.mockResolvedValueOnce({error:{message:"timeout"}}).mockResolvedValueOnce({data:[
      {title:"Teszt műsor",id:"1",slug:"teszt",category:"Comedy",sources:[null, {source:"apple",rank:7}],trending_score:0.1}
    ]});
    render(<MemoryRouter><ToplistaPage /></MemoryRouter>);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByText(/Nincs találat/)).toBeNull();
    fireEvent.click(screen.getByText("Újrapróbálom"));
    expect(await screen.findByText("Humor")).toBeVisible();
    fireEvent.click(screen.getByRole("button", {name:"Apple"}));
    expect(screen.getByText("Apple #7")).toBeVisible();
  });

  it("does not call a failed new-shows request an empty catalogue", async () => {
    db.from.mockImplementation(() => query({error:{message:"timeout"}}));
    render(<MemoryRouter><NewPodcastsPage /></MemoryRouter>);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByText(/Jelenleg nincs új műsor/)).toBeNull();
  });
});

describe("Catalogue request isolation", () => {
  it("ignores a late reply from the previous search", async () => {
    const old = deferred();
    const next = deferred();
    const { result, rerender } = renderHook((load: () => Promise<unknown>) =>
      useCatalogRequest(load), { initialProps: () => old.promise });
    rerender(() => next.promise);
    expect(result.current.loading).toBe(true);
    await act(async () => next.resolve(["new"]));
    await act(async () => old.resolve(["stale"]));
    expect(result.current.data).toEqual(["new"]);
  });

  it.each([
    ["people", <PeopleHubPage />],
    ["companies", <CompaniesHubPage />],
    ["parties", <PartiesHubPage />],
    ["categories", <CategoriesPage />],
    ["all-time chart", <ToplistaAllTimePage />],
    ...(["podcastok", "cegek", "szemelyek", "temak"] as const).map((kind) =>
      [kind, <IndexAZPage kind={kind} />] as [string, React.ReactElement]),
  ] as Array<[string, React.ReactElement]>)("renders a retry option on %s instead of a false empty state", async (_, page) => {
    db.from.mockImplementation((name) => query(name === "people" && page.type === PeopleHubPage
      ? {data:[]} : {error:{message:"timeout"}}));
    db.rpc.mockImplementation(async (name) => name === "people_alpha_letter_counts"
      ? {data:[]} : {error:{message:"timeout"}});
    render(<MemoryRouter>{page}</MemoryRouter>);
    expect((await screen.findAllByRole("alert")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Nincs találat\.|Nincs még tartalom\.|Nincs több személy\./)).toBeNull();
  });
});
