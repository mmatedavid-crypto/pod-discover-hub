-- Szerkesztőségi előnézet | 2026-12-22 | Kizárólag SELECT, nincs alkalmazó lépés.
-- A cím, a kiadói leírás vagy a régi ajánló változásakor a javaslat rejtve marad.
-- A rövid ellenőrzőösszeg nem terjed ki az átiratra és a kapcsolt forrásokra.
-- Azokat külön újra kell ellenőrizni. A hold_redirect párhoz külön hanganyag-ellenőrzés kell.
-- Az omit_recommendation az önálló ajánló kihagyásának javaslata.
-- Kiadás utáni ellenőrzésre kijelölt felületek: címlap, adatlap, GYIK, keresőkivonat.
WITH draft(id, expected, action, issue, rationale, copy, seo) AS (
 VALUES
  -- ecc-pecc-konyves-podcast
  ('132f151e-1080-47f8-86fd-a4b5b9b67bf5',
   '0bb4472f9aacde75e99603e6542e71e6',
   'review_copy',
   'könyvcím',
   'A fejezetlistán 39:34-nél a teljes cím szerepel.',
   'Milyen könyv illik egy téli estéhez? Milu és Orsi ünnepi szokásokról, filmekről és olvasmányokról beszélget. A könyvek között szerepel Virginie Grimalditól a Ha az élet citrommal kínál… is.',
   'Milu és Orsi téli olvasmányokat ajánl On Sai, Ava Reid és Virginie Grimaldi könyvei közül.'),
  -- fovarosi-mozaik-inforadio-infostart-hu
  ('abb5fd45-5aa0-4941-890b-ceecb8cfbfcc',
   'd19fd124641e86214f54c391ae10e51a',
   'review_copy',
   'év és műsornév',
   'Az adás dátuma 2026. április 30. A fesztivál a téma.',
   'Hogyan fogtak össze a főváros kulturális intézményei és független műhelyei, hogy a Budapesti Tavaszi Fesztivál mind a 23 kerületben kínáljon programokat?',
   'A Fővárosi Mozaik a Budapesti Tavaszi Fesztivál mind a 23 kerületet érintő programjait mutatja be.'),
  -- aktual
  ('55e91a9f-ba2c-4f55-97c8-5e907cf018ef',
   '6aa0bf6328f3717ba6d10195b4c1dc0d',
   'review_copy',
   'tisztség',
   'A stáblista 02:54-nél korábbi külügyminisztert ír.',
   'Lampé Ágnes vendégei között van Balázs Péter korábbi külügyminiszter, Ujhelyi István akkori EP-képviselő és Tóth Bertalan, az MSZP akkori frakcióvezetője.',
   'Lampé Ágnes 2022. november 21-i vendégei között Balázs Péter korábbi külügyminiszter, Ujhelyi István és Tóth Bertalan is szerepel.'),
  -- vegyesuszas-inforadio-infostart-hu
  ('4c25d4a2-e6f9-4be1-91e4-77d576e558a3',
   'd9c2f6550d602ba83f29af6e27019dc4',
   'review_copy',
   'évszám',
   'A 2026. június 4-i stáblista Gergely Istvánt kapcsolja Milákhoz.',
   'Sós Csaba szövetségi kapitány is nyilatkozik, Gergely István, a Honvéd vezetője pedig Milák Kristófról beszél. Szóba kerül Mányoki Attila nyári kihívása és a Balaton-átúszás is.',
   'Gergely István Milák Kristófról beszél. A Vegyesúszásban Mányoki Attila nyári kihívása és a Balaton-átúszás is szóba kerül.'),
  -- kultur-percek-inforadio-infostart-hu
  ('f0755e45-da50-4bd7-aeb8-be844c0b0261',
   '3f9de94f1b9aaee47f28a883c986169e',
   'review_copy',
   'évszám',
   'Az InfoRádió műsorjegyzéke 2026. június 6-ot ír.',
   'Miért kerül a gasztronómia a Múzeumok Éjszakájának középpontjába? A műsorban Rudolf Péter a színházi visszaélések kezeléséről beszél, és szó esik a Szkéné A nagy kapituláció című előadásáról, valamint a Gerbeaud KULT indulásáról.',
   'A Múzeumok Éjszakája gasztronómiai programjai, a színházi visszaélések kezelése, a Szkéné előadása és a Gerbeaud KULT az InfoRádióban.'),
  -- zartosztaly-podcast-1
  ('5f067d82-c770-4441-868a-97033cc8e0a6',
   '5833731f04c0b36846a69bb3c87fd2b9',
   'hold_redirect',
   'átirányítás',
   'A másik rekordra irányít. A hanganyag eltérő hossza miatt külön ellenőrzés szükséges.',
   'A Zártosztály a 2021-ben rögzített 61 adás elszólásaiból, dadogásaiból és rossz szóvicceiből állította össze újévi válogatását.',
   'A 2022-es évnyitóban az előző év 61 felvételének bakijaiból válogat a Zártosztály.'),
  -- keptelen-kronika
  ('ff81c750-417d-4603-8611-b0d9bc1d19e3',
   'ee9cc6f33752b56c2b0eed3ddaba9a4c',
   'review_copy',
   'másik epizód',
   'Az átirat nyitányában a katona medve egy korábbi adás szereplője.',
   'Hogyan lett Theodore Roosevelt medvevadászatából a Teddy maci története? És miért gondolta valaki, hogy egy oposszummal még nagyobb sikert érhet el?',
   'A Képtelen Krónika Roosevelt medvevadászatától a Teddy maci és Billy Possum történetéig jut el.'),
  -- konyvpercek-inforadio-infostart-hu
  ('80363d8f-8ca6-4778-9db2-0bd2ec8af9d6',
   'fdbf076e9b6b36ce44c0b778b9570400',
   'review_copy',
   'évszám és nyelvtan',
   'A műsorjegyzékben 2026. június 4. szerepel. A keresőleírásban is téves az év.',
   'Rozgonyi Ádám Rab Ferenc Leventével beszélget első verseskötetéről, a Felhőfodrokról. A szerző a gyerekkora óta írt verseiből válogatott, és maga adta ki a könyvet.',
   'Rozgonyi Ádám Rab Ferenc Leventét kérdezi a Felhőfodrok című első verseskötetéről a Könyvpercekben.'),
  -- zartosztaly-podcast
  ('6eb0287e-6aad-4a24-bee7-5db65a6c6af2',
   '019883226c9a78b7c738d6ada4b3bda1',
   'hold_redirect',
   'átirányítás célja',
   'A közzététel 2022. január 3. Az előző év a felvételeké. A két hanganyag azonossága ellenőrizendő.',
   'Miből áll össze egy évnyi baki? A Zártosztály a 2021-ben rögzített 61 adás elszólásaival, dadogásaival és rossz szóvicceivel indította 2022-t.',
   'A Zártosztály 2022-es évnyitója a 2021-ben rögzített 61 adás bakijaiból válogat.'),
  -- jelen-podcast
  ('44b194fe-5e7a-4d7f-951c-ada519e559f5',
   '9e0ede00fa5f65d200344f530d912de6',
   'review_copy',
   'választási év',
   'A 2026. januári előzetes a 2010 utáni 16 évről és az április 12-i választásról szól.',
   'Mi magyarázza a Fidesz magabiztosságát, amikor a kutatások a Tisza előnyét mutatják? Szabó Andrea és Lakner Zoltán a 2026. április 12-i választás előtt a választási rendszert és a kisebb pártok szerepét elemzi.',
   'Szabó Andrea és Lakner Zoltán a közvélemény-kutatásokról és a kisebb pártok szerepéről beszél a 2026-os választás előtt.'),
  -- keleten-nyugaton-podcast
  ('458c34c2-96bb-44f0-962e-d4f5a67ea296',
   '919654fb07f2b2964e4d60840ed687c0',
   'omit_recommendation',
   'tárgyév',
   'A cím szerint 2025 az összegzett év. A 2026. januári leírás csak a címet ismétli.',
   NULL,
   'A Keleten-Nyugaton Podcast 897. részében 2025 tíz legfontosabb NBA-eseményét veszik sorra.'),
  -- telex-after
  ('2d49b9be-c858-4cd4-bd83-7804b92f134e',
   '3586a9137dfc74689ee0a2d0e0406b0a',
   'review_copy',
   'címlapi szöveg',
   'A stáblista három nevet ad meg. Célszerű jelezni a spoilert.',
   'Miért okozott csalódást a Telex After csapatának a Bosszúállók új filmje? Dévai László, Lengyel-Szabó Péter és Sajó Dávid Doctor Doom karakteréről és az akciójelenetekről beszélget. Az adás második fele spoileres.',
   'A Telex After a Doctor Doom ébredése karakterépítését és akciójeleneteit vitatja meg. A beszélgetés második fele spoileres.'),
  -- reflexpodcast
  ('5c0dde84-8301-4288-a509-30f62f665f82',
   '5f34c9c7703570428dbb76661080e3c6',
   'review_copy',
   'címlapi nyelvhiba',
   'A hibás mondat helyett a leírásban névvel szereplő beszélgetők és a konkrét kérdés kerül előre.',
   'Hogyan hat a képernyőidő a gyerekek figyelmére, és mikor szorítja ki a mozgást? Kiss-Bandzsal Melinda és Dr. Stephens-Sarlós Erzsébet a digitális túlingerlésről és a mindennapi egyensúlyról beszélget.',
   'A ReflexPodcast 19. részében Kiss-Bandzsal Melinda és Dr. Stephens-Sarlós Erzsébet a képernyőidő és a mozgás kapcsolatát vizsgálja.')
), checks AS (
 SELECT d.*,e.title,p.slug AS podcast_slug,e.slug,e.ai_summary,e.seo_description,
        md5(jsonb_build_array(e.title,e.description,e.published_at at time zone 'UTC',e.ai_summary,e.ai_summary_source,e.seo_description,e.seo_title,e.is_prefetch_placeholder,e.entity_extraction_evidence->>'source',p.slug,e.slug)::text) = d.expected
        AND e.id IS NOT NULL AND e.is_prefetch_placeholder IS NOT TRUE
        AND coalesce(e.ai_summary_source,'description') IN ('description','transcript')
        AND (e.entity_extraction_evidence->>'source') IS DISTINCT FROM 'editorial_literary_author_v1' AS unchanged
 FROM draft d LEFT JOIN public.episodes e ON e.id=d.id::uuid
 LEFT JOIN public.podcasts p ON p.id=e.podcast_id
)
SELECT id,title,'https://podiverzum.hu/podcast/'||podcast_slug||'/'||slug AS page,
       CASE WHEN unchanged THEN action ELSE 'recheck' END AS review_status,
       issue,rationale,ai_summary AS current_summary,CASE WHEN unchanged THEN copy END AS proposed_summary,
       seo_description AS current_seo,CASE WHEN unchanged THEN seo END AS proposed_seo
FROM checks ORDER BY review_status,issue,id;
