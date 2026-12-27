// Reviewed, dated, source-linked public biographical context for named profiles.
// Never generated from prior summaries. Identity is keyed to the exact person UUID,
// original slug/name and a currently verified episode anchor. No database changes,
// no inferred/updated positions, no private details, and no search traffic included.
export type ReviewedPersonClaim = { text: string; sourceLabel: string; sourceUrl: string; sourceDate: string };
export type ReviewedPersonProfile = {
  personId: string; slug: string; name: string;
  anchorEpisodeId: string; anchorRole: string; anchorMentionType: string;
  label: string; description: string; reviewedAt: string; claims: ReviewedPersonClaim[];
};

export const REVIEWED_PERSON_PROFILES: readonly ReviewedPersonProfile[] = [
  {
    personId: "c4c4cdb3-0eaf-4250-a7ee-5f65d75ea15e", slug: "soltesz-bogi", name: "Soltész Bogi",
    anchorEpisodeId: "404db7cd-c9c9-4864-906b-c131380487a9", anchorRole: "subject", anchorMentionType: "subject",
    label: "MyContacts", description: "Soltész Bogi a MyContacts alkalmazás megálmodója. A Mária Rádió 2026-os HangAdó című adásában a létrehozásához vezető útról esik szó.",
    reviewedAt: "2026-12-27", claims: [
      { text: "A Mária Rádió 2026. május 23-i HangAdójának bemutatása szerint Soltész Bogi egy támogató csapattal hozta létre a MyContacts alkalmazást. A műsor az alkalmazás megszületéséhez vezető utat is bemutatja.", sourceLabel: "Mária Rádió – HangAdó", sourceUrl: "https://mariaradio.podbean.com/e/hangado-csodak-bogi-eleteben/", sourceDate: "2026-05-23" },
    ],
  },
  {
    personId: "b6eeff4c-4c7d-4b71-bebd-19599358e107", slug: "benedek-nikolett", name: "Benedek Nikolett",
    anchorEpisodeId: "f948cf01-8b90-4c4a-b28f-5674e0bedd4f", anchorRole: "participant", anchorMentionType: "guest",
    label: "Best sztárbeszélgetések", description: "Benedek Nikolett, Zalatnay Sarolta lánya, a Best 2021-es podcastinterjújában az Angliából való hazatéréséről és édesanyjával való kapcsolatáról beszélt.",
    reviewedAt: "2026-12-27", claims: [
      { text: "Benedek Nikolett Zalatnay Sarolta lánya. A Best magazin 2021 januárjában közölt podcastinterjújában a külföldről való hazatéréséről és az énekesnővel való kapcsolatáról beszélt.", sourceLabel: "Best magazin / 24.hu – 2021-es interjú", sourceUrl: "https://24.hu/szorakozas/2021/01/08/podcast-best-sztarbeszelgetesek-zalatnay-sarolta-benedek-nikolett/", sourceDate: "2021-01-08" },
      { text: "A Best 2022-es beszélgetésében Zalatnay Sarolta is kitért kettejük kapcsolatára.", sourceLabel: "Best magazin / 24.hu – 2022-es interjú", sourceUrl: "https://24.hu/szorakozas/2022/10/27/podcast-best-sztarbeszelgetesek-zalatnay-sarolta-3/", sourceDate: "2022-10-27" },
    ],
  },
  {
    personId: "43b30a7c-3d72-4ae2-b214-37b5faa162c4", slug: "kunos-balazs", name: "Kunos Balázs",
    anchorEpisodeId: "4c636776-501c-4532-8485-fd32ab9e7864", anchorRole: "participant", anchorMentionType: "guest",
    label: "Samsung, Brandmánia", description: "Kunos Balázs a Samsung magyarországi alelnökeként szerepelt a Brandmánia 2025-ös üzleti podcastjában, ahol a technológiai piacról és az AI-ról beszélt.",
    reviewedAt: "2026-12-27", claims: [
      { text: "A Samsung 2024. szeptemberi közleménye Kunos Balázst magyarországi alelnökként mutatta be. Az okoseszközök és a digitális egészségügyi szolgáltatások összekapcsolásának lehetőségeiről nyilatkozott.", sourceLabel: "Samsung Magyarország – 2024-es közlemény", sourceUrl: "https://www.samsung.com/hu/news/local/samsung-x-doktor24-digitalis-egeszseg-uj-szintre-emelve/", sourceDate: "2024-09-10" },
      { text: "A Brandmánia Meet The Boss 2025 novemberi adásában a prémium okoseszközök piacáról, a versenyhelyzetről és a mesterséges intelligenciáról beszélt.", sourceLabel: "Brandmánia: Meet The Boss – adásjegyzék", sourceUrl: "https://podcasts.apple.com/hu/podcast/brandm%C3%A1nia-meet-the-boss/id1694319166?l=hu", sourceDate: "2025-11-27" },
    ],
  },
  {
    personId: "0d24215a-7dfb-4a54-9d91-39b4bce28da3", slug: "gaspar-kristof", name: "Gáspár Kristóf",
    anchorEpisodeId: "69869b2c-5817-4901-ab65-9084ccbd0ef1", anchorRole: "participant", anchorMentionType: "guest",
    label: "politológus", description: "Gáspár Kristóf politológus és politikai elemző. A Kontroll NEREN TÚL 2025-ös műsorában pártpolitikai beszédet elemzett.",
    reviewedAt: "2026-12-27", claims: [
      { text: "Az Aspen Institute Central Europe 2022 októberében frissített adatlapja szerint Gáspár Kristóf politológiai, közpolitikai és közgazdasági tanulmányokat végzett. A bemutatás akkor a Paradigma Intézet politikai elemzőjeként azonosította.", sourceLabel: "Aspen Institute Central Europe – szakmai bemutatás", sourceUrl: "https://www.aspeninstitutece.org/people-profile/kristof-gaspar/", sourceDate: "2022-10" },
      { text: "A Kontroll NEREN TÚL című műsorában 2025 februárjában Lakner Zoltánnal Magyar Péter kongresszusi beszédét értékelte, közpolitikai és gazdasági témákat is érintve.", sourceLabel: "Kontroll – NEREN TÚL", sourceUrl: "https://www.youtube.com/watch?v=JC5TVHUMmT4", sourceDate: "2025-02-25" },
    ],
  },
  {
    personId: "143c6e2b-4818-4f37-b637-ed30eab5f387", slug: "dr-lichy-jozsef", name: "Dr. Lichy József",
    anchorEpisodeId: "d62b505a-c7e9-4b20-a900-65260eb9e6b6", anchorRole: "participant", anchorMentionType: "guest",
    label: "ügyvéd", description: "Dr. Lichy József ügyvéd a Kisalföld 2025-ös podcastjában az eltűnt villanyszerelők ügyéről és a sértetti képviselet szerepéről beszélt.",
    reviewedAt: "2026-12-27", claims: [
      { text: "A Kisalföld 2025. áprilisi interjúbeszámolója szerint Dr. Lichy József több mint harminc éve dolgozott a jogi pályán, büntetőügyekben védőként és sértetti képviselőként is. A műsorban az eltűnt villanyszerelők ügyében ellátott képviseletéről és az ügyvédi munka szakmai oldaláról beszélt.", sourceLabel: "Kisalföld – podcastbeszámoló", sourceUrl: "https://www.kisalfold.hu/helyi-kek-hirek/2025/04/eltunt-villanyszerelok-ugyved", sourceDate: "2025-04-11" },
    ],
  },
  {
    personId: "02dd02dd-7927-4671-ba2c-364247b47f84", slug: "ziegenham-medard", name: "Ziegenhám Medárd",
    anchorEpisodeId: "801c974f-2e4d-4995-be10-9d3942b32aed", anchorRole: "participant", anchorMentionType: "guest",
    label: "darts szakkommentátor", description: "Ziegenhám Medárd darts szakkommentátor, egykori szövetségi kapitány. A Pázmány Sport 2021-es adásában a darts-világbajnokságokról beszélt.",
    reviewedAt: "2026-12-27", claims: [
      { text: "A Szombathelyi Darts Club 2019-es Darts Talent beszámolója egykori szövetségi kapitányként és a Sport TV darts szakkommentátoraként mutatta be Ziegenhám Medárdot. A rendezvényen fiatal versenyzőket segített szakmai tanácsokkal.", sourceLabel: "Szombathelyi Darts Club – Darts Talent", sourceUrl: "https://www.szdcse.hu/?p=3793", sourceDate: "2019-10-01" },
      { text: "A Pázmány Sport Extra 2021. december 14-i adásában a PDC és a WDF világbajnokságairól, valamint a budapesti European Tour fordulóról beszélgettek vele.", sourceLabel: "Pázmány Sport – eredeti epizód", sourceUrl: "https://podcasters.spotify.com/pod/show/pazmanysport/episodes/Pzmny-Sport-Extra---Ziegenhm-Medrd-e1bn8e2", sourceDate: "2021-12-14" },
    ],
  },
{
  "personId": "3fb0c422-0b1f-49ee-b125-0a4900e56829",
  "slug": "mezei-klaudia",
  "name": "Mezei Klaudia",
  "anchorEpisodeId": "e223a347-315a-4e6d-8120-d904b974f3dd",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "digitális tartalomkészítés",
  "description": "Mezei Klaudia a Blikk TV 2023-as beszélgetésében az előfizetéses online tartalomkészítésről és a közönséggel való kapcsolattartásról beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Mezei Klaudiát a Blikk 2023 februárjában az előfizetéses digitális tartalomkészítés kapcsán mutatta be. Ollári Róberttel közös interjújában az online közönség szerepéről és a tartalomkészítés üzleti oldaláról beszéltek.",
      "sourceLabel": "Blikk TV – nyilvános, 18+ interjú",
      "sourceUrl": "https://www.blikk.hu/blikk-tv/onlyfans-vv-robi-ollari-robert-mezei-klaudia-erotikus-pornograf-tartalmak-millios/r98h49z",
      "sourceDate": "2023-02-17"
    }
  ]
},
{
  "personId": "e9316bcb-0b1d-4ce5-81ee-b5c118d0d5e2",
  "slug": "zalatnai-brigitta",
  "name": "Zalatnai Brigitta",
  "anchorEpisodeId": "abcacf7b-cc3e-46ea-9852-b4b4245dbfe1",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "egykori tévébemondó",
  "description": "Zalatnai Brigitta, a televízióból Palcsó Brigittaként ismert egykori bemondó, az ÉletVezetés podcastban az önismeretről is beszélgetett.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Zalatnai Brigitta a 2026-os Lélektér-interjúban televíziós pályafutásáról beszélt: Palcsó Brigittaként ismerték a nézők, és 27 éven át vezetett műsorokat. A beszélgetésben a televíziós munka és az ismertség tapasztalatai kerültek elő.",
      "sourceLabel": "Lélektér Vígh Vandával – interjú",
      "sourceUrl": "https://www.youtube.com/watch?v=oV711x0fKjU",
      "sourceDate": "2026-04-14"
    },
    {
      "text": "A Gajatri jóga és zarándoklat 2022-es beharangozója az ÉletVezetés spirituális, önismereti podcast műsorvezetőjeként mutatta be.",
      "sourceLabel": "Gajatri – ÉletVezetés beharangozó",
      "sourceUrl": "https://www.spreaker.com/episode/elet-vezetes-zalatnai-brigitta-es-bukki-tamas-aila-beharangozo--48854199",
      "sourceDate": "2022-02-24"
    }
  ]
},
{
  "personId": "4efffdef-6b62-408a-9e96-89d09420e6c3",
  "slug": "planko-gergo",
  "name": "Plankó Gergő",
  "anchorEpisodeId": "453629c0-baa9-459a-9c86-de96b03ec35c",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "újságíró, szerkesztő",
  "description": "Plankó Gergő újságíró, a 444 főszerkesztő-helyettese volt a lap 2026-os közleménye szerint; a 444 podcastjaiban közéleti témákról beszél.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A 444 2026. július 9-i szerkesztőségi közleménye szerint Plankó Gergő a főszerkesztő-helyettesi feladatai mellett a videós tartalmak szerkesztéséért kapott megerősített felelősséget.",
      "sourceLabel": "444 – szerkesztőségi közlemény",
      "sourceUrl": "https://444.hu/2026/07/09/bemutatkozom-augusztustol-en-vagyok-a-444-uj-foszerkesztoje/",
      "sourceDate": "2026-07-09"
    },
    {
      "text": "A 444 Klub 2024. júniusi választásértékelőjén ő kérdezte Uj Pétert és Rényi Pál Dánielt a közéleti eseményekről és a választási eredményekről.",
      "sourceLabel": "444 – választásértékelő",
      "sourceUrl": "https://444.hu/2024/06/13/kozelebb-kerultunk-e-a-rendszer-bukasahoz-valasztasertekelo-a-444-klubban",
      "sourceDate": "2024-06-13"
    }
  ]
},
{
  "personId": "c73e33b0-d601-4278-8ab1-ea342d9f3c79",
  "slug": "kabai-laszlo",
  "name": "Kabai László",
  "anchorEpisodeId": "249476e2-d297-4257-bf3f-16e34aa3e128",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "Irigy Hónaljmirigy dobosa",
  "description": "Kabai László az Irigy Hónaljmirigy dobosa. A Szembe Sorel 2024-es epizódjában zenei pályájáról és a gasztronómia iránti érdeklődéséről mesélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Kabai László az Irigy Hónaljmirigy 25. évfordulóján, 2015-ben adott interjúban elmondta, hogy a zenekar megalakulásakor kezdett dobolni, korábban nem játszott dobon. A beszélgetés a paródiazenekar első fellépéseit és a jubileumi koncert előkészületeit is felidézte.",
      "sourceLabel": "Koncert.hu – jubileumi interjú",
      "sourceUrl": "https://www.koncert.hu/hirek/-/egy-csaladi-hazban-40-reszegnek-zeneltunk--kabai-laszlo-es-a-mirigy-sztori",
      "sourceDate": "2015-12-11"
    },
    {
      "text": "A 2024. márciusi Szembe Sorel műsorban pályaválasztásáról és a zenélés mellett a főzés, étkezés iránti érdeklődéséről beszélt.",
      "sourceLabel": "Szembe Sorel – eredeti epizód",
      "sourceUrl": "https://www.youtube.com/watch?v=K6aTiKy7lZA",
      "sourceDate": "2024-03-30"
    }
  ]
},
{
  "personId": "28ff05d2-240c-46ab-aad3-dfe95c0e64bd",
  "slug": "vincze-emilia",
  "name": "Vincze Emília",
  "anchorEpisodeId": "3a4fca56-cad9-42fd-bf54-9ed37b44b56f",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "közéleti tartalomkészítő",
  "description": "Vincze Emília a Partizán 2024-es .avi adásának és a Selyemzsinór 2026-os közéleti-kulturális beszélgetésének vendége volt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Vincze Emíliával indult a Partizán .avi című műsora 2024 szeptemberében. Az epizód a közéleti nézeteinek hátterét és a feminizmussal kapcsolatos kérdéseket járta körül.",
      "sourceLabel": "Partizán – .avi #01",
      "sourceUrl": "https://rss.com/podcasts/partizan-podcast/1650975/",
      "sourceDate": "2024-09-10"
    },
    {
      "text": "A Selyemzsinór 2026. márciusi adásában Gulyás István Csőre Gáborral és Hegyi Gyulával együtt látta vendégül. A műsorban különböző fogalmakból kiindulva beszélgettek közéleti és kulturális témákról.",
      "sourceLabel": "Selyemzsinór – Titkainkból meglepetés #18",
      "sourceUrl": "https://www.youtube.com/watch?v=vrq_wJ9QUSw",
      "sourceDate": "2026-03-31"
    }
  ]
},
{
  "personId": "6b71f324-64af-4949-ac87-4f51c75454de",
  "slug": "viola-arpad",
  "name": "Viola Árpád",
  "anchorEpisodeId": "1e065ec9-5bad-41cf-a0a7-8eb8fbc2b211",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "idegsebész, gerincsebész",
  "description": "Dr. Viola Árpád idegsebész, gerincsebész. A Kontextus Négyszemközt 2023-as műsorában az életmentő beavatkozásokról beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Semmelweis Egyetem 2026. márciusi szakmai bemutatása szerint Viola Árpád a pozsonyi Comenius Egyetemen szerzett orvosi diplomát, 2007-ben fejezte be PhD-képzését a Semmelweisen, 2010-ben tett idegsebészeti szakvizsgát.",
      "sourceLabel": "Semmelweis Egyetem – Szenior Akadémia",
      "sourceUrl": "https://semmelweis.hu/hirek/2026/03/21/szenior-akademia-fokuszban-az-idoskori-fejserulesek/",
      "sourceDate": "2026-03-21"
    },
    {
      "text": "Ugyanez a 2026-os egyetemi beszámoló a neurotraumatológiai tanszéki csoport vezetőjeként és a Baleseti Központ 2025-től hivatalban lévő főigazgatójaként mutatta be. Az előadás témája az időskori fejsérülések ellátása volt.",
      "sourceLabel": "Semmelweis Egyetem – szakmai előadás",
      "sourceUrl": "https://semmelweis.hu/hirek/2026/03/21/szenior-akademia-fokuszban-az-idoskori-fejserulesek/",
      "sourceDate": "2026-03-21"
    }
  ]
},
{
  "personId": "df83ca04-9b7b-40e6-b0ed-b04ea1364e8e",
  "slug": "korpas-krisztina",
  "name": "Korpás Krisztina",
  "anchorEpisodeId": "263012be-1094-4ced-b218-bd477e5d33ac",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "rádiós szerkesztő",
  "description": "Korpás Krisztina rádiós szerkesztő és műsorvezető. A Klubrádió Hetes Stúdió című adásaiban a hét közéleti eseményeiről beszélgetett.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Korpás Krisztinát a Magyar Narancs 2020. szeptemberi interjúja a Klubrádió Reggeli gyors szerkesztőjeként és a Bonyolult dolgok műsorvezetőjeként mutatta be.",
      "sourceLabel": "Magyar Narancs – interjú",
      "sourceUrl": "https://magyarnarancs.hu/belpol/a-klubradiosok-bizakodnak-nincs-olyan-forgatokonyv-ami-szerint-megszunne-a-radio-133434",
      "sourceDate": "2020-09-23"
    },
    {
      "text": "A Klubrádió 2022. szeptember 28-i Reggeli Személy adásának szerkesztői kreditje is az ő nevét tünteti fel.",
      "sourceLabel": "Klubrádió – Reggeli Személy",
      "sourceUrl": "https://www.youtube.com/watch?v=2tIiDKR3jck",
      "sourceDate": "2022-09-28"
    },
    {
      "text": "A Hetes Stúdió 2025. március 29-i adásjegyzete szerint Bolgár Györggyel, Gulyás Balázzsal és Szénási Sándorral értékelték a hét eseményeit.",
      "sourceLabel": "Klubrádió – eredeti adásarchívum",
      "sourceUrl": "https://www.klubradio.hu/archivum/hetes-studio-megbeszeljuk-a-hetet-2025-marcius-29-szombat-1605-48196",
      "sourceDate": "2025-03-29"
    }
  ]
},
{
  "personId": "81b69644-8c2f-4bd2-b55a-f891ff89e189",
  "slug": "dr-feher-ilona",
  "name": "Dr. Fehér Ilona",
  "anchorEpisodeId": "e0555348-1565-48a1-a8ec-eadf720cffb3",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "gasztrotörténész",
  "description": "Dr. Fehér Ilona gasztrotörténész, népi tésztakészítő. A Magyar Katolikus Rádió Mester-fogás című műsorában a magyar házitészták örökségéről beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Magyar Katolikus Rádió Mester-fogás című adásában 2023 októberében a magyar népi tésztakultúráról és a házi készítésű tésztafélékről beszélt. A műsor gasztrotörténészként és a Dunakanyar Népművészeti Egyesület tagjaként mutatta be.",
      "sourceLabel": "Magyar Katolikus Rádió – Mester-fogás",
      "sourceUrl": "https://katolikusradio.hu/musoraink/adas/626005",
      "sourceDate": "2023-10-20"
    },
    {
      "text": "Az egyesület 2023-as Mesterségek Ünnepe beszámolója szerint a Budai Várban a különböző tájegységek tésztaformáit és elkészítésüket mutatta be a látogatóknak.",
      "sourceLabel": "Dunakanyar Népművészeti Egyesület – eseménybeszámoló",
      "sourceUrl": "https://dunakanyarne.hu/esemenyek/",
      "sourceDate": "2023-08"
    }
  ]
},
{
  "personId": "3c43c4d3-1349-448d-9109-1b31750e3e34",
  "slug": "vereb-istvan",
  "name": "Veréb István",
  "anchorEpisodeId": "8b02c2b9-56a4-45e5-b588-d44d7ffb3048",
  "anchorRole": "subject",
  "anchorMentionType": "subject",
  "label": "Friderikusz Archív",
  "description": "Veréb István Friderikusz Sándor 1991-es riportfilmjének szereplője volt. A Friderikusz Archívban az 1991-es és az 1992-es felvétel is elérhető.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Friderikusz Sándor 1991-ben készített riportfilmet Veréb Istvánról, aki akkoriban kamaszként az üzleti tevékenység iránt érdeklődött. Az Az én mozim egykori riportját 2021-ben tették közzé az archív sorozatban.",
      "sourceLabel": "Friderikusz Archív – Az én mozim",
      "sourceUrl": "https://www.youtube.com/watch?v=ZwIP1SYZxtc",
      "sourceDate": "2021-12-28"
    },
    {
      "text": "A riport után Veréb István a Friderikusz Show 1992-es műsorában is szerepelt. Ennek archív változatát 2023 decemberében tették közzé. Az archív felvételekhez kapcsolódik az adatlap; későbbi életéről nem állít ellenőrizetlen információt.",
      "sourceLabel": "Friderikusz Archív – Friderikusz Show",
      "sourceUrl": "https://www.youtube.com/watch?v=6lkkmqsl1eY",
      "sourceDate": "2023-12-19"
    }
  ]
},
{
  "personId": "3813f523-3bd0-4711-ae05-97f7363186cd",
  "slug": "keszthelyi-gyongyver",
  "name": "Keszthelyi Gyöngyvér",
  "anchorEpisodeId": "67f1635f-a466-45f2-92f2-9c9f86c7bb00",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "Best sztárbeszélgetések",
  "description": "Keszthelyi Gyöngyvér, Somló Tamás volt felesége, a Best 2020-as podcastinterjújában közös emlékeikről és az újrakezdésről beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Best magazin 2020. március 6-i nyilvános interjújában Keszthelyi Gyöngyvért Somló Tamás volt feleségeként mutatta be. A zenészhez kapcsolódó emlékek és a továbblépés adták a beszélgetés témáját.",
      "sourceLabel": "Best magazin / 24.hu – 2020-as interjú",
      "sourceUrl": "https://24.hu/szorakozas/2020/03/06/podcast-best-sztarbeszelgetesek-somlo-tamas-keszthelyi-gyongyver-interju/",
      "sourceDate": "2020-03-06"
    }
  ]
},
{
  "personId": "8a5326e1-5e19-43c0-bd78-785af4ec3161",
  "slug": "heitner-tamas",
  "name": "Heitner Tamás",
  "anchorEpisodeId": "0ec45528-46fb-4a39-9fb6-5fd78918dbc2",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "tranzakciós tanácsadó",
  "description": "Heitner Tamás tranzakciós tanácsadó a Biznisz Boyz 2026-os adásában a cégeladásra felkészülésről és a befektetők szempontjairól beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Biznisz Boyz 2026. novemberi adásában a cégeladás előtt álló vállalkozások felkészítését, a tulajdonostól független működést és a lehetséges felvásárlók eltérő szempontjait tárgyalta Sándorfy Adriánnal és Pál Zoltán Gáborral.",
      "sourceLabel": "Biznisz Boyz – adásjegyzet",
      "sourceUrl": "https://bizniszboyz.hu/cegeladas-eladhato-ceg-heitner-tamas/",
      "sourceDate": "2026-11-03"
    }
  ]
},
{
  "personId": "d9db67f7-ef54-4ea5-ab0b-132200f98aa7",
  "slug": "karpati-ivan",
  "name": "Kárpáti Iván",
  "anchorEpisodeId": "ba80a80e-5c7a-4160-b697-eeb342fc52ae",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "Klubrádió",
  "description": "Kárpáti Iván rádiós szerkesztő, műsorvezető. A Klubrádió Kulcsrakész és Hetes Stúdió című adásaiban is hallható.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Kulcsrakész 2023. május 16-i adását Kárpáti Iván vezette, Varga Judit dekoratőrrel az otthon kialakításáról beszélgetett.",
      "sourceLabel": "Klubrádió – Kulcsrakész",
      "sourceUrl": "https://www.youtube.com/watch?v=6wBu7fGtGRY",
      "sourceDate": "2023-05-16"
    }
  ]
},
{
  "personId": "564b7562-6cdd-4bdc-b90a-7774353dde62",
  "slug": "vadon-jani",
  "name": "Vadon Jani",
  "anchorEpisodeId": "5deb56a9-6242-4e56-94f6-0eef565b80f5",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "rádiós és televíziós műsorvezető",
  "description": "Vadon Jani rádiós és televíziós műsorvezető. A Spektrum Dr. S.O.S. című sorozatában a vadállatorvosok munkáját mutatta be.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Fővárosi Állat- és Növénykert 2024. novemberi közleménye Vadon Janit és dr. Sós Endrét a Spektrum nyolcrészes sorozatának szereplőiként mutatta be. Az állatmentés és fajvédelem mellett a vadállatorvosi munka került középpontba.",
      "sourceLabel": "Fővárosi Állat- és Növénykert – sorozatbemutató",
      "sourceUrl": "https://zoobudapest.com/aktualis/allatkertunk-vezetoje-a-spektrum-legujabb-dokumentumfilm-sorozatanak-egyik-foszereploje/",
      "sourceDate": "2024-11-29"
    },
    {
      "text": "A Media1 2024. decemberi interjújában Sós Endrével közösen beszélt a dokumentumsorozat forgatásairól, a terepi munkáról és a különleges állatmentésekről.",
      "sourceLabel": "Media1 – eredeti podcastinterjú",
      "sourceUrl": "https://vipcast.hu/2024/12/01/sokszor-elerzekenyultem-interju-vadon-jani-musorvezetovel-es-dr-sos-endre-foallatorvossal-media1/9245",
      "sourceDate": "2024-12-01"
    }
  ]
},
{
  "personId": "f95229c7-8e3d-4ebf-9d8a-de8711b153f8",
  "slug": "csanyi-gabriella",
  "name": "Csányi Gabriella",
  "anchorEpisodeId": "d33b64e7-c0f4-4eac-b177-682dd10b78c1",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "vállalkozó, Like Locals",
  "description": "Csányi Gabriella vállalkozó, a Like Locals társalapítója. A RE-BUSINESS 2022-es podcastjában a vállalkozásról és a társadalmi felelősségről beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Like Locals társalapítójaként 2019 júliusában interjút adott az utazási alkalmazásról: a helyiek ajánlásaira épülő városi útvonalakat szerették volna az utazók számára elérhetővé tenni.",
      "sourceLabel": "Origo – eredeti interjú",
      "sourceUrl": "https://www.origo.hu/gazdasag/2019/07/like-locals-interju-csanyi-gabriellaval",
      "sourceDate": "2019-07-23"
    },
    {
      "text": "A RE-BUSINESS 2022-es beszélgetéséről a Forbes is beszámolt. Pistyur Veronika vendégeként az önálló vállalkozásépítésről és a társadalmi felelősség kérdéseiről beszélt.",
      "sourceLabel": "Forbes – podcastszemle",
      "sourceUrl": "https://www.forbes.hu/uzlet/csanyi-gabriella-gazdagok-ado-podcast/",
      "sourceDate": "2022-04"
    }
  ]
},
{
  "personId": "0c5a9709-bfd5-4333-a9f6-954b689f2295",
  "slug": "telihay-adam",
  "name": "Telihay Ádám",
  "anchorEpisodeId": "b63ca3da-d9dc-4373-8883-df3d0189d5ce",
  "anchorRole": "participant",
  "anchorMentionType": "host",
  "label": "Litera Podcast",
  "description": "Telihay Ádám a Litera 2023-as podcastjában Mundruczó Kornéllal Térey János drámáiról és színházi együttműködéseikről beszélgetett.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Litera 2023. októberi podcastinterjújában Mundruczó Kornélt kérdezte Térey János műveiről, a közös alkotói munkáról és a hazai, illetve külföldi színházi gyakorlatról.",
      "sourceLabel": "Litera – eredeti podcastinterjú",
      "sourceUrl": "https://litera.hu/media/litera-podcast/mundruczo-kornel-terey-janosrol-a-mitikus-tortenetek-jol-alltak-neki.html",
      "sourceDate": "2023-10-20"
    }
  ]
},
{
  "personId": "15329f7c-cde6-497a-80b3-099c630c2563",
  "slug": "karacsony-janos",
  "name": "Karácsony János",
  "anchorEpisodeId": "b45cadcc-474d-4d60-bb3e-de0fa9960d58",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "James, gitáros, zeneszerző",
  "description": "Karácsony János (James) gitáros, énekes és zeneszerző, a Generál alapító tagja és az LGT egykori gitárosa. Podcastinterjúi a zenei pályájáról.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Nemzeti Archívum 2026-os pályaképe a Generál alapításánál betöltött szerepét, az LGT-hez 1974-ben történt csatlakozását és a zenekari, valamint szólólemezes munkásságát mutatja be.",
      "sourceLabel": "Nemzeti Archívum – pályakép",
      "sourceUrl": "https://nemzetiarchivum.hu/stories/Karacsony-Janos-zenesz-enekes-75-eves",
      "sourceDate": "2026-08-19"
    },
    {
      "text": "A Müpa 2011. decemberi Hídépítés koncertje a rockzene, a fúziós műfajok és a klasszikus zene találkozását mutatta be, Karácsony János gitárjátékára építve.",
      "sourceLabel": "Müpa – koncertarchívum",
      "sourceUrl": "https://mupa.hu/program/vilagzene-jazz-konnyuzene/karacsony-janos-hidepites-2011-12-19_19-30-fesztivalszinhaz",
      "sourceDate": "2011-12-19"
    }
  ]
},
{
  "personId": "1165b114-34f6-4477-a745-241c04fdb166",
  "slug": "gevai-juli",
  "name": "Gévai Juli",
  "anchorEpisodeId": "c76ebb6c-da42-4492-9766-4bd25cab9f33",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "rádiós műsorvezető",
  "description": "Gévai Juli a Kölyökidő egykori szereplője. A Hatáskeltők 2024-es podcastjában a Balázsék rádióműsorban betöltött szerepéről mesélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Hatáskeltők 2024-es interjúja a Kölyökidő egykori szereplőjeként, illetve a Morning Show korábbi rovatának közreműködőjeként mutatja be. Ferkai Marcellnek a Balázsékban végzett munkájáról és az élő adás kihívásairól beszélt.",
      "sourceLabel": "Hatáskeltők – eredeti interjú és adásjegyzet",
      "sourceUrl": "https://hataskeltok.hu/gevai-juli-interju/",
      "sourceDate": "2024-12-21"
    }
  ]
},
];

