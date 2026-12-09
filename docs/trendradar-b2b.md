# Podiverzum TrendRadar (B2B) – átadási jegyzet

Cím: `https://podiverzum.hu/intelligence/trendradar` – nem listázott (nincs menüben, sitemapban), `noindex` meta + Cloudflare `X-Robots-Tag: noindex, nofollow` erre a pontos útvonalra. Nem privát: aki ismeri a linket, megnyithatja.

## Adatfolyam
- Forrás: `episode_youtube_links` `status='confirmed'` sorai magyar (`podcasts.language ILIKE 'hu%'`) műsoroknál. Állapot 2026-12-07: 12 902 link, 12 333 egyedi videó, 302 podcast. Elutasított/jelölt párok nem kerülnek be.
- Gyűjtő: Edge Function `trendradar-youtube-collector` (`denyUntrustedCaller` + `checkBackgroundJobsAllowed`), YouTube Data API `videos:batchGetStats?part=statistics` (2026-12-09 óta; közös segéd: `_shared/youtube-batch-stats.ts`, nincs `videos.list` tartalék), ≤50 videó/hívás (1 egység, külön statisztikai kvóta). Kihagyott vagy érvénytelen számú videóhoz nem készül minta; 403/429 megállítja a futást, nincs MI-költség. Az `episode_youtube_links` táblát nem írja.
- Sorrend: az aznap még nem mért videók, előbb az utolsó 45 napban megjelentek, majd a legrégebben mért. Lease (`trendradar_collector_state.lease_until`, 15 perc) gátolja az átfedést; napi egyedi (videó, nap) kulcs.
- Tár: `trendradar_youtube_view_snapshots` – csak `service_role` éri el (RLS, nincs policy).
- Vezérlés: `app_settings.trendradar_collector_controls` (`enabled`, `batch_videos`=1000, `max_batch_videos`≤1500, `daily_quota_units`=2000, `recent_days`=45).
- Állapot: `trendradar_collector_state` (`last_run_at`, `last_claimed/recorded/not_found`, `last_error`, `pending_today`, `last_complete_cycle`, `quota{day,units}`).
- Cron: `trendradar-youtube-collector-hourly` (`17 * * * *`, ~13 futás alatt minden videó naponta egyszer, kb. 250 egység/nap), `trendradar-youtube-cleanup-daily` (`41 2 * * *`). Régi jobok változatlanok.
- Első minta 2026-12-07: 300 videó lekérve, 297 rögzítve, 3 nem elérhető, 132 podcast, 6 kvótaegység.

## YouTube-szabályok
- Developer Policies + Derived Metrics Policy: jóváhagyás nélkül a nyers statisztika legfeljebb 30 napig tárolható → `trendradar_cleanup_v1` naponta töröl.
- Csatornák közötti saját származtatott mutató (pontszám, rangsor) csak a Google külön auditált jóváhagyásával közölhető. A kapcsoló: `app_settings.trendradar_analytics_approval` = `{"approved": false, "retention_days": 30}` alapból. Csak admin/service írhatja; nyilvánosan nem olvasható.
- Amíg `approved=false`: `trendradar_ranking_v1` 42501 hibát dob (nincs rejtett rangsor a hálózaton), az oldal nyers nézetszámokat mutat megjelenés szerint rendezve, és a lefedettséget.
- Megjegyzés: a régebbi `youtube-views-backfill` a nézetszámot időkorlát nélkül cache-eli `episode_youtube_links.youtube_view_count`-ban; ezt e munka nem módosította, de a 30 napos szabály szempontjából felülvizsgálandó. 2026-12-09 óta ez is `videos:batchGetStats`-ot hív, és a válaszból kimaradt videóhoz nem ír nullát, a tárolt számot és a `metadata_refreshed_at`-et változatlanul hagyja.

## Bekapcsolás (CSAK tényleges Google-audit után)
`UPDATE app_settings SET value = value || '{"approved": true, "retention_days": <a jóváhagyás szerinti, max 1095>, "approved_ref": "<Google audit azonosító>"}' WHERE key='trendradar_analytics_approval';`
Tulajdonosi jóváhagyás nem YouTube-engedély.

## Kiugrás-számítás (`trendradar_ranking_v1`, tükör: `src/lib/trendradarScoring.ts`)
- Jelölt: ≥10 perces videó, 7 napos (±1) mérés (14 nap választható).
- Alap: ugyanazon műsor előző ≤12 részének azonos korú mediánja; minimum 8 összehasonlító.
- Stabilizált kiugrás = (v7 + 500) / (medián + 500); arány = v7/medián; többlet = v7 − medián.
- Szűrők: `p_min_views` (200), `p_min_extra` (300), `p_max_baseline`, kategória, keresés, 7/30 napos időszak, műsoronként egy találat; LIMIT ≤100.
- Kevés azonos korú mérés esetén üres lista: „adatgyűjtés folyamatban”. 30 napos megőrzés mellett az alap csak gyakori műsoroknál jön össze – a hosszabb megőrzés is jóváhagyás-függő.

## Nyilvános RPC-k
`trendradar_coverage_v1()`, `trendradar_raw_recent_v1(days≤30, search, limit≤100, offset)`, `trendradar_ranking_v1(...)` (jóváhagyáshoz kötött). Írás/claim/cleanup csak `service_role`.
