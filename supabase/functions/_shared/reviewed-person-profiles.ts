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
{
  "personId": "e4f165c6-4dda-4f55-9042-1f6d610c5db3",
  "slug": "koteles-leander",
  "name": "Köteles Leander",
  "anchorEpisodeId": "cb0764ea-6dfc-44b1-b0e9-2bc7a0b49e69",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "énekes, dalszerző, Leander Kills",
  "description": "Köteles Leander énekes és dalszerző, a Leander Rising és a Leander Kills frontembere. Podcastok a rockzenei pályájáról és szimfonikus produkcióiról.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Leander Kills énekeseként és basszusgitárosaként 2018 februárjában a Kisalföldnek beszélt A Dal műsoráról, a zenekari turnékról és a rockzene szimfonikus hangszereléséről.",
      "sourceLabel": "Kisalföld – eredeti interjú",
      "sourceUrl": "https://www.kisalfold.hu/bulvar-celeb/2018/02/koteles-leander-csak-nyerhet-a-dallal-a-leander-kills-interju",
      "sourceDate": "2018-02"
    },
    {
      "text": "A Margitszigeti Színház 2026 júliusában a Leander Szimfonik augusztusi bemutatóját hirdette meg, amelyben Pejtsik Péter karmester, a Szolnoki Szimfonikus Zenekar és a VoiceStation kórus kapcsolta össze a rock- és klasszikus zenei hangzást.",
      "sourceLabel": "Margitszigeti Színház – koncertelőzetes",
      "sourceUrl": "https://margitszigetiszinhaz.hu/metal-szerzemenyek-komolyzenei-kontosben-osbemutatora-keszul-leander-a-margitszigeten/",
      "sourceDate": "2026-07-27"
    }
  ]
},
{
  "personId": "2c3c1f96-4f83-4027-84f2-ed8b34437f08",
  "slug": "kun-balint",
  "name": "Kun Bálint",
  "anchorEpisodeId": "bddbccd1-c647-401d-a9c2-ef7f926efa19",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "Carson Coma, billentyűs",
  "description": "Kun Bálint a Carson Coma billentyűse. A zenekari interjúk mellett a Telex After 2024-es válogatásában saját zenei inspirációit mutatta be.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Telex After 2024 márciusában a Carson Coma első MVM Dome-koncertje előtt közölt, Kun Bálint által összeállított zenei válogatást. A billentyűs a zene és a hétköznapi élmények kapcsolatáról is írt.",
      "sourceLabel": "Telex After – szerzői zenei válogatás",
      "sourceUrl": "https://telex.hu/after/2024/03/30/telex-after-x-carson-coma-playlist-vol-6-kun-balint",
      "sourceDate": "2024-03-30"
    }
  ]
},
{
  "personId": "613e526b-e2f7-4e6d-847d-a2f2e68d79a6",
  "slug": "dorozsmai-gergo",
  "name": "Dorozsmai Gergő",
  "anchorEpisodeId": "9c867efa-bb6a-4376-a454-7a4be7f5c3d7",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "zenész, hangmérnök, producer",
  "description": "Dorozsmai Gergő zenész, hangmérnök és producer; a The Moog, a Gustave Tiger és a Mayberian Sanskülotts kapcsán is ismert.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Recorder 2021 novemberi A Nagy Évem adásában Dorozsmai Gergő a The Moog külföldi próbálkozásairól, a Gustave Tiger létrejöttéről, a Mayberian Sanskülottsban végzett munkájáról és produceri pályájáról beszélt.",
      "sourceLabel": "Recorder – eredeti podcastinterjú",
      "sourceUrl": "https://recorder.blog.hu/2021/11/08/_mar_mindenki_a_zenekarbol_valami_kulso_megvaltasra_vart_dorozsmai_gergo_a_nagy_evem_podcastban",
      "sourceDate": "2021-11-08"
    },
    {
      "text": "A Magyar Narancs 2021 márciusi interjújában a Gustave Tiger gitáros-producereként a zenekar 2020 végi dupla lemezének és a közös alkotói munkának a hátteréről mesélt a formáció másik két tagjával.",
      "sourceLabel": "Magyar Narancs – zenekari interjú",
      "sourceUrl": "https://magyarnarancs.hu/zene2/valami-muveszetszeruseg-237227",
      "sourceDate": "2021-03-31"
    }
  ]
},
{
  "personId": "a64d3e60-4020-4cd0-be9f-652c0a39452b",
  "slug": "fabok-gyorgy",
  "name": "Fabók György",
  "anchorEpisodeId": "e969a2e0-8ffa-45bd-b92f-8e4366c87608",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "banki fizetési szakértő",
  "description": "Fabók György az OTP Bank kártyaelfogadási szakértője. Podcastok az elektronikus fizetésről, a qvikről és az új kereskedői megoldásokról.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az OTP Bank 2026. december 1-jén megjelent podcastja Fabók Györgyöt a kártyaelfogadási értékesítési osztály vezetőjeként mutatta be. Az elektronikus fizetési szokások, a qvik és a fizetési terminálok fejlődése került szóba.",
      "sourceLabel": "OTP Bank – eredeti podcast és átirat",
      "sourceUrl": "https://www.otpbank.hu/portal/hu/hirek/podcast",
      "sourceDate": "2026-12-01"
    }
  ]
},
{
  "personId": "fb7993aa-bdf2-4f05-8f2e-b543115cb00f",
  "slug": "bacsa-botond",
  "name": "Bacsa Botond",
  "anchorEpisodeId": "d712b1af-0816-49f1-8f9a-044f2f340f09",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "Klubrádió, műsorvezető",
  "description": "Bacsa Botond a Klubrádió közéleti műsorainak munkatársa, a Kemény dió című beszélgetéssorozat műsorvezetője.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Klubrádió 2026. július 21-i Kemény dió adásában Bacsa Botond Haraszti Miklóst és Zárug Péter Farkast kérdezte a magyar jobboldal politikai változásairól.",
      "sourceLabel": "Klubrádió – eredeti műsor",
      "sourceUrl": "https://www.youtube.com/watch?v=5dcny60rwyw",
      "sourceDate": "2026-07-21"
    },
    {
      "text": "A Kemény dió 2026. augusztus 5-i adásában Szabó Andrea és Zsolt Péter voltak a vendégei; a beszélgetés a társadalmi párbeszéd lehetőségeivel foglalkozott.",
      "sourceLabel": "Klubrádió – eredeti műsor",
      "sourceUrl": "https://www.youtube.com/watch?v=trhqYS4LIBk",
      "sourceDate": "2026-08-05"
    }
  ]
},
{
  "personId": "53a24d1d-46ba-4be7-9cb4-e48a4ac0542c",
  "slug": "bona-zsombor",
  "name": "Bóna Zsombor",
  "anchorEpisodeId": "f89f770e-ccf3-42bf-bd44-94daaded16b8",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "Carson Coma, gitáros",
  "description": "Bóna Zsombor a Carson Coma gitárosa. A Koncertsztorik podcastban a zenekari fellépésekről, turnékról és a közönséggel való kapcsolatról mesélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Recorder 2023 augusztusában megjelent Koncertsztorik adásában Gaál Péterrel együtt a Carson Coma első fellépéseit, a korai klubkoncerteket és a Budapest Park nagy közönsége előtti zenélést idézte fel.",
      "sourceLabel": "Recorder – eredeti podcastinterjú",
      "sourceUrl": "https://recorder.blog.hu/2023/08/03/carson_coma_stresszesebb_bemennunk_egy_plazaba_mint_felmenni_a_szinpadra_koncertsztorik_podcast",
      "sourceDate": "2023-08-03"
    },
    {
      "text": "A Telex After 2024 márciusában a Carson Coma első arénakoncertjét megelőző sorozatban közölte Bóna Zsombor saját, műfajilag változatos zenei válogatását.",
      "sourceLabel": "Telex After – szerzői zenei válogatás",
      "sourceUrl": "https://telex.hu/after/2024/03/09/telex-after-x-carson-coma-playlist-vol-3-bona-zsombor",
      "sourceDate": "2024-03-09"
    }
  ]
},
{
  "personId": "15724a13-c70f-4a6a-bea1-2c129787b6cd",
  "slug": "arvai-anita",
  "name": "Árvai Anita",
  "anchorEpisodeId": "8c985ea3-a6b9-48ae-8ad8-3f090c173331",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "Veganeeta, gasztronómiai vállalkozó",
  "description": "Árvai Anita, a Veganeeta néven ismert gasztronómiai vállalkozó a növényi konyhával és a korábbi balatoni Veganeeta Home-mal vált ismertté.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A 82nullanulla 2023 májusában a Veganeeta Home tulajdonosaként mutatta be Árvai Anitát. A balatonalmádi étterem új helyszínre költözésekor a növényi alapanyagokra és a szezonális kínálatra helyezte a hangsúlyt.",
      "sourceLabel": "82nullanulla – gasztronómiai hír",
      "sourceUrl": "https://82nullanulla.hu/cikkek/2023/05/19/hamarosan-megnyitja-kapuit-az-uj-veganeeta-home-balatonalmadiban.html",
      "sourceDate": "2023-05-19"
    }
  ]
},
{
  "personId": "41ba0a44-5a24-4b5a-9cb2-654d9c40e570",
  "slug": "ronyai-julia",
  "name": "Rónyai Júlia",
  "anchorEpisodeId": "f325e80e-dda1-4e67-bf00-100decd7a4a9",
  "anchorRole": "participant",
  "anchorMentionType": "host",
  "label": "műsorszerkesztő",
  "description": "Rónyai Júlia az Önkényes Mérvadó 2026-os adásainak egyik név szerint feltüntetett szerkesztője.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az Önkényes Mérvadó 2026. július 3-i, #1218-as adásának eredeti leírása Rónyai Júliát jelöli meg szerkesztőként. A műsorban az egészségügyi dolgozókról, a hőhullámról és a jövővel kapcsolatos kérdésekről beszélgettek.",
      "sourceLabel": "Önkényes Mérvadó – eredeti műsorleírás",
      "sourceUrl": "https://www.youtube.com/watch?v=SOeMpIwPe0M",
      "sourceDate": "2026-07-03"
    }
  ]
},
{
  "personId": "f09779e9-9ed4-4db9-92c7-d20f5fae780b",
  "slug": "hafra-luca",
  "name": "Háfra Luca",
  "anchorEpisodeId": "fdc41f9a-b7e5-4199-a150-3ac2ecf783af",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "kézilabdázó",
  "description": "Háfra Luca kézilabdázó; a Ferencvárosban mutatkozott be, a Pénzügyőr után 2023-ban az ÉRD csapatához igazolt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az Érd Most 2023. július 2-i interjúja Háfra Luca Ferencvárosban kezdődő pályafutásáról, pénzügyőrös időszakáról és az ÉRD-hez igazolásáról számolt be. A játékos a korábbi edzőjével való szakmai kapcsolatról is beszélt.",
      "sourceLabel": "Érd Most – eredeti sportinterjú",
      "sourceUrl": "https://erdmost.hu/2023/07/02/fo-eroforrasa-a-pozitivitas-epp-ilyen-jatekos-kellett-erdnek/",
      "sourceDate": "2023-07-02"
    }
  ]
},
{
  "personId": "0488ada8-491d-4304-8766-2b97b87112df",
  "slug": "sapkas-pirez",
  "name": "Sapkás Piréz",
  "anchorEpisodeId": "4595afa4-6141-4258-b9b9-2d7b359e67ff",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "videós, televíziós szereplő",
  "description": "Sapkás Piréz videós, az RTL Árulók című műsorának 2026-ban bemutatott nyertese. A 444 podcastjában médiabeli szerepléseiről beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A 444 2026. október 31-i videóinterjúja Sapkás Pirézt YouTube-videósként és az RTL Árulók című műsorának nyerteseként mutatta be. A beszélgetés podcastként is megjelent.",
      "sourceLabel": "444 – eredeti videó- és podcastinterjú",
      "sourceUrl": "https://444.hu/2026/10/31/olyan-hangot-kepviselek-amivel-nem-nagyon-talalkozni-a-teveben",
      "sourceDate": "2026-10-31"
    }
  ]
},
{
  "personId": "7e6999f2-d864-4440-b33d-765c505666ed",
  "slug": "matray-laszlo",
  "name": "Mátray László",
  "anchorEpisodeId": "9809c48a-1c32-4941-8268-326ae69eef5b",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "színművész",
  "description": "Mátray László színművész a sepsiszentgyörgyi Tamási Áron Színház tagjaként és a Hunyadi sorozat Szilágyi Mihályaként ismert.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Szabadság 2025. májusi interjúja Mátray Lászlót a Tamási Áron Színház színművészeként mutatta be. A Hunyadi sorozatban Szilágyi Mihályt alakította; a beszélgetés a színészi alkotómunka és korábbi színpadi szerepei kapcsán is készült.",
      "sourceLabel": "Szabadság – eredeti színészinterjú",
      "sourceUrl": "https://szabadsag.ro/article/amig-az-ember-eljut-az-igazi-megoldasig-addig-muszaj-marcangolnia-magat",
      "sourceDate": "2025-05-09"
    }
  ]
},
{
  "personId": "e0447340-8d2d-41db-84b4-400ab1c39043",
  "slug": "novak-zoltan",
  "name": "Novák Zoltán",
  "anchorEpisodeId": "ba5ac6e0-6420-4897-91a4-f23bd6f46fc4",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "politikai elemző",
  "description": "Novák Zoltán a Méltányosság Politikaelemző Központ projektigazgatójaként szerepelt az InfoRádió Aréna 2026-os műsorában.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az InfoRádió 2026. június 24-i Aréna adásának leírása Novák Zoltánt a Méltányosság Politikaelemző Központ projektigazgatójaként azonosítja. A műsor alkotmányos és közpolitikai kérdésekkel foglalkozott.",
      "sourceLabel": "InfoRádió – eredeti Aréna-adás",
      "sourceUrl": "https://www.youtube.com/watch?v=O2HS-pubg5w",
      "sourceDate": "2026-06-24"
    }
  ]
},
{
  "personId": "404012a1-9198-46f6-97c4-009b3be311dc",
  "slug": "engi-kla",
  "name": "Engi Klára",
  "anchorEpisodeId": "97737588-0c0f-48b4-834c-30ab493efcb9",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "egykori jégtáncos",
  "description": "Engi Klára jégtáncos Tóth Attilával együtt szerepelt a Szabad Európa Rádió 1991-es, 2024-ben újraközölt archív interjújában.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Szabad Európa 2024. december 1-jén újraközölt egy 1991. április 28-i rádióbeszélgetést Engi Klárával és Tóth Attilával. Az interjú felidézte az 1989-es világbajnokság negyedik helyezését, valamint az amatőr és profi sport közötti választás kérdését.",
      "sourceLabel": "Szabad Európa – eredeti archív interjú",
      "sourceUrl": "https://hungary.rferl.org/a/mindenki-a-sajat-stilusaban-a-legjobb-archiv-beszelgetes-az-engi-toth-jegtancparossal/33189030.html",
      "sourceDate": "2024-12-01"
    }
  ]
},
{
  "personId": "b3631a95-783e-4018-920f-7497e3524fe8",
  "slug": "hu-csin-tao",
  "name": "Hu Csin-tao",
  "anchorEpisodeId": "deef3347-537d-447c-92d6-93896b3f03b5",
  "anchorRole": "subject",
  "anchorMentionType": "subject",
  "label": "egykori kínai pártvezető",
  "description": "Hu Csin-tao (Hu Jintao) egykori kínai pártvezető; 2012-ben Hszi Csin-ping követte a Kínai Kommunista Párt főtitkári tisztségében.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az amerikai U.S.–China Economic and Security Review Commission 2012. december 21-i kutatási jelentése külön tárgyalta a Kínai Kommunista Párt 18. kongresszusát, amelyen Hu Csin-tao a párt főtitkári és a központi katonai bizottság elnöki tisztségét Hszi Csin-pingnek adta át.",
      "sourceLabel": "USCC – 2012-es kutatási jelentés",
      "sourceUrl": "https://www.uscc.gov/sites/default/files/Research/18th-CCP_PartyCongress_Overview.pdf",
      "sourceDate": "2012-12-21"
    }
  ]
},
{
  "personId": "83ff9b29-2888-4997-969c-30351507f8ba",
  "slug": "szikra-levente",
  "name": "Szikra Levente",
  "anchorEpisodeId": "fa7fd688-2efb-460d-adf9-f704d070e9ab",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "politikai elemző",
  "description": "Szikra Levente az Alapjogokért Központ vezető elemzőjeként vett részt a Kommentár Klub 2024-es közéleti beszélgetésében.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az M5 Kommentár Klub 2024. március 10-i műsora Szikra Leventét az Alapjogokért Központ vezető elemzőjeként mutatta be. A vendégek az állam működésének alapjairól és az államrend védelméről beszélgettek.",
      "sourceLabel": "M5 – eredeti Kommentár Klub-adás",
      "sourceUrl": "https://www.youtube.com/watch?v=Q-QDN9ByQU0",
      "sourceDate": "2024-03-10"
    }
  ]
},
{
  "personId": "0b505418-afdf-41b9-be2b-0d75b1ebfef4",
  "slug": "hatvani-toth-erika",
  "name": "Hatvani Tóth Erika",
  "anchorEpisodeId": "fdce16f7-e041-4de0-bc67-d042c1c73c3d",
  "anchorRole": "participant",
  "anchorMentionType": "host",
  "label": "rádiós műsorvezető",
  "description": "Hatvani Tóth Erika a Kossuth Rádió Felkelő című közéleti és gazdasági műsorának 2026-ban szereplő műsorvezetője.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Nemzeti Hírügynökség 2026. október 20-i tudósításának képaláírása Hatvani Tóth Erikát a Kossuth Rádió Felkelő című műsorában műsorvezetőként azonosítja. A reggeli adásban a költségvetés és a gazdaság kérdéseiről készült interjú.",
      "sourceLabel": "MTI – a Felkelő 2026. október 20-i tudósítása",
      "sourceUrl": "https://mti.hu/hirek/2026/10/20/magyar-peter-jovore-24-szazalekos-gazdasagi-novekedessel-es-3-szazalekos",
      "sourceDate": "2026-10-20"
    }
  ]
},
{
  "personId": "71a0d5be-e82f-4fe6-b85a-45dc53cd0768",
  "slug": "karli-peter",
  "name": "Karli Péter",
  "anchorEpisodeId": "44fd1df0-2033-42b4-ab3a-4efb6e594d66",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "üzleti tanácsadó",
  "description": "Karli Péter a Heal Partners szakértőjeként a magyar magánegészségügyi piacról készített elemzéseket, és a Portfolio Checklistben is megszólalt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Portfolio 2023. augusztus 3-án Karli Péter és Vály Zsófia (Heal Partners) közös elemzését közölte a magyar magánegészségügyi szolgáltatások gazdasági szerepéről és a piac méretének változásáról.",
      "sourceLabel": "Portfolio – szerzői gazdasági elemzés",
      "sourceUrl": "https://www.portfolio.hu/gazdasag/20230803/800-milliardos-uzlet-lett-a-magyar-maganegeszsegugy-gyorsan-felszippantotta-a-rendszer-a-halapenzeket-631467",
      "sourceDate": "2023-08-03"
    }
  ]
},
{
  "personId": "8fd777d2-dda0-4efa-b3ce-64912f93852d",
  "slug": "kegl-agnes",
  "name": "Kégl Ágnes",
  "anchorEpisodeId": "136a4525-49cb-4dba-ba45-1a1b561120da",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "újságíró, szerző",
  "description": "Kégl Ágnes újságíró, az Óriáskerék című 2022-es kötet szerzője. Galántai Zsuzsa műsorában könyvéről és külföldi tapasztalatairól beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Next21 Kiadó gondozásában megjelent Óriáskerék e-könyvkiadásának dátuma az OLVAS bibliográfiai adatlapja szerint 2022. augusztus 2. A kötetben a szerző magyarországi és angliai életútját dolgozza fel.",
      "sourceLabel": "OLVAS – a kötet bibliográfiai adatlapja",
      "sourceUrl": "https://www.maximkiado.hu/termekek/oriaskerek-e-konyv",
      "sourceDate": "2022-08-02"
    }
  ]
},
{
  "personId": "4a159498-2d19-4ece-a3bd-a157e5f48771",
  "slug": "hak-kovacs-tamas",
  "name": "Hák-Kovács Tamás",
  "anchorEpisodeId": "dbeb842c-214c-4607-b062-3848a29e3ae1",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "bankvezető",
  "description": "Hák-Kovács Tamás nemzetközi bankvezetői pályával rendelkezik; 2026-ban a bolgár DSK Bank vezérigazgatójaként szerepelt az Aranykalitka podcastban.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Hák-Kovács Tamás a Telex 2026. november 27-i interjújában beszélt több évtizedes bankvezetői tapasztalatáról és az Indotek irányításának átvételére vonatkozó, 2027 januárjára tervezett váltásról. Az interjú idején a bolgár DSK Bank vezetője volt.",
      "sourceLabel": "Telex – 2026-os vezetői interjú",
      "sourceUrl": "https://telex.hu/gazdasag/2026/11/27/jellinek-daniel-tiborcz-istvan-hak-kovacs-tamas-indotek",
      "sourceDate": "2026-11-27"
    }
  ]
},
{
  "personId": "d61c304d-90cf-4312-8e60-e94f40bf6ddc",
  "slug": "duchaj-aron",
  "name": "Duchaj Áron",
  "anchorEpisodeId": "0a4afa70-90a6-4fd6-a52c-750a416e0de5",
  "anchorRole": "participant",
  "anchorMentionType": "host",
  "label": "zenei újságíró, podcastműsorvezető",
  "description": "Duchaj Áron a HammerWorld és a Ric$ & Green munkatársa, a Fegyvertársak zenei podcast társműsorvezetője.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Shockmagazin 2026. április 2-i beszámolója szerint a Fegyvertársak Duchaj Áron és Szénégető Richárd közös podcastja. A műsor zenei híreket és aktualitásokat dolgoz fel meghívott vendégekkel.",
      "sourceLabel": "Shockmagazin – Fegyvertársak műsorbeszámoló",
      "sourceUrl": "https://www.shockmagazin.hu/kulturshock/fegyvertarsak-hallgass-podcasteket-shock-reszvetellel",
      "sourceDate": "2026-04-02"
    }
  ]
},
{
  "personId": "3df56fbf-672b-4bc9-b856-379759b063d0",
  "slug": "mukics-daniel",
  "name": "Mukics Dániel",
  "anchorEpisodeId": "80fcd79a-9e99-4de7-86ab-96958053e0ac",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "tűzoltó ezredes, szóvivő",
  "description": "Mukics Dániel tűzoltó ezredes, a BM Országos Katasztrófavédelmi Főigazgatóság szóvivője; közbiztonsági és megelőzési témákról nyilatkozik.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Kontroll 2026. december 26-i beszámolójában Mukics Dániel a katasztrófavédelem szóvivőjeként az ünnepi riasztások alakulásáról tájékoztatott. Nyilvános szereplései között rendszeresen jelen vannak a baleset- és tűzmegelőzési kérdések.",
      "sourceLabel": "Kontroll – 2026-os szóvivői nyilatkozat",
      "sourceUrl": "https://kontroll.hu/belfold/langok-balesetek-rosszulletek-igy-telik-a-karacsony-a-tuzoltoknal-es-a-mentoknel/",
      "sourceDate": "2026-12-26"
    }
  ]
},
{
  "personId": "05b05082-748c-45c5-87f1-d05d32c939bb",
  "slug": "deutsch-peter",
  "name": "Deutsch Péter",
  "anchorEpisodeId": "53bea220-980b-4cfe-af80-386283aa97a6",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "rabbi és műsorvezető",
  "description": "Deutsch Péter rabbi az ATV Tejjel-mézzel című, zsidó gasztronómiai és kulturális sorozatának egyik 2026-os műsorvezetője.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Tejjel-mézzel című, a Mazsihisz által készített 2026-os sorozat műsorvezetőiként Deutsch Pétert és Deutsch-Fehérváry Mercédeszt nevezi meg a 2026. december 8-i Ugytudjuk-beszámoló. A műsor vidéki kulturális helyszíneket és a kóser gasztronómiát mutatja be.",
      "sourceLabel": "Ugytudjuk – a 2026-os sorozat ismertetése",
      "sourceUrl": "https://ugytudjuk.hu/cikk/2026-12-08_szombathelyi-gasztrokult-premier-csutortokon-jon-a-tejjel-mezzel",
      "sourceDate": "2026-12-08"
    }
  ]
},
{
  "personId": "7664bc0d-1a75-4bfa-9317-b16a45b9a58c",
  "slug": "stelbaczky-tibor",
  "name": "Stelbaczky Tibor",
  "anchorEpisodeId": "ace8f0c4-ea20-45b5-a397-8163db8b1cdf",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "diplomata, energiapolitikai szakértő",
  "description": "Stelbaczky Tibor magyar diplomata; 2024-ben az EU Külügyi Szolgálatának energiadiplomáciai főtanácsadója, az Európa Pont 2025-ös vendége.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A 2024. szeptemberi Budapest Energy and Security Talks előadói névsorában Stelbaczky Tibor az Európai Külügyi Szolgálat energiadiplomáciai főtanácsadójaként szerepelt. A bemutatás szerint korábban Magyarország brüsszeli állandó EU-képviseletén dolgozott, többek között annak vezetőjeként.",
      "sourceLabel": "Budapest Energy and Security Talks – előadói bemutatás",
      "sourceUrl": "https://bestalks.eib.hu/speakers-2024",
      "sourceDate": "2024-09"
    }
  ]
},
{
  "personId": "b6ba08b6-1791-4677-854f-4aaf1a6ae21c",
  "slug": "hesz-mate",
  "name": "Hesz Máté",
  "anchorEpisodeId": "cef1c102-e198-4086-a777-83ee5c88cdb1",
  "anchorRole": "mention",
  "anchorMentionType": "mentioned",
  "label": "egykori válogatott vízilabdázó",
  "description": "Hesz Máté egykori válogatott vízilabdázó, sportvezető és a Magyar Vízilabda Szövetség korábbi főtitkára.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A békéscsabai vízilabdaklub 2019. január 3-án jelentette be, hogy Hesz Máté lett a szakmai igazgatója. A klub pályafutás-összefoglalója szerint korábban utánpótlás-világbajnoki címet szerzett, később több élvonalbeli csapatban játszott, majd a Magyar Vízilabda Szövetségnél vállalt vezetői feladatokat.",
      "sourceLabel": "Csabai Csirkefogók VK – klubközlemény",
      "sourceUrl": "https://csabapolo.hu/site/hesz-mate-kozremukodesevel-sokat-fejlodhet-a-szakmai-munka-klubunkban/",
      "sourceDate": "2019-01-03"
    }
  ]
},
{
  "personId": "ad6e0b4e-ed7f-4bb8-8134-f6ab6e7eec39",
  "slug": "kanya-kata",
  "name": "Kánya Kata",
  "anchorEpisodeId": "c7fc17e1-69c9-4539-bfe5-5bee2dfe1ec1",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "színésznő, műsorvezető, párkapcsolati tanácsadó",
  "description": "Kánya Kata egykori színésznő és műsorvezető, társkeresési tanácsadással foglalkozik. Podcastokban a párkeresés és a kapcsolatok kérdéseiről beszél.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Szimpatika 2014 októberében készült interjújában Kánya Kata a színpadi pályáról a rádiós és televíziós műsorvezetésre való áttéréséről, beszélgetős műsorairól, valamint társkereső vállalkozásának kialakulásáról mesélt.",
      "sourceLabel": "Szimpatika – pályaképinterjú",
      "sourceUrl": "https://szimpatika.hu/mindent_meg_kell_tenni_hogy_tarsat_talaljunk",
      "sourceDate": "2014-10"
    }
  ]
},
{
  "personId": "f9c6346c-e396-4c0c-9d66-80b0c4700cef",
  "slug": "mikucza-zsolt",
  "name": "Mikucza Zsolt",
  "anchorEpisodeId": "4dd805cb-557d-4382-84c2-25ae0d5263d2",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "horgászati és természetvédelmi szakember",
  "description": "Mikucza Zsolt a Leveleki-víztározóhoz kapcsolódó természetvédelmi múzeum kezdeményezője; a Rókamájban horgászatról és múzeumépítésről beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A SZON 2025. augusztusi riportja Mikucza Zsoltot a Hidvégi Béla Leveleki Horgász-Vadász Természetvédelmi Múzeum kezdeményezőjeként mutatta be. A gyűjtemény bővítéséről és a horgászattal, illetve vadászattal kapcsolatos tárgyak megőrzéséről is nyilatkozott.",
      "sourceLabel": "SZON – múzeumi riport",
      "sourceUrl": "https://www.szon.hu/helyi-eletstilus/2025/08/szuletesnap-a-muzeumban-az-ikonikus-vadasszal",
      "sourceDate": "2025-08"
    }
  ]
},
{
  "personId": "9fb84db5-4aba-45ea-bff5-cccd850e4b18",
  "slug": "dario-amodei",
  "name": "Dario Amodei",
  "anchorEpisodeId": "1878b9d2-9594-4e13-9963-298df40c3086",
  "anchorRole": "subject",
  "anchorMentionType": "subject",
  "label": "MI-kutató, az Anthropic társalapítója",
  "description": "Dario Amodei mesterségesintelligencia-kutató, az Anthropic társalapítója és vezérigazgatója. Magyar podcastokban az MI-fejlesztés kapcsán említik.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az Anthropic 2026. október 26-i tőkepiaci beadványa szerint Dario Amodei 2021 januárjától a vállalat társalapítója és vezérigazgatója. Az Anthropic előtt az OpenAI kutatási vezetésében és a Google Brain kutatócsoportjában dolgozott.",
      "sourceLabel": "SEC – Anthropic S-1 beadvány",
      "sourceUrl": "https://www.sec.gov/Archives/edgar/data/2130357/000162828026067168/anthropicpbc-sx1.htm",
      "sourceDate": "2026-10-26"
    }
  ]
},
{
  "personId": "f6f26316-afa3-46b4-89a2-896d49e657b5",
  "slug": "mohai-gabor",
  "name": "Mohai Gábor",
  "anchorEpisodeId": "7f81a4c2-956f-48b4-92e8-b63c1a2d1c67",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "bemondó, előadóművész",
  "description": "Mohai Gábor Táncsics Mihály- és Kazinczy-díjas bemondó, rádiós és televíziós műsorvezető, előadóművész.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Kazinczy-díj Alapítvány 2012-es méltatása szerint Mohai Gábor 1974 és 1978 között a debreceni Csokonai Színházban játszott, majd a Magyar Rádiónál, később a Magyar Televízióban dolgozott bemondóként. A rádiós és televíziós munka mellett irodalmi esteket is rendezett.",
      "sourceLabel": "Kazinczy-díj Alapítvány – 2012-es laudáció",
      "sourceUrl": "https://kazinczy-alapitvany.hu/kazinczy-dij/kazinczy-dij-laudaciok-2012/",
      "sourceDate": "2012-04"
    },
    {
      "text": "Az nlc 2024. január 24-i cikke az előző évben Táncsics Mihály-díjjal elismert műsorvezetőként mutatta be Mohai Gábort, aki a rádiózás mellett verses előadásokkal is foglalkozott.",
      "sourceLabel": "nlc – pályakép",
      "sourceUrl": "https://nlc.hu/tv_sztarok/20240124/emlekszel-ra-friss-fotok-a-legendas-bemondorol-mohai-gaborrol/",
      "sourceDate": "2024-01-24"
    }
  ]
},
{
  "personId": "b9b83a38-ceea-4976-bb5e-9b58248b2368",
  "slug": "kovesdi-zsofia",
  "name": "Kövesdi Zsófia",
  "anchorEpisodeId": "4acbf6e0-513f-4c66-9725-83ff665cd76d",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "borász",
  "description": "Kövesdi Zsófia a villányi Jammertal Borbirtok vezető borásza. A Szellem a palackból és az Alapvetés podcast vendégeként borászatról beszélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A MédiaKlikk 2024. július 1-i adása a villányi Jammertal főborászaként mutatta be Kövesdi Zsófiát, aki korábban több európai és tengerentúli borvidéken szerzett tapasztalatot.",
      "sourceLabel": "MédiaKlikk – Borhölgyeink interjú",
      "sourceUrl": "https://mediaklikk.hu/podcast/szellem-a-palackbol/cikk/2024/07/01/borholgyeink-kovesdi-zsofia-jammertal-birtok-villany-szellem-a-palackbol-podcast-173-resz/",
      "sourceDate": "2024-07-01"
    },
    {
      "text": "A Portfolio 2026. február 19-i Alapvetés-adásában a borpiaci fogyasztói szokások változását, a termelési környezet kihívásait és a 2025-ös szüret tapasztalatait értékelte.",
      "sourceLabel": "Portfolio – Alapvetés interjú",
      "sourceUrl": "https://www.portfolio.hu/podcast/20260219/valtozas-kell-a-magyar-bornak-kerdes-lesz-e-aki-megveszi-10-ev-mulva-819060",
      "sourceDate": "2026-02-19"
    }
  ]
},
{
  "personId": "197c1add-a700-4640-a26e-7492c19c5a79",
  "slug": "congo-ashanti-roy",
  "name": "Congo Ashanti Roy",
  "anchorEpisodeId": "3ec056ed-efbe-4b9e-893c-587422aacd6a",
  "anchorRole": "mention",
  "anchorMentionType": "mentioned",
  "label": "jamaicai reggaeénekes",
  "description": "Congo Ashanti Roy (Roy Johnson) jamaicai reggaeénekes, a The Congos tagjaként vált ismertté. Felvétele a Tilos Rádió RootStation tracklistáján szerepel.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Cosmopolite koncerthelyszín 2006. októberi előadói ismertetője Roy Johnsonként azonosítja Congo Ashanti Royt. A The Congos énekeseként Cedric Mytonnal és Lee Perry producerrel dolgozott, később önálló előadóként és dubzenei együttműködésekben is szerepelt.",
      "sourceLabel": "Cosmopolite – a The Congos koncertismertetője",
      "sourceUrl": "https://cosmopolite.no/en/program/belleville/2006/october/congos",
      "sourceDate": "2006-10"
    }
  ]
},
{
  "personId": "cb0e3c07-c04e-4a25-b54e-470c0c1f6def",
  "slug": "borsos-attila",
  "name": "Borsos Attila",
  "anchorEpisodeId": "dc0c58f7-8104-4bcd-bcd2-b75365a85ca6",
  "anchorRole": "participant",
  "anchorMentionType": "host",
  "label": "egykori válogatott kézilabdázó, szakkommentátor",
  "description": "Borsos Attila korábbi válogatott kézilabdázó, a SportTV szakértője; a Kézivezérlés 2020-as adásaiban Ágai Kis Andrással elemzi a sportágat.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A 24.hu és a SportTV Kézivezérlés című podcastjának 2020. április 1-i műsorismertetője Borsos Attilát 182-szeres korábbi válogatottként és a SportTV szakértőjeként mutatta be. Játékosként Tatabányán és több francia együttesben is szerepelt.",
      "sourceLabel": "24.hu – Kézivezérlés adásismertető",
      "sourceUrl": "https://24.hu/sport/2020/04/01/podcast-kezivezerles-egy-felido-a-penz-korul/",
      "sourceDate": "2020-04-01"
    }
  ]
},
{
  "personId": "bdefed71-4f63-4d2b-a978-64a4dacc9fe8",
  "slug": "e-szabo-marta",
  "name": "É. Szabó Márta",
  "anchorEpisodeId": "7b3b612c-d820-47a6-b30d-87c191b99ea4",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "televíziós szerkesztő, kulturális szervező",
  "description": "É. Szabó Márta televíziós szerkesztő, a Cimbora műsor alapítója. A CSEVEJ adásában a gyermekirodalomról és kulturális programokról beszélgetett.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A VEOL 2024. július 6-i interjújában É. Szabó Márta a Cimbora televíziós műsor balatonalmádi táborainak emlékeit idézte fel, valamint a Klassz a pARTon fesztivál és a gyermekeknek szóló kulturális programok terveit ismertette.",
      "sourceLabel": "VEOL – kulturális interjú",
      "sourceUrl": "https://www.veol.hu/helyi-kultura/2024/07/klassz-a-parton-iden-ujra",
      "sourceDate": "2024-07-06"
    },
    {
      "text": "Az Országos Széchényi Könyvtár 2025. februári CSEVEJ 35. adása a Cimbora alapítójaként mutatta be. Az interaktív irodalmi programok és az értékes gyerekkultúra közvetítése álltak a beszélgetés középpontjában.",
      "sourceLabel": "OSZK – CSEVEJ 35 műsorismertető",
      "sourceUrl": "https://www.youtube.com/watch?v=gt8h_OaXyjc",
      "sourceDate": "2025-02-15"
    }
  ]
},
{
  "personId": "68bd0f2a-637b-49c3-bcb7-087518a41045",
  "slug": "dr-tretter-olga",
  "name": "dr. Tretter Olga",
  "anchorEpisodeId": "bdd72aae-e723-49ac-a7d7-f5ef51c2b2d5",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "kisállat-fogászattal foglalkozó állatorvos",
  "description": "Dr. Tretter Olga kisállat-fogászattal és szájsebészettel foglalkozó állatorvos. A Petcastban a kutyák és macskák fogászati ellátásáról beszél.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A 2025. novemberi Praxismenedzsment Konferencia előadói bemutatása szerint Tretter Olga 2010-ben szerzett állatorvosi diplomát, majd több év külföldi munka után a kisállat-fogászatra és szájsebészetre összpontosított. Klinikai munkája mellett szakmai oktatással is foglalkozik.",
      "sourceLabel": "Praxismenedzsment Konferencia – szakmai bemutatás",
      "sourceUrl": "https://pmkonferencia.hu/pmk-eloado-2025/dr-tretter-olga",
      "sourceDate": "2025-11"
    }
  ]
},
{
  "personId": "17877990-fe23-4635-8fc8-a35d2d7c438d",
  "slug": "lassu-henrik",
  "name": "Lassu Henrik",
  "anchorEpisodeId": "29b6f49c-6534-4cbb-8765-5dfb275a7dae",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "marketinges vállalkozó",
  "description": "Lassu Henrik online marketinggel és vállalkozásépítéssel foglalkozik. A Codecast 2024-es interjújában az értékesítés marketingoldalát járta körül.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "A Corvinus University Business Club 2020. szeptemberi Workshop Week rendezvényén a Blue Cactus Media alapítójaként mutatták be Lassú Henriket. Az előadásában saját vállalkozása építésének tapasztalatairól és az online marketing szerepéről beszélt.",
      "sourceLabel": "University Business Club Corvinus – rendezvénybeszámoló",
      "sourceUrl": "https://universitybusinessclubcorvinus.hu/2020/egy-sikeres-het-margojara-workshop-week-es-a-pandemia/",
      "sourceDate": "2020-10-09"
    }
  ]
},
{
  "personId": "7ec78693-5b39-45cc-aad7-0f26191f24b1",
  "slug": "szabina-toman",
  "name": "Tomán Szabina",
  "anchorEpisodeId": "75310074-e9c7-4a7a-9d7e-2543f0aaa042",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "vállalkozó",
  "description": "Tomán Szabina korábbi modell, a Toman Lifestyle alapítója. Podcastokban a vállalkozásépítésről, vezetői tapasztalatairól és életmódpiaci munkájáról beszél.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Tomán Szabina a VAOL 2025. áprilisi interjújában több mint egy évtizedes márkaépítési tapasztalatáról mesélt; kitért arra is, hogyan változtak vezetői döntései és miként alkalmazkodott a gazdasági környezet változásaihoz.",
      "sourceLabel": "VAOL – 2025-ös vállalkozói interjú",
      "sourceUrl": "https://www.vaol.hu/helyi-bulvar-celeb/2025/04/toman-szabina-interju-karrier",
      "sourceDate": "2025-04"
    }
  ]
},
{
  "personId": "69bba7ec-0049-4806-8f9f-c996f5acf5a5",
  "slug": "deak-rebeka",
  "name": "Deák Rebeka",
  "anchorEpisodeId": "ff303d11-ddc6-48cf-9dc2-d936a310d350",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "énekesnő, sminkes (Deák Becca)",
  "description": "Deák Rebeka, művésznevén Deák Becca, énekesnő és sminkes. A Hangsúly podcastban a sminkes és zenei pályájáról mesélt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Az RTL Reggeli 2022. március 2-i interjúja már a sminkes munkája mellett zenei pályáját is bemutatta: Deák Becca ekkor új klipjéről beszélt.",
      "sourceLabel": "RTL Reggeli – zenei pályakezdés",
      "sourceUrl": "https://rtl.hu/reggeli/2022/03/02/rebecca-deak-sminkes-enekes-uj-dal",
      "sourceDate": "2022-03-02"
    },
    {
      "text": "A Hangsúly podcast 2025. április 10-i adásában Deák Rebekaként és Beccaként mutatták be. A beszélgetésben a sminkes munkáról, az énekléshez vezető szakmai útról és a pályakezdés tapasztalatairól beszélt.",
      "sourceLabel": "Hangsúly – eredeti műsorismertető",
      "sourceUrl": "https://www.youtube.com/watch?v=HaXrz9otyBU",
      "sourceDate": "2025-04-10"
    }
  ]
},
{
  "personId": "4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4",
  "slug": "dr-csernus-imre",
  "name": "Dr. Csernus Imre",
  "anchorEpisodeId": "0a1a2d24-6e5b-411d-9058-68e6214a98e8",
  "anchorRole": "participant",
  "anchorMentionType": "guest",
  "label": "pszichiáter, szerző",
  "description": "Dr. Csernus Imre pszichiáter, ismeretterjesztő könyvek szerzője. A 2024-es A magyar című kötet kapcsán több podcastban megszólalt.",
  "reviewedAt": "2026-12-27",
  "claims": [
    {
      "text": "Csernus Imre A magyar című 2024 júniusában megjelent kötetében a nemzeti önkép, a felelősségvállalás és a mindennapi viselkedés összefüggéseit járja körül. A kiadói ismertető szerint a könyv az egyéni döntések és változtatás lehetőségéről is szól.",
      "sourceLabel": "Jaffa Kiadó – A magyar könyvismertető",
      "sourceUrl": "https://jaffa.hu/csernus-a-magyar",
      "sourceDate": "2024-06"
    },
    {
      "text": "A Klubrádió 2024. március 23-i Klubdélelőtt-adásának ismertetője pszichiáterként mutatta be Csernus Imrét, és nyilvános előadásait is kiemelte.",
      "sourceLabel": "Klubrádió – Klubdélelőtt",
      "sourceUrl": "https://www.youtube.com/watch?v=whwtEcdDaWk",
      "sourceDate": "2024-03-23"
    }
  ]
}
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
  const exact = REVIEWED_PERSON_PROFILES.find(p => p.personId === person.id && p.slug === person.slug && p.name === person.name);
  // One independently verified identity consolidation. The original source-reviewed
  // profile remains byte-for-byte; the canonical route receives it only when its
  // own current verified relationship to the SAME anchor is present (e.g. after
  // audited transfer). Before transfer and after rollback only the old exact row
  // resolves. No general spelling/name-based merge fallback.
  const transferred = !exact && person.id === "d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be"
    && person.slug === "csernus-imre" && person.name === "Csernus Imre"
    ? REVIEWED_PERSON_PROFILES.find(p => p.personId === "4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4"
      && p.slug === "dr-csernus-imre" && p.name === "Dr. Csernus Imre"
      && p.anchorEpisodeId === "0a1a2d24-6e5b-411d-9058-68e6214a98e8") : null;
  const profile = exact ?? transferred;
  if (!profile || !episodes.slice(0, 40).some(e => e.id === profile.anchorEpisodeId && e.verified === true
      && e.role_type === profile.anchorRole && e.mention_type === profile.anchorMentionType)) return null;
  return transferred ? { ...profile, personId: person.id!, slug: person.slug!, name: person.name! } : profile;
}