type ProfilePerson = {
  id?: string; slug?: string; name?: string; is_public?: boolean; is_indexable?: boolean;
  activation_status?: string | null; identity_status?: string | null; identity_ambiguous?: boolean | null;
  ai_review_status?: string | null; ai_recommended_action?: string | null; needs_human_review_identity?: boolean | null;
};
type ProfileEpisode = { id?: string; verified?: boolean | null; role_type?: string | null; mention_type?: string | null };

export function getReviewedPersonProfile(person: ProfilePerson | null | undefined, episodes: readonly ProfileEpisode[]): ReviewedPersonProfile | null {
  if (!person || person.is_public !== true || person.is_indexable !== true || person.identity_ambiguous !== false
      || person.needs_human_review_identity === true
      || !["normal", "confirmed"].includes(person.identity_status ?? "")
      || person.activation_status !== "active"
      || ["needs_human_review", "duplicate_candidate"].includes(person.ai_review_status ?? "")
      || ["hide", "reject"].includes(person.ai_recommended_action ?? "")) return null;
  const profile = REVIEWED_PERSON_PROFILES.find(p => p.personId === person.id && p.slug === person.slug && p.name === person.name);
  if (!profile || !episodes.slice(0, 40).some(e => e.id === profile.anchorEpisodeId && e.verified === true
      && e.role_type === profile.anchorRole && e.mention_type === profile.anchorMentionType)) return null;
  return profile;
}
