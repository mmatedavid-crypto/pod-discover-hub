-- ROLLBACK ONLY. Real PG rehearsal, no persistent change. No episode/catalog writes.
BEGIN;
CREATE TEMP TABLE hu_is_stage_cases (ordinal int PRIMARY KEY, title text, expected_actual boolean) ON COMMIT DROP;
INSERT INTO hu_is_stage_cases VALUES
(1,'Nekünk is WHISKYT KELLENE GYÁRTANI? 🫠',false),
(2,'Csontsoványan is kövér? – Anorexia és evészavar',false),
(3,'Még úgy is – Salánki István igehirdetése',true),
(4,'Álmában is – 2026. 11. 08.',true),
(5,'Van üzemanyag, még ha drágább is',true),
(6,'Már az ókori görögök is... | Rendes Irodalomóra #2',false),
(7,'Anyámtól örököltem – Szeretni is az anyánktól tanulunk meg',false),
(8,'Ádám Kovács is a successful entrepreneur',NULL),
(9,'Katalin Nagy is an expert in economics',NULL),
(10,'Beyoncé is famous worldwide and influential',NULL),
(11,'René is a great musician from France',NULL),
(12,'Ádám is excellent at chess',NULL),
(13,'Éva is successful entrepreneur',NULL),
(14,'Kovács Ádám is an excellent professor',NULL),
(15,'Még úgy is – fantastic business strategy',NULL),
(16,'Még úgy is – This episode explores how to grow',NULL),
(17,'MÉG ÚGY IS – the podcast conversation',NULL),
(18,'Még úgy is – Beyoncé fiancé café',NULL),
(19,'Még úgy is – Ana María résumé',NULL),
(20,'Még úgy is – Ádám is successful',NULL),
(21,'Még úgy is – Szép szó és English',NULL),
(22,'Még úgy is – Ha Salánki István igehirdetése',NULL),
(23,'Még úgy is
Salánki István igehirdetése',NULL),
(24,'Még úgy is – Salánki István igehirdetése hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú hosszú ',NULL),
(25,'Álmában is – amazing adventure',NULL),
(26,'Álmában is – 2026. 11. 08. podcast',NULL),
(27,'Álmában is – Ha 2026',NULL),
(28,'Van üzemanyag, még ha drágább is in Europe',NULL),
(29,'Van üzemanyag, még ha drágább is amazing',NULL),
(30,'Van üzemanyag, még ha drágább is és is',NULL),
(31,'In this episode, the host discusses the latest market news.',NULL),
(32,'The conversation explores how viewers can learn about investing.',NULL),
(33,'This episode features a conversation with expert listeners.',NULL),
(34,'Érdekes magyar podcast a gazdasági témákról.',NULL),
(35,'A beszélgetés arról szól, hogyan működik a műsor.',NULL),
(36,'Rövid cím',NULL),
(37,'',NULL),
(38,NULL,NULL);
CREATE TEMP TABLE hu_is_stage_before ON COMMIT DROP AS
SELECT ordinal,title,expected_actual,public.is_hungarianish_public_ai_text(title) old
FROM hu_is_stage_cases;
CREATE TEMP TABLE hu_is_stage_metadata ON COMMIT DROP AS
SELECT proacl::text acl,proconfig::text config,provolatile,prosecdef,pg_get_userbyid(proowner) owner
FROM pg_proc WHERE oid='public.is_hungarianish_public_ai_text(text)'::regprocedure;
DO $stage$
BEGIN
 IF (SELECT count(*) FROM hu_is_stage_before WHERE ordinal<=7 AND old=false)<>7 THEN
   RAISE EXCEPTION 'baseline false title cohort drift';
 END IF;
END $stage$;
-- Narrow Hungarian particle disambiguation; keep all original thresholds and ACL.
DO $guard$
BEGIN
 IF md5((SELECT prosrc FROM pg_proc WHERE oid='public.is_hungarianish_public_ai_text(text)'::regprocedure))
    IS DISTINCT FROM 'b25d8452b8b836efdd8ff141f15343b0' THEN
   RAISE EXCEPTION 'is_hungarianish_public_ai_text source changed; re-review before replacement';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.is_hungarianish_public_ai_text(_text text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $function$
DECLARE raw text := coalesce(_text,''); t text := lower(coalesce(_text,''));
  words text[]; total int; hu_hits int := 0; en_hits int := 0; phrase_hits int := 0; dia_hits int := 0; w text;
  hu_ratio numeric; en_ratio numeric; dia_per100 numeric; has_hu_signal boolean;
  is_hits int := 0; ha_hits int := 0; unknown_ascii int := 0;
BEGIN
  IF _text IS NULL OR length(trim(_text)) < 20 THEN RETURN true; END IF;
  phrase_hits :=
    (CASE WHEN raw ~* '(^|[^[:alpha:]])this[[:space:]]+episode([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])in[[:space:]]+this[[:space:]]+episode([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])the[[:space:]]+episode([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])the[[:space:]]+conversation([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])this[[:space:]]+conversation([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])hosted[[:space:]]+by([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])features?[[:space:]]+(a[[:space:]]+)?(conversation|discussion|interview)([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])explores?[[:space:]]+(how|why|what|the)([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])discuss(es|ing)?[[:space:]]+(the|how|why|what)([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])listeners?[[:space:]]+(will|can|learn|hear)([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])key[[:space:]]+(takeaways|themes|insights)([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])latest[[:space:]]+(market|news|trends|developments)([^[:alpha:]]|$)' THEN 1 ELSE 0 END) +
    (CASE WHEN raw ~* '(^|[^[:alpha:]])what[[:space:]]+(investors|listeners|viewers|audiences)[[:space:]]+should([^[:alpha:]]|$)' THEN 1 ELSE 0 END);

  words := regexp_split_to_array(trim(regexp_replace(t,'[^[:alpha:]'']+',' ','g')),'\s+');
  total := greatest(coalesce(array_length(words,1),0),1);
  FOREACH w IN ARRAY words LOOP
    IF w = ANY (ARRAY['és','hogy','a','az','egy','van','nem','mert','podcast','adás','adas','epizód','epizod','beszélgetés','beszelgetes','magyar','témája','temaja','vendég','vendeg','műsor','musor','hallgatók','hallgatok','szól','szol','bemutatja','körül','korul','kapcsolatban','szerint','alapján','alapjan','közben','kozben','arról','arrol','erről','errol','hazai','közéleti','kozeleti','gazdasági','gazdasagi','társadalmi','tarsadalmi']) THEN
      hu_hits := hu_hits+1;
    ELSIF w = ANY (ARRAY['the','and','of','to','in','is','for','on','with','that','this','are','was','were','by','from','as','at','an','be','or','it','its','their','they','you','we','our','your','has','have','had','but','not','which','also','more','than','these','those','about','when','what','who','how','why','episode','discusses','explores','features','conversation','interview','host','guest','listeners','summary']) THEN
      en_hits := en_hits+1;
      IF w = 'is' THEN is_hits := is_hits+1; END IF;
    ELSE
      IF w = 'ha' THEN ha_hits := ha_hits+1;
      ELSIF w !~ '[áéíóöőúüű]' THEN unknown_ascii := unknown_ascii+1;
      END IF;
    END IF;
  END LOOP;
  -- 'is' is both the English copula and the Hungarian additive particle.
  -- Discount exactly one occurrence only when no other English signal exists,
  -- every non-grammar token is attributable to Hungarian evidence, and a
  -- bounded title exhibits a specific Hungarian syntactic construction.
  IF is_hits = 1 AND en_hits = 1 AND phrase_hits = 0 AND unknown_ascii = 0
     AND length(raw) <= 100 AND total <= 10 AND position(chr(10) in raw)=0 AND position(chr(13) in raw)=0
     AND (
       (ha_hits=0 AND total>=5 AND words[1]='még' AND words[2]='úgy' AND words[3]='is' AND words[total] ~ '[[:alpha:]]+(ása|ése|ője|ója)$')
       OR (ha_hits=0 AND total=2 AND t ~ '^[[:space:]]*[[:alpha:]]+(ában|ében)[[:space:]]+is[^[:alpha:]]*$')
       OR (ha_hits=1 AND hu_hits>=1 AND total>=5 AND t ~ '(^|[^[:alpha:]])még[[:space:]]+ha[[:space:]]+[[:alpha:]]+(ább|ébb)[[:space:]]+is[^[:alpha:]]*$')
     ) THEN
    en_hits := en_hits-1;
  END IF;
  dia_hits := length(t) - length(regexp_replace(t,'[áéíóöőúüű]','','g'));
  hu_ratio := hu_hits::numeric/total::numeric;
  en_ratio := en_hits::numeric/total::numeric;
  dia_per100 := dia_hits::numeric/greatest(length(t),1)::numeric*100;
  has_hu_signal := hu_ratio >= 0.02 OR dia_per100 >= 1.2;
  IF phrase_hits >= 2 AND NOT has_hu_signal THEN RETURN false; END IF;
  IF phrase_hits >= 1 AND en_ratio > 0.05 AND NOT has_hu_signal THEN RETURN false; END IF;
  IF en_ratio > 0.12 THEN RETURN false; END IF;
  IF en_ratio > 0.06 AND hu_ratio < 0.01 AND dia_per100 < 1.0 THEN RETURN false; END IF;
  RETURN true;
END;
$function$;

DO $stage$
BEGIN
 IF EXISTS(SELECT 1 FROM hu_is_stage_before WHERE public.is_hungarianish_public_ai_text(title) IS DISTINCT FROM coalesce(expected_actual,old)) THEN
   RAISE EXCEPTION 'language guard result differs from narrow expected fixture';
 END IF;
 IF EXISTS(SELECT proacl::text,proconfig::text,provolatile,prosecdef,pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.is_hungarianish_public_ai_text(text)'::regprocedure EXCEPT SELECT * FROM hu_is_stage_metadata) THEN
   RAISE EXCEPTION 'language guard ACL/config drift';
 END IF;
END $stage$;
SELECT ordinal,title,old,public.is_hungarianish_public_ai_text(title) amended FROM hu_is_stage_before ORDER BY ordinal;
ROLLBACK;
SELECT md5(prosrc)='b25d8452b8b836efdd8ff141f15343b0' AS exact_original_restored
FROM pg_proc WHERE oid='public.is_hungarianish_public_ai_text(text)'::regprocedure;
