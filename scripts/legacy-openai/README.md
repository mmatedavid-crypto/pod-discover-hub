# Korábbi epizódajánlók ellenőrzése az OpenAI Batch API-val

Kézi indítású Node.js 24 eszköz. Az adatbázis felől kizárólag SELECT műveletet végez. A munkapéldány, a költségfoglalás és a döntések egy privát helyi SQLite-fájlba kerülnek. Nincs automatikus publikálás, javítás, ütemezés vagy másik AI-szolgáltatóra váltás. A normál ajánlóíró folyamat változatlan.

## Előkészítés, költés nélkül

A projekt gyökeréből, POSIX rendszeren futtatható. Az exporthoz psql és egy kizárólag olvasásra jogosult PGSERVICE profil kell. A teljes állományhoz statikus másolat ajánlott. A profilban a clean_text_content_hash függvény olvasási célú meghívása is legyen elérhető. A PostgreSQL kapcsolatot a Node-program nem használja.

```bash
set -eo pipefail
umask 077
D=scripts/legacy-openai
WORK="$HOME/podiverzum-audit.local"
node --test "$D/audit.test.mjs"
# Első oldal, legfeljebb 500 rekord. Az export UUID-sorrendű.
bash "$D/export.sh" | node "$D/audit.mjs" prepare "$WORK"
node "$D/audit.mjs" status "$WORK"
```

A teljes állomány ugyanabba a munkakönyvtárba olvasható. Az alábbi parancs legfeljebb 1000 darab 500-as oldalt olvas, a végén leáll. Megszakítás után az első paraméter helyén az utolsó biztosan elkészült oldal kurzorát lehet megadni. Bizonytalanság esetén indulj a nulláról. A változatlan sorokat az eszköz kihagyja, az ugyanazon azonosítóhoz tartozó megváltozott forrásnál megáll. A korábbi köteg lezárásáig tartsd meg a munkakönyvtárat.

```bash
bash "$D/export.sh" 00000000-0000-0000-0000-000000000000 1000 | node "$D/audit.mjs" prepare "$WORK"
```

Az export a 2026. december 21. budapesti éjfél előtt AI-val gazdagított, nem üres ajánlókat választja ki, description, transcript vagy ismeretlen forrásjelöléssel. A dátum az ai_enriched_at közelítése. A hiányzó dátum, az átmeneti nap és a különleges szerkesztői források külön vizsgálatot igényelnek. Az ismeretlen forrás nem bizonyít gépi szerzőséget. A 44 és 500 epizódos korábbi próbák adatait a repó nem tartalmazza.

## OpenAI-futtatás

Csak a submit küld új modellfeladatot. Az OPENAI_API_KEY környezeti változót a futtató gép titokkezelőjében add meg. A webes alkalmazás, az ügyféloldali kód és a GitHub nem kap kulcsot. A helyi kulcsnak hozzá kell férnie a Files és a Batch API-hoz, illetve a két modellhez. A jogosultság és a privát forrásrészletek továbbíthatósága futás előtt ellenőrizendő.

```bash
# Fizetős első kör. A számok a sorlimitet és az összesített USD-keretet jelentik.
node "$D/audit.mjs" submit "$WORK" first 500 1 --send-openai
# A poll csak állapotot kér le és kész eredményeket dolgoz fel.
node "$D/audit.mjs" poll "$WORK"
node "$D/audit.mjs" status "$WORK"
# Csak ha a pending.second nem üres, külön fizetős második vélemény.
node "$D/audit.mjs" submit "$WORK" second 500 1 --send-openai
node "$D/audit.mjs" poll "$WORK"
node "$D/audit.mjs" report "$WORK" > "$WORK/report.jsonl"
```

A poll parancsot a feldolgozás végéig időnként újra kell futtatni. Egy munkakönyvtárban egyetlen aktív köteg engedélyezett. Kötegenként maximum 5000 sor és 120 MB. Először a kiemelt, majd a normál és kontrolltételek jönnek. A teljes vizsgálatban a submit és poll lépések ismételhetők, amíg a pending kiürül. Az első kör várható díja nem tartalmazza a még ismeretlen számú második véleményt. A program minden köteg előtt ellenőrzi a parancsban megadott, az adott helyi naplóra összesített keretet. A megadható maximum 100 USD. A foglalás a teljes bemenet UTF-8 bájtméretével, további 512 token tartalékkal és a teljes 768 tokenes kimeneti limittel számol. A köteg ezért a megadott darabszámnál kisebb is lehet. Ez helyi védelem, a szolgáltató számlázását nem korlátozza. Külön munkakönyvtárak költése nem adódik össze automatikusan.

