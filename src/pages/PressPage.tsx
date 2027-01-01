import Layout from "@/components/Layout";
import { Link } from "react-router-dom";
import { useEffect } from "react";
import { setSeo } from "@/lib/seo";
import { sitePublisherJsonLd } from "@/lib/sitePublisher";
import { Newspaper, ExternalLink } from "lucide-react";

const PRESS_ITEMS = [
  {
    source: "Médiapiac",
    sourceUrl: "https://mediapiac.com/2026/12/31/podcast-musor/",
    title: "1200 napnyi magyar podcast készült 2026-ban – még dupla sebességgel is 2028-ig tartana végighallgatni",
    date: "2026. 12. 31.",
    quote:
      "A Podiverzum.hu év végi összesítése szerint 2026-ban nagyjából 28 700 órányi – azaz 1200 napnyi – folyamatos műsor készült.",
    type: "Hírátvétel",
  },
  {
    source: "MediaFuture",
    sourceUrl: "https://mediafuture.hu/media/2026/12/30/magyar-podcastok-2026-podcastpiac",
    title: "Ha minden magyar podcastot végighallgatnál, 2030-ig nem lenne más dolgod – de hogyan találjuk meg a legjobbakat?",
    date: "2026. 12. 30. 23:45",
    quote:
      "Több mint 31 százalékkal nőtt a magyar podcastkínálat egy év alatt: 1110 csatornán összesen 35 735 epizód jelent meg december 28-ig.",
    type: "Hír",
  },
  {
    source: "Gazdaság24",
    sourceUrl: "https://gazdasag24.hu/magyar-podcastok-2026-35735-epizod-1110-csatorna",
    title: "35 735 epizód 1110 csatornán: 31 százalékkal több magyar podcast jelent meg 2026-ban",
    date: "2026. 12. 30.",
    quote:
      "2026. január 1. és december 28. között 1110 magyar csatornán 35 735 podcastepizód jelent meg, 31,1 százalékkal több, mint egy évvel korábban.",
    type: "Hír",
  },
  {
    source: "Pest Megye Online",
    sourceUrl: "https://www.pmonline.hu/cikk/2026-12-30-tobb-mint-harom-evig-tartana-vegighallgatni-az-idei-magyar-podcastokat",
    title: "Több mint három évig tartana végighallgatni az idei magyar podcastokat",
    date: "2026. 12. 30.",
    quote:
      "Ha valaki megállás nélkül hallgatná végig az idei magyar nyelvű podcastokat, csak 2030 áprilisában érne a végére.",
    type: "Hír",
  },
  {
    source: "Hírstart",
    sourceUrl: "https://www.hirstart.hu/hk/20261230_tobb_mint_harom_evig_tartana_vegighallgatni_az_idei_magyar_podcastokat",
    title: "Több mint három évig tartana végighallgatni az idei magyar podcastokat",
    date: "2026. 12. 30.",
    quote: "Több mint 35 ezer epizódot tettek közzé 2026-ban a magyar podcastok készítői",
    type: "Hírátvétel",
  },
  {
    source: "Index",
    sourceUrl: "https://index.hu/kultur/2026/12/29/podcast-magyar-csatornak-musor-osszesites-2026/",
    title: "Annyi magyar podcast készült az idén, hogy 2030 áprilisáig megállás nélkül hallgathatnánk",
    date: "2026. 12. 29.",
    quote:
      "Ez 31,1 százalékkal több, mint tavaly ugyanebben az időszakban",
    type: "Hír",
  },
  {
    source: "Zemino",
    sourceUrl: "https://zemino.hu/ro/eletmod/2026/12/29/egyfolytaban-hallgatva-is-csak-2030-tavaszara-ernenk-a-vegere-az-iden-megjelent-magyar-podcastoknak/",
    title: "Egyfolytában hallgatva is csak 2030 tavaszára érnénk a végére az idén megjelent magyar podcastoknak",
    date: "2026. 12. 29.",
    quote:
      "a 94 legaktívabb csatorna több epizódot állított elő",
    type: "Hír",
  },
  {
    source: "MTI / Nemzeti Közleménytár",
    sourceUrl: "https://mti.hu/nemzeti-kozlemenytar/2026/12/29/2030-aprilisaig-tartana-vegighallgatni-az-idei-magyar-podcastokat",
    title: "2030 áprilisáig tartana végighallgatni az idei magyar podcastokat",
    date: "2026. 12. 29.",
    quote: "A Podiverzum.hu év végi összesítése szerint idén hozzávetőleg 28 700 órányi, azaz 1200 napnyi folyamatos műsor készült.",
    type: "Hírközlemény",
  },
  {
    source: "Hírhányó",
    sourceUrl: "https://hirhanyo.hu/esemeny/23233-osszesitettek-a-2026-ban-megjelent-magyar-podcast-epizodokat",
    title: "Összesítették a 2026-ban megjelent magyar podcast-epizódokat",
    date: "2026. 12. 29.",
    quote: "A Podiverzum.hu év végi összesítése szerint 1110 magyar csatornán 35 735 epizód jelent meg",
    type: "Hírátvétel",
  },
  {
    source: "Hírnavigátor",
    sourceUrl: "https://hirnavigator.hu/hir/11196146-annyi-magyar-podcast-keszult-az-iden-hogy-2030-aprilisaig-megallas-nelkul-hallgathatnank",
    title: "Annyi magyar podcast készült az idén, hogy 2030 áprilisáig megállás nélkül hallgathatnánk",
    date: "2026. 12. 29.",
    quote: "1110 hazai csatornán csaknem 35 735 epizód jelent meg.",
    type: "Hírátvétel",
  },
  {
    source: "BSDnet Hírkereső",
    sourceUrl: "https://news.bsdnet.hu/cikk/731711",
    title: "2030 áprilisáig tartana végighallgatni az idei magyar podcastokat",
    date: "2026. 12. 29.",
    quote: "Idén 233 új műsorral bővült a kínálat, 164 csatorna elhallgatott, 36 pedig visszatért.",
    type: "Hírátvétel",
  },
  {
    source: "Hírolvasóm",
    sourceUrl: "https://mynewsreader.aplusz.app/hu/a/122012",
    title: "2030 áprilisáig tartana végighallgatni az idei magyar podcastokat",
    date: "2026. 12. 29.",
    quote: "1110 hazai csatornán csaknem 35 735 epizód jelent meg.",
    type: "Hírátvétel",
  },
  {
    source: "HVG360",
    sourceUrl: "https://hvg.hu/360/20261213_beszervezesek-kozgazdasz-korok-mnb-mint-celpont-ugynokaktak-hvg",
    title: "Volt, aki még a családtagjait is besúgta – neves közgazdászok az állambiztonság szolgálatában",
    date: "2026. 12. 11.",
    quote: "a podiverzum.hu-nak adott interjújában Bogár László közgazdász",
    type: "Sajtóhivatkozás",
  },
  {
    source: "MMOnline",
    sourceUrl: "https://mmonline.hu/cikk/temat-valtottak-a-magyar-podcastok/",
    title: "Témát váltottak a magyar podcastok",
    date: "2026. 06. 22.",
    quote: "64 százalékkal esett a háborúval foglalkozó epizódok aránya a magyar podcast-kínálatban",
    type: "Hír",
  },
  {
    source: "Rakéta",
    sourceUrl: "https://raketa.hu/a-haboruval-foglalkozo-podcastmusorok-szama-jelentosen-csokkent",
    title: "Egy friss felmérés szerint jelentősen csökkent a háborúval foglalkozó podcastműsorok száma",
    date: "2026. 06. 21.",
    quote:
      "A Podiverzum.hu friss elemzése szerint a 2026. április 12-i magyar országgyűlési választást követő 65 napban 64 százalékkal esett a háborúval foglalkozó epizódok aránya a magyar podcast-kínálatban, miközben a teljes epizódszám gyakorlatilag változatlan maradt.",
    type: "Hír",
  },
  {
    source: "MTI",
    sourceUrl: "https://mti.hu/nemzeti-kozlemenytar/2026/06/19/valasztas-utan-64-szazalekkal-kevesebb-haborus-epizod-temat",
    title: "A választás után 64 százalékkal kevesebb háborús epizód — témát váltottak a magyar podcastok",
    date: "2026. 06. 19.",
    quote:
      "A Podiverzum.hu friss elemzése szerint a 2026. április 12-i magyar országgyűlési választást követő 65 napban 64 százalékkal esett a háborúval foglalkozó epizódok aránya a magyar podcast-kínálatban, miközben a teljes epizódszám gyakorlatilag változatlan maradt.",
    type: "Hírközlemény",
  },
  {
    source: "AI Magazin",
    sourceUrl: "https://aimag.hu/2026/ai-podcast/mesterseges-intelligencia-podcastpiac/",
    title: "Az AI adta a második legtöbb témát a hazai podcastpiacon",
    date: "2026. 06. 19.",
    quote:
      "A magyar podcastpiac tíz év alatt több mint 30-szorosára nőtt — derül ki a Podiverzum.hu első átfogó piaci elemzéséből. Naponta átlagosan 73 új epizód jelenik meg, idén pedig várhatóan több mint 34 ezer új adás készül. A legnépszerűbb témák: politika, mesterséges intelligencia (AI) és mentális wellness.",
    type: "Hír",
  },
  {
    source: "M1 / MédiaKlikk",
    sourceUrl: "https://mediaklikk.hu/kozelet/video/2026/06/17/ma-delutan-2026-06-17-i-adas-1425",
    title: "Ma délután 2026.06.17-i adás, 14:25",
    date: "2026. 06. 17.",
    quote:
      "A Podiverzum podcastfigyelő az M1 Ma délután című műsorában szerepelt, ahol a magyar podcastpiac aktuális trendjeiről és a Podiverzum.hu adatalapú elemzéseiről esett szó.",
    type: "TV-szereplés",
  },
  {
    source: "Nemzeti.net",
    sourceUrl: "https://nemzeti.net/tiz-ev-alatt-tobb-mint-30-szorosara-nott-a-magyar-podcastpiac-21730995.html",
    title: "Tíz év alatt több mint 30-szorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote:
      "A magyar podcastpiac tíz év alatt több mint 30-szorosára nőtt — derül ki a Podiverzum.hu első átfogó piaci elemzéséből.",
    type: "Hír",
  },
  {
    source: "Otthonunk Kőbánya",
    sourceUrl: "https://otthonunkkobanya.hu/tiz-ev-alatt-tobb-mint-30-szorosara-nott-a-magyar-podcastpiac/",
    title: "Tíz év alatt több mint 30-szorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote: "A jelentés mögött a Podiverzum.hu áll, egy magyar podcast-kereső és adatbázis-platform",
    type: "Hírátvétel",
  },
  {
    source: "Régiókelet",
    sourceUrl: "https://regiokelet.hu/2026/06/15/tiz-ev-alatt-tobb-mint-30-szorosara-nott-a-magyar-podcastpiac/",
    title: "Tíz év alatt több mint 30-szorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote: "a Podiverzum.hu friss elemzése szerint a magyar podcastpiac tíz év alatt 30,2-szeresére bővült",
    type: "Hírátvétel",
  },
  {
    source: "PestCentrum",
    sourceUrl: "https://pestcentrum.hu/2026/06/15/tiz-ev-alatt-tobb-mint-30-szorosara-nott-a-magyar-podcastpiac/",
    title: "Tíz év alatt több mint 30-szorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote:
      "A magyar podcastpiac tíz év alatt több mint 30-szorosára nőtt — derül ki a Podiverzum.hu első átfogó piaci elemzéséből. Naponta átlagosan 73 új epizód jelenik meg, idén pedig várhatóan több mint 34 ezer új adás készül.",
    type: "Hír",
  },
  {
    source: "Manager Magazin",
    sourceUrl: "https://www.managermagazin.hu/harmincszoros-novekedes-rekordevet-hozhat-a-magyar-podcastpiac.htm",
    title: "Harmincszoros növekedés — rekordévet hozhat a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote:
      "A Podiverzum.hu első átfogó piaci elemzése szerint a magyar podcastpiac tíz év alatt 30,2-szeresére bővült, és 2026 minden korábbi rekordot megdönthet.",
    type: "Hír",
  },
  {
    source: "hír6.hu",
    sourceUrl: "https://hir6.hu/cikk/182293/tiz_ev_alatt_tobb_mint_harmincszorosara_nott_a_magyar_podcastpiac",
    title: "Tíz év alatt több mint harmincszorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote:
      "A magyar podcastpiac több mint harmincszorosára nőtt az elmúlt évtizedben — derül ki a Podiverzum.hu első átfogó piaci elemzéséből. Naponta átlagosan 73 új epizód jelenik meg.",
    type: "Hír",
  },
  {
    source: "ma7.sk",
    sourceUrl: "https://ma7.sk/kavezo/tiz-ev-alatt-tobb-mint-30-szorosara-nott-a-magyar-podcastpiac",
    title: "Tíz év alatt több mint 30-szorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote:
      "A felvidéki magyar olvasóknak is bemutatja a ma7.sk a Podiverzum.hu első átfogó piaci elemzését: a magyar podcastpiac tíz év alatt több mint harmincszorosára nőtt.",
    type: "Hír",
  },
  {
    source: "GS+",
    sourceUrl: "https://www.gsplus.hu/hir/harmincszorosara-nott-a-magyar-podcastpiac-383688.html",
    title: "Harmincszorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 15.",
    quote:
      "Néhány éve még rétegműfajnak számított, mára viszont a magyar digitális média egyik leggyorsabban növekvő területévé vált a podcast. A Podiverzum.hu friss, adatalapú elemzése szerint a hazai podcastpiac tíz év alatt 30,2-szeresére bővült, és ha az idei lendület kitart, 2026 minden korábbi rekordot megdönthet.",
    type: "Hír",
  },
  {
    source: "Profitline",
    sourceUrl: "https://profitline.hu/tiz-ev-alatt-tobb-mint-30-szorosara-nott-a-magyar-podcastpiac-487908",
    title: "Tíz év alatt több mint 30-szorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 14.",
    quote:
      "Amit néhány évvel ezelőtt még kevesek hobbijának tartottak, mára a magyar digitális média egyik legdinamikusabban fejlődő területévé vált: a Podiverzum.hu friss elemzése szerint a magyar podcastpiac tíz év alatt 30,2-szeresére bővült, és az idei év minden korábbi rekordot megdönthet.",
    type: "Hír",
  },
  {
    source: "MTI",
    sourceUrl: "https://mti.hu/nemzeti-kozlemenytar/2026/06/14/tiz-ev-alatt-tobb-mint-30-szorosara-nott-magyar-podcastpiac",
    title: "Tíz év alatt több mint 30-szorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 14.",
    quote:
      "A magyar podcastpiac több mint harmincszorosára nőtt az elmúlt évtizedben: míg 2015-ben mintegy ezer műsor volt elérhető, addig május végére már több mint 36 500 műsor kínálta a műfajra épülő tartalmakat.",
    type: "Hírközlemény",
  },
  {
    source: "Híradó",
    sourceUrl: "https://hirado.hu/belfold/cikk/2026/06/14/tiz-ev-alatt-tobb-mint-harmincszorosara-nott-a-magyar-podcastpiac",
    title: "Tíz év alatt több mint harmincszorosára nőtt a magyar podcastpiac",
    date: "2026. 06. 14.",
    quote:
      "A magyar podcastpiac tíz év alatt több mint 30-szorosára nőtt – derül ki a Podiverzum.hu első átfogó piaci elemzéséből. Naponta átlagosan 73 új epizód jelenik meg, idén pedig várhatóan több mint 34 ezer új adás készül.",
    type: "Hír",
  },
];

