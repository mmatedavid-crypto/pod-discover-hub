import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Status = "pending" | "verified" | "rejected";
type Candidate = { id: string; title: string; language: string | null; language_conflict: boolean; updated_at: string };
type Rule = { id: string; revision: number; podcast_id: string; series_title: string; match_kind: "title" | "playlist"; title_marker: string | null; playlist_id: string | null; source_url: string; source_quote: string };
type ReviewRow = {
  youtube_video_id: string; youtube_channel_id: string; title: string; published_at: string;
  duration_seconds: number | null; source_url: string; review_status: Status; review_revision: number;
  metadata_fingerprint: string;
  rule_id: string | null; podcast_id: string | null; reason: string | null; blocked_reason: string | null;
  d1_views: number | null; podcast_candidates: Candidate[]; series_rules: Rule[];
};
type Queue = { total: number; rows: ReviewRow[] };
type RpcError = { message?: string; details?: string; code?: string };
const rpc = async (fn: string, args?: Record<string, unknown>) => {
  const { data, error } = await (supabase as any).rpc(fn, args);
  if (error) throw error;
  return data;
};
const statuses: Record<Status, string> = { pending: "Ellenőrzésre vár", verified: "Ellenőrzött", rejected: "Elutasított" };
const blocks: Record<string, string> = {
  metadata_not_verified: "A videó adatai még nincsenek ellenőrizve.", not_public: "A videó nem nyilvános, vagy törölték.",
  missing_or_future_clock: "Még nincs ellenőrzött, múltbeli megjelenési időpont.", live_or_upcoming: "A videó még élő vagy megjelenés előtt áll.",
  short: "A forrás rövid videóként jelölte; teljes epizódként nem fogadható el.",
  short_or_unknown_duration: "Ehhez az útvonalhoz legalább 10 perces, ismert hosszúságú teljes epizód kell.",
  missing_title: "Hiányzik az ellenőrzött videócím.", excerpt_or_trailer: "A cím előzetest vagy kivágott részletet jelez; teljes epizódként nem fogadható el.",
};
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
const nf = new Intl.NumberFormat("hu-HU");
const https = (value: string) => { try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; } };
const conflictMessage = "Az ellenőrzés megnyitása óta megváltozott a döntés, a videó adata vagy a sorozatszabály. A kitöltött mezők megmaradtak. A mentéshez előbb fogadd el és ellenőrizd újra a friss állapotot.";
// Measurements can arrive while a reviewer types. Only changes to the reviewed identity/proof
// invalidate that draft; a higher D1 view count does not silently replace its source snapshot.
const reviewSnapshot = (row: ReviewRow) => JSON.stringify([
  row.review_revision, row.review_status, row.metadata_fingerprint, row.youtube_channel_id,
  row.title, row.published_at, row.duration_seconds, row.source_url, row.blocked_reason,
  row.series_rules.map((r) => [r.id, r.revision, r.podcast_id, r.series_title, r.match_kind, r.title_marker, r.playlist_id, r.source_url, r.source_quote]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  row.podcast_candidates.map((p) => [p.id, p.language, p.language_conflict]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
]);
function CountHint({ value, min }: { value: string; min: number }) {
  return <span className="text-xs text-muted-foreground">Legalább {min} karakter · most {value.trim().length}</span>;
}
function errorText(error: unknown): string {
  const message = (error as RpcError)?.message ?? "";
  if (message.includes("review_conflict")) return conflictMessage;
  if (message.includes("admin_required")) return "Ehhez a művelethez adminisztrátori jogosultság szükséges.";
  if (message.includes("series_title_mismatch")) return "A sorozat megadott megnevezése nem szerepel teljes szóként a videó címében. Válassz igazolt lejátszási listát vagy másik, megfelelő szabályt.";
  if (message.includes("playlist_membership_unproved")) return "A videó tagságát a kiválasztott lejátszási listában külön igazolni kell.";
  if (message.includes("verified_hungarian_show") || message.includes("active_verified_series")) return "A műsor magyar nyelve és aktuális csatornapárja még nem alkalmas erre a jóváhagyásra.";
  if (message.includes("specific_series_title")) return "Adj meg legalább négy karakteres, egyértelmű sorozatnevet. Az általános „podcast” megjelölés nem elég.";
  if (message.includes("video_ineligible")) return "A videó jelenlegi adatai alapján nem fogadható el teljes epizódként. Frissítsd és ellenőrizd az akadály okát.";
  if (message.includes("source_evidence") || message.includes("evidence_required")) return "A forrásbizonyíték hiányos. Ellenőrizd a hivatkozást, az idézett szöveget és a megerősítéseket.";
  return "A művelet nem sikerült. A kitöltött mezők megmaradtak; frissítsd az adatokat, majd próbáld újra.";
}

export default function TrendRadarVideoReview({ userId }: { userId: string }) {
  const client = useQueryClient();
  const [status, setStatus] = useState<Status>("pending");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ReviewRow | null>(null);
  const [conflicted, setConflicted] = useState(false);
  const [pendingRefresh, setPendingRefresh] = useState<ReviewRow | null>(null);
  const [ruleId, setRuleId] = useState("");
  const [proofQuote, setProofQuote] = useState("");
  const [reason, setReason] = useState("");
  const [huConfirmed, setHuConfirmed] = useState(false);
  const [fullConfirmed, setFullConfirmed] = useState(false);
  const [playlistConfirmed, setPlaylistConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [podcastId, setPodcastId] = useState("");
  const [seriesTitle, setSeriesTitle] = useState("");
  const [kind, setKind] = useState<"title" | "playlist">("title");
  const [marker, setMarker] = useState("");
  const [playlistId, setPlaylistId] = useState("");
  const [publisherUrl, setPublisherUrl] = useState("");
  const [publisherQuote, setPublisherQuote] = useState("");
  const [languageProof, setLanguageProof] = useState("");
  const [languageSource, setLanguageSource] = useState("");
  const [languageQuote, setLanguageQuote] = useState("");
  const [languageReason, setLanguageReason] = useState("");
  const [languageConfirmed, setLanguageConfirmed] = useState(false);
  const [languageAudit, setLanguageAudit] = useState<number | null>(null);

  const access = useQuery({ queryKey: ["trendradar-review-access", userId], queryFn: () => rpc("trendradar_review_allowed_v1"), enabled: !!userId, retry: false });
  const queue = useQuery<Queue>({
    queryKey: ["trendradar-video-review", userId, status, offset], enabled: access.data === true,
    queryFn: () => rpc("trendradar_video_review_queue_v1", { p_status: status, p_limit: 20, p_offset: offset }), retry: false,
  });
  useEffect(() => { setSelected(null); setConflicted(false); setPendingRefresh(null); setLanguageAudit(null); setNotice(""); setError(""); }, [userId]);
  useEffect(() => {
    if (!selected || !queue.data) return;
    const updated = queue.data?.rows.find((r) => r.youtube_video_id === selected.youtube_video_id);
    if (updated && reviewSnapshot(updated) !== reviewSnapshot(selected)) {
      setConflicted(true);
      setPendingRefresh(updated);
      setHuConfirmed(false); setFullConfirmed(false); setPlaylistConfirmed(false); setLanguageConfirmed(false);
      setError(conflictMessage); setNotice("");
    }
  }, [queue.data, selected]);

  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["trendradar-video-review", userId] }),
      client.invalidateQueries({ queryKey: ["trendradar-daily-top"] }),
    ]);
  };
  const failed = async (err: unknown) => {
    setError(errorText(err)); setNotice("");
    const isConflict = (err as RpcError)?.message?.includes("review_conflict");
    const detail = (err as RpcError)?.details;
    if (isConflict) {
      setConflicted(true); setPendingRefresh(null);
      setHuConfirmed(false); setFullConfirmed(false); setPlaylistConfirmed(false); setLanguageConfirmed(false);
      try {
        const latest = JSON.parse(detail ?? "null");
        if (latest?.youtube_video_id === selected?.youtube_video_id && typeof latest.review_revision === "number" &&
          typeof latest.metadata_fingerprint === "string" && Array.isArray(latest.series_rules) && Array.isArray(latest.podcast_candidates)) {
          setPendingRefresh({ ...selected!, ...latest });
        }
      } catch { /* Leave the draft visible when the server supplies no detailed conflict state. */ }
    }
    const fresh = await queue.refetch();
    const updated = fresh.data?.rows.find((row) => row.youtube_video_id === selected?.youtube_video_id);
    if (isConflict && updated) setPendingRefresh(updated);
  };
  const review = useMutation({
    mutationFn: (nextStatus: Status) => rpc("trendradar_video_review_v1", {
      p_video_id: selected!.youtube_video_id, p_status: nextStatus, p_expected_revision: selected!.review_revision,
      p_rule_id: nextStatus === "verified" ? ruleId : null,
      p_reason: reason.trim(), p_evidence: nextStatus === "verified" ? {
        source_url: selected!.source_url, source_quote: proofQuote.trim(), hungarian_confirmed: huConfirmed,
        full_episode_confirmed: fullConfirmed, playlist_id: selectedRule?.playlist_id ?? null,
        playlist_membership_confirmed: playlistConfirmed,
        expected_rule_revision: selectedRule?.revision,
        expected_metadata_fingerprint: selected!.metadata_fingerprint,
      } : {},
    }),
    onSuccess: async (_data, nextStatus) => { setNotice(`A döntés elmentve: ${statuses[nextStatus]}. Az eredeti mérések megmaradtak.`); setError(""); setSelected(null); await refresh(); },
    onError: failed,
  });
  const saveRule = useMutation({
    mutationFn: () => rpc("trendradar_series_rule_save_v1", { p_expected_revision: 0, p_rule: {
      podcast_id: podcastId, series_title: seriesTitle.trim(), match_kind: kind,
      title_marker: kind === "title" ? marker.trim() : null, playlist_id: kind === "playlist" ? playlistId.trim() : null,
      source_url: publisherUrl.trim(), source_quote: publisherQuote.trim(), hungarian_evidence: languageProof.trim(), active: true,
    } }),
    onSuccess: async (data: Rule) => {
      setRuleId(data.id); setHuConfirmed(false); setFullConfirmed(false); setPlaylistConfirmed(false);
      setNotice("A sorozat szabálya elmentve. Az egyes videókat továbbra is külön kell ellenőrizni."); setError(""); await refresh();
    }, onError: failed,
  });
  const language = useMutation({
    mutationFn: (candidate: Candidate) => rpc("trendradar_resolve_language_conflict_v1", {
      p_podcast_id: candidate.id, p_expected_language: candidate.language, p_expected_updated_at: candidate.updated_at,
      p_evidence: { source_url: languageSource.trim(), source_quote: languageQuote.trim(), hungarian_confirmed: languageConfirmed }, p_reason: languageReason.trim(),
    }),
    onSuccess: async (data) => { setLanguageAudit(data.audit_id); setNotice("A kiválasztott műsor nyelvi adatellentmondása rendezve, a javítás naplózva."); setError(""); setSelected(null); await refresh(); }, onError: failed,
  });
  const undoLanguage = useMutation({
    mutationFn: () => rpc("trendradar_undo_language_conflict_v1", { p_audit_id: languageAudit, p_reason: "Az adminisztrátor visszavonta az iménti, forrással igazolt nyelvi javítást." }),
    onSuccess: async () => { setLanguageAudit(null); setNotice("A nyelvi javítás visszavonva."); setError(""); await refresh(); }, onError: failed,
  });
  const selectedRule = selected?.series_rules.find((r) => r.id === ruleId);
  const busy = review.isPending || saveRule.isPending || language.isPending || undoLanguage.isPending;
  const validReason = reason.trim().length >= 10;
  const canApprove = !conflicted && !!selected && !!selected.metadata_fingerprint && !selected.blocked_reason && !!selectedRule && validReason && proofQuote.trim().length >= 20 &&
    huConfirmed && fullConfirmed && (selectedRule.match_kind !== "playlist" || playlistConfirmed);
  const canSaveRule = !!podcastId && seriesTitle.trim().length >= 4 && https(publisherUrl.trim()) && publisherQuote.trim().length >= 20 &&
    languageProof.trim().length >= 20 && (kind === "title" ? marker.trim().length >= 4 : /^[A-Za-z0-9_-]{10,100}$/.test(playlistId.trim()));
  const canFixLanguage = languageConfirmed && https(languageSource.trim()) && languageQuote.trim().length >= 40 && /[őű]/i.test(languageQuote) && languageReason.trim().length >= 10;

  const choose = (row: ReviewRow) => {
    setConflicted(false); setPendingRefresh(null);
    setSelected(row); setRuleId(row.rule_id ?? ""); setReason(""); setProofQuote(""); setHuConfirmed(false); setFullConfirmed(false); setPlaylistConfirmed(false);
    setPodcastId(row.podcast_candidates.find((p) => !p.language_conflict)?.id ?? ""); setSeriesTitle(""); setMarker(""); setPlaylistId("");
    setPublisherUrl(""); setPublisherQuote(""); setLanguageProof(""); setLanguageConfirmed(false); setLanguageSource(""); setLanguageQuote(""); setLanguageReason("");
    setNotice(""); setError("");
  };
  const acceptFreshState = () => {
    if (!pendingRefresh) return;
    setSelected(pendingRefresh); setPendingRefresh(null); setConflicted(false);
    if (!pendingRefresh.series_rules.some((rule) => rule.id === ruleId)) setRuleId("");
    setHuConfirmed(false); setFullConfirmed(false); setPlaylistConfirmed(false); setLanguageConfirmed(false);
    setError(""); setNotice("A friss állapotot betöltöttem. A piszkozat megmaradt; ellenőrizd újra a forrást és a sorozatszabályt, majd add meg ismét a megerősítéseket.");
  };
  if (!userId || access.isLoading || access.data !== true) return null;
  return (
    <section className="space-y-4 rounded-xl border border-primary/25 bg-card p-5" aria-label="Privát videóellenőrzés">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="h-5 w-5" />Videók ellenőrzése</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Privát adminisztrátori felület. A csatorna egyezése önmagában nem elég: csak igazolt sorozathoz tartozó, teljes magyar epizód kerülhet a toplistába. Az RSS-párosítás később automatikusan átveszi az elsőbbséget.</p></div>
        <Button size="sm" variant="outline" disabled={queue.isFetching || busy} onClick={() => queue.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Frissítés</Button>
      </div>
      {notice && <p role="status" className="rounded-md bg-primary/10 p-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {languageAudit && <Button variant="outline" size="sm" disabled={busy} onClick={() => undoLanguage.mutate()}>Az iménti nyelvi javítás visszavonása</Button>}
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm">Állapot<select aria-label="Ellenőrzési állapot" value={status} disabled={busy} className={`${selectClass} mt-1`} onChange={(e) => { setStatus(e.target.value as Status); setOffset(0); setSelected(null); }}>
          {Object.entries(statuses).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label>
        <span className="text-sm text-muted-foreground">{queue.data ? `${nf.format(queue.data.total)} videó · a legfeljebb 30 napos feltöltésekből` : "Betöltés…"}</span>
      </div>
      {queue.isError && <p role="alert" className="text-sm text-destructive">Az ellenőrzési lista most nem tölthető be. A Frissítés gombbal újra lekérheted.</p>}
      <div className="grid gap-2">
        {queue.data?.rows.map((row) => <button key={row.youtube_video_id} disabled={busy} onClick={() => choose(row)} className={`rounded-lg border p-3 text-left hover:bg-muted/40 ${selected?.youtube_video_id === row.youtube_video_id ? "border-primary bg-primary/5" : "border-border"}`}>
          <span className="block text-sm font-medium">{row.title}</span><span className="mt-1 block text-xs text-muted-foreground">
            {row.podcast_candidates.map((p) => p.title).join(" / ")} · {row.duration_seconds == null ? "ismeretlen hossz" : `${Math.round(row.duration_seconds / 60)} perc`} · {row.d1_views == null ? "még nincs D1-mérés" : `${nf.format(row.d1_views)} D1-nézés`}
            {row.blocked_reason ? " · jóváhagyási akadály" : ""}</span>
        </button>)}
        {queue.data?.rows.length === 0 && <p className="py-4 text-sm text-muted-foreground">Ebben az állapotban nincs ellenőrizendő videó.</p>}
      </div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <Button variant="outline" size="sm" disabled={busy || offset === 0} onClick={() => { setOffset(Math.max(0, offset - 20)); setSelected(null); }}>Előző 20</Button>
        <span>{Math.floor(offset / 20) + 1}. oldal</span>
        <Button variant="outline" size="sm" disabled={busy || !queue.data || offset + 20 >= queue.data.total} onClick={() => { setOffset(offset + 20); setSelected(null); }}>Következő 20</Button>
      </div>
      {selected && conflicted && <div className="space-y-2 rounded-md border border-amber-500/40 p-3 text-sm">
        {pendingRefresh ? <p>Friss cím: {pendingRefresh.title} · új döntésváltozat: {pendingRefresh.review_revision}. A korábbi piszkozat lent látható; jelenleg nem menthető.</p> :
          <p>Az aktuális állapot még nem érhető el ezen a listán. Frissítsd a listát, vagy keresd meg a videót az új állapot szerinti szűrőben.</p>}
        <Button type="button" variant="outline" disabled={busy || !pendingRefresh} onClick={acceptFreshState}>Friss állapot elfogadása</Button>
      </div>}
      {selected && <fieldset disabled={busy || conflicted} className="space-y-5 rounded-lg border border-border p-4">
        <div><h3 className="font-semibold">{selected.title}</h3><p className="text-xs text-muted-foreground">{statuses[selected.review_status]} · döntésváltozat: {selected.review_revision}</p>
          <a className="mt-2 inline-flex items-center gap-1 text-sm text-primary hover:underline" href={selected.source_url} target="_blank" rel="noopener noreferrer">A pontos videó megnyitása<ExternalLink className="h-3 w-3" /></a></div>
        {selected.blocked_reason && <p role="alert" className="rounded-md bg-amber-500/10 p-3 text-sm">{blocks[selected.blocked_reason] ?? "A videó jelenlegi adatai miatt a jóváhagyás nem elérhető."}</p>}
        <label className="block space-y-1 text-sm">Igazolt sorozat szabálya<select aria-label="Igazolt sorozat szabálya" className={selectClass} value={ruleId} disabled={busy || conflicted} onChange={(e) => { setRuleId(e.target.value); setHuConfirmed(false); setFullConfirmed(false); setPlaylistConfirmed(false); }}>
          <option value="">Válassz egy forrással igazolt szabályt</option>{selected.series_rules.map((r) => <option key={r.id} value={r.id}>{r.series_title} · {r.match_kind === "playlist" ? "lejátszási lista" : "címben szereplő sorozatnév"}</option>)}</select></label>
        {selectedRule && <p className="text-xs text-muted-foreground">Szabály forrása: <a href={selectedRule.source_url} target="_blank" rel="noopener noreferrer" className="underline">kiadói bizonyíték</a>. {selectedRule.match_kind === "title" ? `A címben elvárt sorozatnév: ${selectedRule.title_marker}` : `Igazolt lista: ${selectedRule.playlist_id}`}</p>}
        <details className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">Új sorozatszabály rögzítése kiadói bizonyítékkal</summary><div className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground">A szabály egy meglévő magyar műsort köt konkrét sorozatnévhez vagy lejátszási listához. Létrehozása egyetlen videót sem hagy jóvá automatikusan.</p>
          <label className="block space-y-1 text-sm">Műsor<select aria-label="Sorozatszabály műsora" className={selectClass} value={podcastId} disabled={busy} onChange={(e) => setPodcastId(e.target.value)}><option value="">Válassz műsort</option>{selected.podcast_candidates.map((p) => <option key={p.id} value={p.id} disabled={p.language_conflict}>{p.title}{p.language_conflict ? " – nyelvi adatellenőrzés szükséges" : ""}</option>)}</select></label>
          <label className="block space-y-1 text-sm">Sorozat neve<Input aria-label="Sorozat neve" value={seriesTitle} onChange={(e) => setSeriesTitle(e.target.value)} maxLength={160} /></label>
          <label className="block space-y-1 text-sm">Azonosítás módja<select aria-label="Sorozat azonosításának módja" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as "title" | "playlist")}><option value="title">Egyértelmű sorozatnév a videócímben</option><option value="playlist">Kiadó által igazolt lejátszási lista</option></select></label>
          {kind === "title" ? <label className="block space-y-1 text-sm">A címben szereplő sorozatnév<Input aria-label="A címben szereplő sorozatnév" value={marker} maxLength={120} onChange={(e) => setMarker(e.target.value)} /><span className="text-xs text-muted-foreground">Legalább 4 karakter. A „podcast” vagy „teljes adás” önmagában nem elég.</span></label> :
            <label className="block space-y-1 text-sm">Lejátszási lista azonosítója<Input aria-label="Lejátszási lista azonosítója" value={playlistId} maxLength={100} onChange={(e) => setPlaylistId(e.target.value)} /><span className="text-xs text-muted-foreground">A YouTube-lista címében a list= utáni azonosító.</span></label>}
          <label className="block space-y-1 text-sm">Kiadói forrás címe<Input aria-label="Kiadói forrás címe" type="url" placeholder="https://…" value={publisherUrl} onChange={(e) => setPublisherUrl(e.target.value)} maxLength={2000} /></label>
          <label className="block space-y-1 text-sm">A sorozatot igazoló kiadói szöveg<Textarea aria-label="A sorozatot igazoló kiadói szöveg" value={publisherQuote} onChange={(e) => setPublisherQuote(e.target.value)} maxLength={4000} /><CountHint value={publisherQuote} min={20} /></label>
          <label className="block space-y-1 text-sm">A sorozat magyar nyelvét igazoló bizonyíték<Textarea aria-label="A sorozat magyar nyelvét igazoló bizonyíték" value={languageProof} onChange={(e) => setLanguageProof(e.target.value)} maxLength={4000} /><CountHint value={languageProof} min={20} /></label>
          <Button type="button" variant="outline" disabled={busy || !canSaveRule} onClick={() => saveRule.mutate()}>Sorozatszabály mentése</Button>
        </div></details>
        <label className="block space-y-1 text-sm">Ezt a videót igazoló forrásszöveg<Textarea aria-label="Ezt a videót igazoló forrásszöveg" value={proofQuote} onChange={(e) => setProofQuote(e.target.value)} maxLength={4000} /><CountHint value={proofQuote} min={20} /></label>
        <div className="space-y-2 text-sm">
          <label className="flex items-start gap-2"><input type="checkbox" checked={huConfirmed} onChange={(e) => setHuConfirmed(e.target.checked)} disabled={busy} className="mt-1" />Külön ellenőriztem, hogy ez a videó magyar nyelvű.</label>
          <label className="flex items-start gap-2"><input type="checkbox" checked={fullConfirmed} onChange={(e) => setFullConfirmed(e.target.checked)} disabled={busy} className="mt-1" />Külön ellenőriztem, hogy ez teljes epizód, és nem előzetes, kivágat vagy más csatornatartalom.</label>
          {selectedRule?.match_kind === "playlist" && <label className="flex items-start gap-2"><input type="checkbox" checked={playlistConfirmed} onChange={(e) => setPlaylistConfirmed(e.target.checked)} disabled={busy} className="mt-1" />A videót megnyitottam a megadott, kiadói lejátszási listában, és ellenőriztem a tagságát.</label>}
        </div>
        <label className="block space-y-1 text-sm">A döntés indoka<Textarea aria-label="A döntés indoka" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} /><CountHint value={reason} min={10} /></label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !canApprove} onClick={() => review.mutate("verified")}>Jóváhagyás teljes epizódként</Button>
          <Button variant="outline" disabled={busy || !validReason} onClick={() => review.mutate("rejected")}>Elutasítás indokkal</Button>
          <Button variant="outline" disabled={busy || !validReason} onClick={() => review.mutate("pending")}>Vissza ellenőrzésre</Button>
        </div>
        {!canApprove && !selected.blocked_reason && <p className="text-xs text-muted-foreground">Jóváhagyáshoz válassz igazolt sorozatszabályt, add meg a forrásszöveget és az indokot, majd külön erősítsd meg a videó nyelvét és teljességét.</p>}
        {selected.podcast_candidates.some((p) => p.language_conflict) && <details className="rounded-md border border-amber-500/40 p-3"><summary className="cursor-pointer text-sm font-medium">Nyelvi adatellentmondás rendezése</summary><div className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground">A műsort korábban magyarként fogadtuk el, de a nyelvi címke eltér. Csak az alábbi, külön igazolt műsort javítjuk; a döntés naplózott és visszavonható.</p>
          <label className="block space-y-1 text-sm">A műsor nyelvét bizonyító kiadói forrás<Input aria-label="Nyelvi javítás kiadói forrása" type="url" value={languageSource} maxLength={2000} onChange={(e) => setLanguageSource(e.target.value)} /></label>
          <label className="block space-y-1 text-sm">Magyar forrásszöveg<Textarea aria-label="Nyelvi javítás forrásszövege" value={languageQuote} maxLength={4000} onChange={(e) => setLanguageQuote(e.target.value)} /><CountHint value={languageQuote} min={40} /><span className="block text-xs text-muted-foreground">Magyar nyelvre jellemző ő/ű karaktert is tartalmazó kiadói szöveg szükséges.</span></label>
          <label className="block space-y-1 text-sm">A nyelvi javítás indoka<Textarea aria-label="A nyelvi javítás indoka" value={languageReason} maxLength={2000} onChange={(e) => setLanguageReason(e.target.value)} /><CountHint value={languageReason} min={10} /></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={languageConfirmed} onChange={(e) => setLanguageConfirmed(e.target.checked)} disabled={busy} className="mt-1" />A kiadó forrása alapján ellenőriztem a teljes műsor magyar nyelvét.</label>
          {selected.podcast_candidates.filter((p) => p.language_conflict).map((p) => <Button key={p.id} variant="outline" disabled={busy || !canFixLanguage} onClick={() => language.mutate(p)}>{p.title}: nyelvi címke javítása</Button>)}
        </div></details>}
      </fieldset>}
    </section>
  );
}
