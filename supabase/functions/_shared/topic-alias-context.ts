// Narrow context guards for verified false-positive aliases. Title is original publisher title,
// never SEO/display_title/AI summary. No negative decisions or deletions are produced here.
export function allowTopicAlias(
 normalizedAlias: string, topicSlug: string | null | undefined, normalizedTitle: string,
 source: "title_match" | "ai_topic",
): boolean {
  const title=normalizedTitle;
  if (topicSlug==="nato") {
    const explicitNato=/(?:^|[^a-z0-9])nato(?:$|[^a-z0-9])|(?:^|[^a-z0-9])eszak[- ]atlanti(?:$|[^a-z0-9])/.test(title);
    // A covenant, sports association or partnership is not NATO. An explicit AI NATO tag
    // remains handled by the existing AI-tag pathway; generic AI "szövetség" does not suffice.
    if(normalizedAlias==="szovetseg") return explicitNato;
    if(normalizedAlias==="nato"&&source==="title_match") return explicitNato;
  }
  if (topicSlug==="protestans-egyhazak"&&normalizedAlias==="puspok") {
    // The title must say which denomination; a bishop is not intrinsically Protestant.
    return /(?:^|[^a-z0-9])(?:protestans|reformatus|evangelikus|baptista|pünkösdi|punkosdi|adventista)(?:$|[^a-z0-9])/.test(title);
  }
  if (topicSlug==="egeszseg"&&normalizedAlias==="gyogyulas") {
    const spiritual=/(?:^|[^a-z0-9])(?:lelki gyogyul[a-z]*|lelkigyakorlat[a-z]*|megteres[a-z]*|szellemi harc|nem test es ver ellen)(?:$|[^a-z0-9])/.test(title);
    const clinical=/(?:^|[^a-z0-9])(?:orvos[a-z]*|korhaz[a-z]*|klinik[a-z]*|betegseg[a-z]*|diagnozis[a-z]*|terapia[a-z]*|gyogyszer[a-z]*|mutet[a-z]*|pszicholog[a-z]*|egeszseg[a-z]*)(?:$|[^a-z0-9])/.test(title);
    // Mixed clinical/spiritual material remains eligible; unknown context is not rejected.
    return !spiritual||clinical;
  }
  if (topicSlug==="adat"&&normalizedAlias==="adat"&&source==="title_match") {
    // Hungarian data compounds are valid, but "feladat" and other suffix substrings are not data.
    return /(?:^|[^a-z0-9])adat/.test(title);
  }
  return true;
}
