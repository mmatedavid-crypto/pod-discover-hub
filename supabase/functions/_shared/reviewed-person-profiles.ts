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