export default function PressPage() {
  useEffect(() => {
    setSeo({
      title: "Rólunk a sajtóban — Podiverzum.hu",
      description:
        "A Podiverzum.hu-ról írt cikkek, hírek és sajtómegjelenések.",
      canonical: "https://podiverzum.hu/sajto",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Rólunk a sajtóban — Podiverzum.hu",
        url: "https://podiverzum.hu/sajto",
        description:
          "A Podiverzum.hu-ról írt cikkek, hírek és sajtómegjelenések.",
        publisher: sitePublisherJsonLd(),
        hasPart: PRESS_ITEMS.map((item) => ({
          "@type": item.type === "Hírátvétel" ? "WebPage" : "NewsArticle",
          headline: item.title,
          url: item.sourceUrl,
          datePublished: item.date.replace(/\.\s*/g, "-").replace(/-$/, ""),
          inLanguage: "hu-HU",
          author: {
            "@type": "Organization",
            name: item.source,
          },
        })),
      },
    });
  }, []);

  return (
    <Layout>
      <article className="container mx-auto py-12 max-w-2xl">
        <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground mb-2">
          Sajtó
        </div>
        <h1 className="text-3xl font-semibold mb-3">Rólunk a sajtóban</h1>
        <p className="text-muted-foreground max-w-xl">
          Cikkek, hírek és megjelenések, amelyekben a Podiverzum.hu-ról írtak.
        </p>

        <a href="/kutatas/magyar-podcastok-2026.html" className="mt-8 block rounded-xl border border-primary/30 bg-card p-6 hover:border-primary">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">Podiverzum.hu · Év végi körkép</span>
          <h2 className="mt-2 text-xl font-bold">Ennyit podcastoltunk 2026-ban</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            35 735 epizód 1110 magyar csatornán. A teljes összesítés és a letölthető, egyoldalas PDF →
          </p>
        </a>

        <div className="mt-10 space-y-6">
          {PRESS_ITEMS.map((item) => (
            <a
              key={item.sourceUrl}
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-xl border border-border bg-card/40 p-6 sm:p-7 hover:bg-card/70 transition-colors group"
            >
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-3">
                <Newspaper className="h-3.5 w-3.5" />
                <span className="uppercase tracking-wider font-medium text-foreground/80">
                  {item.source}
                </span>
                <span>·</span>
                <span>{item.date}</span>
                <span>·</span>
                <span>{item.type}</span>
              </div>

              <h2 className="text-lg font-semibold leading-snug group-hover:text-primary transition-colors">
                {item.title}
              </h2>

              <blockquote className="mt-4 text-sm text-muted-foreground leading-relaxed border-l-2 border-primary/50 pl-4 italic">
                {item.quote}
              </blockquote>

              <div className="mt-5 inline-flex items-center gap-1.5 text-sm text-primary font-medium">
                Elolvasom
                <ExternalLink className="h-3.5 w-3.5" />
              </div>
            </a>
          ))}
        </div>

        <div className="mt-12 pt-8 border-t border-border/70">
          <p className="text-sm text-muted-foreground">
            Sajtókapcsolat: {" "}
            <a
              href="mailto:sajto@podiverzum.hu"
              className="text-primary hover:underline"
            >
              sajto@podiverzum.hu
            </a>
          </p>
          <div className="not-prose mt-6 flex flex-wrap gap-3">
            <Link
              to="/rolunk"
              className="px-4 py-2 rounded-md bg-secondary text-sm font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              Rólunk →
            </Link>
            <Link
              to="/"
              className="px-4 py-2 rounded-md bg-secondary text-sm font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              Főoldal →
            </Link>
          </div>
        </div>
      </article>
    </Layout>
  );
}
