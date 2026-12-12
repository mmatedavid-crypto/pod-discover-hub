# Podiverzum TrendRadar (B2B) – átadási jegyzet

Cím: `https://podiverzum.hu/intelligence/trendradar` – nem listázott (nincs menüben, sitemapban), `noindex` meta + Cloudflare `X-Robots-Tag: noindex, nofollow` erre a pontos útvonalra. Nem privát: aki ismeri a linket, megnyithatja.

## Adatfolyam
- Forrás: `episode_youtube_links` `status='confirmed'` sorai magyar (`podcasts.language ILIKE 'hu%'`) műsoroknál. Állapot 2026-12-07: 12 902 link, 12 333 egyedi videó, 302 podcast. Elutasított/jelölt párok nem kerülnek be.
- Gyűjtő: Edge Function `trendradar-youtube-collector` (`denyUntrustedCaller` + `checkBackgroundJobsAllowed`), YouTube Data API `videos:batchGetStats?part=statistics` (2026-12-09 óta; közös segéd: `_shared/youtube-batch-stats.ts`, nincs `videos.list` tartalék), ≤50 videó/hívás (1 egység, külön statisztikai kvóta). Kihagyott vagy érvénytelen számú videóhoz nem készül minta; 403/429 megállítja a futást, nincs MI-költség. Az `episode_youtube_links` táblát nem írja.
- Sorrend: az aznap még nem mért videók, előbb az utolsó 45 napban megjelentek, majd a legrégebben mért. Lease (`trendradar_collector_state.lease_until`, 15 perc) gátolja az átfedést; napi egyedi (videó, nap) kulcs.
- Tár: `trendradar_youtube_view_snapshots` – csak `service_role` éri el (RLS, nincs policy).
- Vezérlés: `app_settings.trendradar_collector_controls` (`enabled`, `batch_videos`=1000, `max_batch_videos`≤1500, `daily_quota_units`=2000, `recent_days`=45).
- Állapot: `trendradar_collector_state` (`last_run_at`, `last_claimed/recorded/not_found`, `last_error`, `pending_today`, `last_complete_cycle`, `quota{day,units}`).
- Történeti induló ütem (már nem aktív): `trendradar-youtube-collector-hourly` (`17 * * * *`, teljes napi újramérés), `trendradar-youtube-cleanup-daily` (`41 2 * * *`). Régi jobok változatlanok.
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


## Mérföldkő-napló (privát, 2026-12-09 óta ez az ütemezett mérés)
A napi teljes újramérés helyett a gyűjtő csak azt a videót kérdezi le, amelynek életkor-ellenőrzőpontja éppen esedékes. Migráció: `drizzle/migrations/0200_trendradar_milestone_ledger.sql`; tesztek: `supabase/tests/trendradar_milestones.sql`, `src/test/trendradarMilestones.test.ts`.
- Egy igazságforrás: `trendradar_milestones` (videó + `milestone_hours` egyedi; nyers `view_count`, valódi `observed_at`, `published_at`/`due_at`, `status`, `attempts`, `provenance`). Csak `service_role`; RLS be, policy nincs. Új nyilvános tábla/API/útvonal nincs, rangsor nincs, az engedély-kapcsoló érintetlen.
- Ellenőrzőpontok: `app_settings.trendradar_milestone_controls` – `active_hours` [24,72,168,720] (D1/D3/D7/D30), `display_hours` + [1440,2160,2880] (D60/D90/D120: látszik, de nincs ütemezve). Új horizont = a lista bővítése, sémaváltozás nélkül (a fix `dN_*` oszlopokon túli horizont a `milestones` JSON-ban jelenik meg).
- Szabály (adatbázis kényszeríti): az érték csak akkor érvényes, ha a valódi megfigyelés `due_at` és `due_at + 60 perc` közé esik (mindkét vég beleértve; a türelmi idő 60 percnél nem lehet több). A `due_at` = a YouTube tényleges közzétételi ideje + N óra, nem naptári nap. Rögzített érték nem írható felül; a valódi 0 érvényes; hiányzó/érvénytelen válasz sosem lesz szám.
- Állapotok: `pending`, `valid`, `missed` (ablak mérés nélkül telt el, vagy későn párosított link – utólag nem tölthető), `unavailable` (a YouTube nem adta vissza; legfeljebb 5 próba az ablakon belül, korábbi `unavailable` után 1), `invalid`, `expired` (megőrzési idő után a szám törölve, állapot/időpont marad), nézetben még: `not_scheduled`, `superseded_publication_time` (a közzétételi időt utólag javították; a rögzített sor változatlan, de nem jelenik meg Dn-ként).
- Jogosultság a naplóba: megerősített link, `language_decision='accept_hungarian'` műsor, a link csatornája = a műsor jóváhagyott csatornája, valós múltbeli közzétételi idő, nem előtöltött epizód. Több link ugyanarra a videóra: a legkorábbi (`created_at`, `id`).
- Privát nézetek: `trendradar_milestone_wide_v1` (videónként egy sor, csatorna → műsor → közzététel szerint; `d1/d3/d7/d30/d60/d90/d120` `_views`, `_status`, `_observed_at`, + `milestones` JSON), `trendradar_milestone_channels_v1` (minden elfogadott magyar műsor csatornával, akkor is, ha nincs linkelt videó), `trendradar_milestone_eligible_v1`.
- Futás: `trendradar-youtube-collector` `{"mode":"milestones"}` (alapértelmezett mód); `trendradar_milestone_claim_v2` (közös lease a régi móddal, futásonkénti token: foglalt lease esetén a futás félreáll, és csak a tulajdonos futás engedheti el a lease-t; beiratás + lezárás, legkorábbi határidő elöl; migráció `0201`) → `videos:batchGetStats` ≤50 azonosító/hívás → `trendradar_milestone_record_v1` → `trendradar_milestone_finish_run_v1`. A napi `daily_quota_units` plafon, a belső hitelesítés, az incidens-kapcsoló és a 403/429-es megállás változatlan. A régi `{"mode":"collect"}` csak kifejezett kérésre fut (visszaállításhoz).
- Cron: a meglévő 283-as job (neve változatlanul `trendradar-youtube-collector-hourly`) `2-59/15 * * * *`, törzs `{"mode":"milestones"}`. Visszaállítás: `SELECT cron.alter_job(283, schedule := '17 * * * *', command := <a régi parancs "mode":"collect" törzzsel>)`.
- Megőrzés: `trendradar_cleanup_v1` (napi 284-es job) a napi tábla törlése mellett a megengedett időnél régebbi mérföldkő-számokat is törli (`expired`); a nézet a törlés előtt is elrejti őket. Engedély nélkül 30 nap, tehát egy D1 érték a D30 idejére már lejárhat.
- Kompatibilitás: minden érvényes mérés bekerül a napi `trendradar_youtube_view_snapshots` táblába is, így a nyilvános oldal „legutóbbi nyers szám” listája valódi mérésekből frissül (ritkábban: csak ellenőrzőpontokon). Az állapotmezők jelentése mérföldkő-módban: `pending_today` = a mai UTC nap végéig még esedékes ellenőrzőpontok, `last_complete_cycle` = az a nap, amikor a futás után nem maradt éppen esedékes mérés (nem „teljes napi kör”), `videos_observed_today` = ma ténylegesen mért videók.
- Kezdő adatok: csak a pontosan ablakba eső meglévő napi megfigyelések kerültek át eredeti időponttal és számmal (`seed_daily_snapshot_v1`); visszamenőleges API-lekérés nem volt.

