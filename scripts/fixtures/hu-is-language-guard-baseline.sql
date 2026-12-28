CREATE OR REPLACE FUNCTION public.is_hungarianish_public_ai_text(_text text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $function$
DECLARE raw text := coalesce(_text,''); t text := lower(coalesce(_text,''));
  words text[]; total int; hu_hits int := 0; en_hits int := 0; phrase_hits int := 0; dia_hits int := 0; w text;
  hu_ratio numeric; en_ratio numeric; dia_per100 numeric; has_hu_signal boolean;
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
    END IF;
  END LOOP;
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
