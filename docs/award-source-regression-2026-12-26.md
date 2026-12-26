# Forrásellenőrzési próba – 2026. december 26.

Ez célzott regresszióteszt, nem reprezentatív katalógusminta. A három korábbi,
publikus felületen talált hiba alapján izoláltuk a generálás néhány kockázatát.
Az alábbi tesztmondatok rövid, szintetikus reprodukciók, nem az adások átiratai.

| Nyilvános eset | Ellenőrzés | Elvárt viselkedés |
|---|---|---|
| [Sinoa – Fekete október](https://podiverzum.hu/podcast/sinoa-podcast/fekete-oktober-ki-vedi-meg-europat-az-ai-hackerektol-php2shell-mistral-large-4-e-af7c6cf5) | A 2026. okt. 31-i epizód ajánlója 2024-et mond; a forrásleírás nem adja meg ezt az évet. [Kiadói leírás szindikációja](https://www.radioguide.fm/podcast/sinoa-podcast); [Orange közlemény](https://newsroom.orange.com/orange-cyberdefense-devient-le-premier-partenaire-europeen-de-mistral-ai-pour-la-conception-de-services-de-securite-manages/?lang=fra) az együttműködés dátumához. | A nem igazolt év elutasítása. Ha az év más állításban tényleg szerepel, a téves összekapcsolás nem mehet át ellenőrizetlenül. A forrásban igazolt történelmi év nem hiba. |
| [Zarándok – Mijo Barada](https://podiverzum.hu/podcast/zarandok-ma/a-mi-harcunk-nem-test-es-ver-ellen-van-mijo-barada-a-zarandok-podcastben-67b313f9) | Az ajánló és FAQ úgy fogalmaz, mintha Barada saját magával beszélgetne. A [kiadói cikk](https://zarandok.ma/a-mi-harcunk-nem-test-es-ver-ellen-van-mijo-barada-a-zarandok-podcastben/) Harasztovics Arnoldot nevezi meg kérdezőként. | Új, felcserélt vagy ismételt szereposztás nem kerülhet ki ellenőrizetlen SEO-címként vagy leírásként. |
| HnL464 Pulykadás | Az előző napi főoldali kártyán kettébontott név; [kiadói katalógus](https://podcasts.apple.com/us/podcast/hack-%C3%A9s-l%C3%A1ngos/id1334043708) egyben írja. | A NemesIISSAEnguine összetett név nem bontható két új entitásra az ajánlóban vagy a SEO-ban. |

## A módosítás hatóköre

A jelenlegi lexikális ellenőrzés a forrásban megtalálható szavakat és számokat
összevonva vizsgálja. A kiinduló kód a szintetikus próbában elfogadta SEO-ként
az ismert személynevek és szerepek felcserélését. Ugyancsak elfogadott egy,
másik mondatból áthelyezett évszámot ajánlóként és keresőleírásként.

Az új, célzott őr a szerepet vagy számot hordozó SEO-állítást csak teljes,
eredeti forrásállítással egyező esetben fogadja el. Az ajánlóban nem szó szerint
egyező számállítás a már meglévő, független ellenőrzési ágba kerül. A külön
SEO-ellenőrzéshez nincs új fizetős modellhívás; kétes esetben a biztonságos
meglévő visszaesési ág marad. A pontos forrásállítás és a rövid, valódi
információt hordozó ajánló továbbra is megengedett. Ez nem általános
állítás-ellenőrzés, nem javítja visszamenőleg az éles epizódokat, és nem
módosítja a személy-, cég- vagy tématáblákat.

Offline teszt: `node scripts/test-episode-summary-guard.mjs` és
`node scripts/test-episode-editorial.mjs`. Az utóbbi a valódi runner
belépési pontját hívja helyi adatbázis- és modellstubokkal, hálózati hívás
nélkül. Ellenőrzi a publikált mezőket, a tárolt parsed kimenetet és a hívásszámot.

## Következő lépés

A régi hibák tételes, kiadói forrással végzett ellenőrzése és a 30–50 epizódos
rétegzett próba még szükséges. A javítások először jelölt szövegek legyenek,
forrásazonossággal, eredeti mezővel, CAS/rollback feltételekkel és felülvizsgálattal.
Külön ellenőrizendő, hogy a már meglévő SEO-mezőket a runner visszaesési ága,
illetve a summary-only repair megőrzi-e; egy kézi szerkesztést nem szabad
automatikusan felülírni. A teljes régi állományról és az éles új policy
bevezetettségéről nincs még bizonyíték. Az indokoltan üres kivonatot és üres
entitáslistát nem szabad ugyanazzal a hibajellel költséges újrafeldolgozásra
küldeni, mint a valódi hiányt; az aktuális adatminőség-RPC és repair planner
definíciójának ellenőrzése a következő külön lépés.