## Megőrzés – tulajdonosi döntés 2026-12-09
- A mérések nem törlődnek: `trendradar_retention_days_v1()` alapból 36500 napot ad, így a napi `trendradar_cleanup_v1` semmit nem töröl és a nézetek semmit nem rejtenek el. Törlés csak kifejezett `app_settings.trendradar_retention_policy = {"delete_after_days": N}` mellett. A fenti „30 nap" leírások történetiek; a rangsor Google-jóváhagyási kapuja változatlan.
- Tulajdonosi döntés 2026-12-09: ezt privát, nem nyilvános tesztként kezeljük, és a YouTube adatmegőrzési szabályának kockázatát egyelőre explicit mellőzzük. Ez nem Google-audit; a rangsor jóváhagyási kapuja változatlan.
- Múltbeli (pl. vidIQ) adat elfogadott tűrése: D1, D3 és D7 ±12 óra, D30 ±2 nap; forrás és tényleges mérési idő megjelölésével, „közelítő" jelzéssel, becslés/interpoláció nélkül. A D1 ±12 órát a tulajdonos 2026-12-09-én külön jóváhagyta. Az élő mérés szabálya (határidő + legfeljebb 60 perc) változatlan. Az import még nincs megépítve.
- Élő vidIQ-minta 2026-12-09: 20 külön csatorna egy-egy legfrissebb, legalább 35 napos videója, 100 kredit. 19 videóhoz volt történeti adat. A korábbi D1 ±6 órás tűréssel 54/80 mérföldkő (67,5%) volt tölthető: D1 4/20 (20%), D3 17/20 (85%), D7 14/20 (70%), D30 19/20 (95%). Az új D1 ±12 órás szabállyal a D1 lefedettség ezen a mintán becsülten kb. 18/20 (90%), az összes mérföldkőé kb. 68/80 (85%). Az adatokat nem írtuk a radarba; 10 kredit maradt.
- Kreditigény a tényleges katalógusra változatlanul 5 kredit/videó: csatornánként 5 videó = 1 632 videó / 8 160 kredit, csatornánként 10 = 2 810 / 14 050, teljes 16 418 videó = 82 090. A minta arányai csak becslést adnak a kitölthető mérföldkövekre, nem garantált lefedettséget.

## Korai YouTube-felfedezés (2026-12-12)
A csatorna új videóit már az RSS/epizód párosítása előtt figyeljük. Google WebSub + célzott, 30 perces Atom-ellenőrzés; privát videóalapú D1/D3/D7/D30 mérések, változatlan 60 perces ablakban. Az eredeti mérés később a megerősített epizódhoz kapcsolható, ha a csatorna és a publikációs idő pontosan megegyezik. Nincs kitalált epizód/párosítás; rangsor és megőrzés változatlan. Aktív gyűjtő: 283-as job, `2-59/5`; felfedezés: 291-es job, `4-59/5`. Részletes szerződés, tesztek és visszaállítás: [trendradar-early-discovery.md](trendradar-early-discovery.md). A fenti napi/óránkénti ütemleírás történeti, nem a jelenlegi működés.

## Tulajdonosi tesztrangsor – 2026-12-12
A tulajdonos kérésére a jóváhagyásra váró figyelmeztetés eltűnt. A meglévő rangsor bejelentkezett adminoknak tesztelésre hozzáférhető a `trendradar_can_rank_v1()` közös, szerveroldali hozzáférés-ellenőrzésén keresztül (0222). A nyilvános Google-jóváhagyási érték változatlan; más látogatók csak nyers adatokat kapnak. A számítás, megőrzés, mérési előzmények és a 283/291/284 ütemezés változatlan. Visszaállítás: a rangsor guardja ismét kizárólag a korábbi approval feltételt ellenőrizze; mérési adatot nem kell módosítani.