A beküldés idejére szóló foglalást a program a hálózati hívások előtt rögzíti. A fájlfeltöltés hibája a köteg létrehozása előtt felszabadítja a foglalást. A köteglétrehozás bizonytalan kimenetelénél az automatikus ismétlés tiltott. A status által jelzett inputfájl és metadata.audit alapján azonosítsd a köteget az OpenAI-nál. A poll utolsó opcionális paramétere az így megtalált batch azonosító. A program ellenőrzi az egyezést. Ha nem igazolható a távoli állapot, a napló zárolva marad. Hiányos vagy hibás eredménynél a teljes köteg foglalása megmarad a költségelszámolásban.

## Minőség és adatkezelés

- A protectedEpisode és literaryFallbackFields védi az ismert kézi, irodalmi és speciális eseteket. Az episodeSources és noEditorialSource adja a forrásablakot. A quality_status nélküli régi soroknál a decideCleanText és validateCleanOutput helyben újraértékeli az RSS-t. Kifejezett elutasítást nem ír felül.
- A checkEpisodeSummary előszűrésként fut az elérhető ablakon. Az új program nem gyárt visszamenőleges írói önellenőrzést. A priority jelző kizárólag sorrendet és szükség esetén újabb véleményt jelent. A forrás nélküli recheck_source, a protected és a túlméretes oversize kimarad a modellhívásokból.
- A kérés kizárólag a műsornevet, címet, dátumot, ajánlót és a forrásablakot tartalmazza. Legfeljebb 2500 karakteres leírás vagy egy 4000 karakteres átiratkezdet és 800 karakteres leírás kerül az ellenőrhöz. Az ablakon kívüli információ hiánya nem cáfolat. A vitás esetet a teljes forrásban is vissza kell keresni.
- A második modell az első ítéletétől függetlenül olvassa ugyanazt az anyagot. A két kör egybehangzó, átfedő ellentmondása is csak contradiction_candidate. A disagreement, manual_review, editorial és incomplete külön kezelendő. A supported és supported_twice jelzésekhez is célszerű véletlen kontroll. Egyetlen státusz sem ír az éles táblákba.
- A claim és evidence UTF-16 pozíciók a helyi payload mezőiben, az első pontos találatnál. Az indoklás modellkimenet, bizalmas szöveget is tartalmazhat. A jelentés és a SQLite-fájl kizárólag belső használatú. A gépi riport nem tartalmazza a teljes bemenetet. A Batch-fájlok lejárata a bemenetnél 48 óra, a kimenetnél 7 nap. A store értéke false. A kiértékelés befejezése után a helyi adatokat a projekt megőrzési rendje szerint kezeld.

## Költségbecslés

A [2026. december 22-én ellenőrzött rövid kontextusú Batch-díjak](https://developers.openai.com/api/docs/pricing) millió tokenenként a GPT-6 Luna esetén 0,05 USD bemenet és 0,25 USD kimenet, a GPT-6.1 Terra esetén 0,50 és 2,50 USD. Árváltozáskor a policy.mjs díjtábláját frissíteni kell. A normál API-kedvezményt nem vonjuk le másodszor. A program figyelmen kívül hagyja a gyorsítótárazási kedvezményt.

Az 500 független, csak helyben előkészített tétel közül 454 volt küldhető. Az első kör becslése 0,0378 USD, az átlagos méretű kérések tizedének újraellenőrzésével együtt mintegy 0,076 USD. A 161 592 tételes kiinduló állományon ugyanezekkel az arányokkal körülbelül 24,41 USD. A becslés a JSON-bájtok harmadával és átlagosan 120 kimeneti tokennel számol. A tényleges számlázás és a hibaarány csak valódi hívások után mérhető. Külső keresés, átírás és javítás nincs az árban.

[Batch útmutató](https://developers.openai.com/api/docs/guides/batch) · [Strukturált válaszok](https://developers.openai.com/api/docs/guides/structured-outputs)
