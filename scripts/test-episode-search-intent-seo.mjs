import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import * as annualArchive from "../supabase/functions/_shared/podcast-annual-archive.ts";
import { EPISODE_INTENT_TRIALS, EPISODE_INTENT_TRIAL_END, matchesEpisodeIntentTrial, formatEpisodeSearchIntentSeo, resolveEpisodeIntentNavigation } from "../supabase/functions/_shared/episode-search-intent-seo.ts";
const now=Date.parse("2026-12-27T20:00:00Z");
const sha=s=>createHash("sha256").update(s,"utf8").digest("hex");
const source="Egy szintetikus, pontosan rögzített RSS-leírás.";
const t={...EPISODE_INTENT_TRIALS[0],descriptionSha256:sha(source)};
const episode={id:t.id,slug:t.slug,title:t.sourceTitle,episode_url:t.sourceUrl,description:source,ai_summary_source:"description",is_prefetch_placeholder:false,seo_title:t.oldSeoTitle,seo_description:t.oldSeoDescription};
const podcast={slug:t.podcastSlug,language_decision:"accept_hungarian",rss_status:"active"};
test("exact UTF-8 source hash and both previous SEO fields are required; newer approved data wins",async()=>{
 assert.equal(await matchesEpisodeIntentTrial(episode,podcast,t,now),true);
 const mutations=[
  {id:EPISODE_INTENT_TRIALS[1].id},{slug:"changed"},{title:t.sourceTitle+" "},{episode_url:t.sourceUrl+"/"},
  {description:source+" "},{description:source.normalize("NFD")},{description:null},
  {seo_title:"Későbbi jóváhagyott cím"},{seo_description:"Későbbi jóváhagyott leírás"},
  {ai_summary_source:"transcript"},{is_prefetch_placeholder:true},{is_prefetch_placeholder:undefined},
 ];
 for(const patch of mutations)assert.equal(await matchesEpisodeIntentTrial({...episode,...patch},podcast,t,now),false,JSON.stringify(patch));
 for(const patch of [{slug:"wrong"},{language_decision:"reject_foreign"},{rss_status:"inactive"},{rss_status:"failed"}])
  assert.equal(await matchesEpisodeIntentTrial(episode,{...podcast,...patch},t,now),false);
 assert.equal(await matchesEpisodeIntentTrial(episode,podcast,t,Date.parse(EPISODE_INTENT_TRIAL_END)),false);
 assert.equal(await formatEpisodeSearchIntentSeo({id:"unrelated"},podcast,now),null);
 // Original real guard cannot be bypassed by merely matching ID or old fields.
 assert.equal(await formatEpisodeSearchIntentSeo(episode,podcast,now),null);
});
test("twenty-five narrowly scoped precise SERP-length titles/descriptions; no false relationship claim or placeholders",()=>{
 assert.equal(EPISODE_INTENT_TRIALS.length,25);
 assert.equal(new Set(EPISODE_INTENT_TRIALS.map(x=>x.id)).size,25);
 for(const x of EPISODE_INTENT_TRIALS){
  assert.match(x.descriptionSha256,/^[a-f0-9]{64}$/);assert(x.title.length<=60);assert(x.description.length<=160);
  assert(!/[<>…🎧▶️]/u.test(x.title+x.description));assert(x.description.endsWith("."));
 }
 const [haftar,stefanov,koltai]=EPISODE_INTENT_TRIALS;
 for(const n of ["Halifa Haftár","Szaddám Haftár"])assert(haftar.title.includes(n));
 assert(haftar.description.includes("főparancsnokság"));
 assert(stefanov.title.includes("Stefanov Antónia neurobiológus"));
 assert(stefanov.description.includes("Bende Zsuzsannával"));
 assert(koltai.title.includes("Koltai Róbert párja, Gaál Ildikó"));
 assert(!/feleség|házasság|nej[ée]/iu.test(koltai.title+koltai.description));
});
test("React and crawler use one resolver only for SEO metadata; DB/editorial/schema unchanged",()=>{
 const react=readFileSync(new URL("../src/pages/EpisodeDetail.tsx",import.meta.url),"utf8");
 const edge=readFileSync(new URL("../supabase/functions/prerender/index.ts",import.meta.url),"utf8");
 assert.match(react,/await formatEpisodeSearchIntentSeo\(e, p\)/);
 assert.match(edge,/await formatEpisodeSearchIntentSeo\(ep, pod\)/);
 assert.match(react,/title: intentSeo\?\.title \|\| dailySeries/);
 assert.match(react,/const metaDesc = intentSeo\?\.description \|\| fallbackMetaDesc/);
 assert.match(edge,/const title = intentSeo\?\.title \|\| safeSeoTitle/);
 assert.match(edge,/const desc = intentSeo\?\.description \|\| peopleAwareEpisodeDescription/);
 assert.match(edge,/seo_description, ai_summary_source, is_prefetch_placeholder/);
 assert.match(react,/description: safeSeoDescription \|\| bestDesc/);
 assert.match(edge,/description: longText \|\| undefined/);
});

test("six additional overlays pin exact published date, origin, source and old metadata",async()=>{
 const trials=EPISODE_INTENT_TRIALS.slice(3,9);
 assert.equal(trials.length,6);
 for(const original of trials){
  const t={...original,descriptionSha256:sha(source)};
  const e={id:t.id,slug:t.slug,title:t.sourceTitle,episode_url:t.sourceUrl,description:source,ai_summary_source:t.expectedSummarySource,published_at:t.sourcePublishedAt,is_prefetch_placeholder:false,seo_title:t.oldSeoTitle,seo_description:t.oldSeoDescription};
  const p={slug:t.podcastSlug,language_decision:"accept_hungarian",rss_status:"active"};
  assert.equal(await matchesEpisodeIntentTrial(e,p,t,now),true,t.id);
  for(const patch of [{published_at:undefined},{published_at:"2026-01-01"},{published_at:"bad"},
    {ai_summary_source:t.expectedSummarySource==="transcript"?"description":"transcript"},{ai_summary_source:undefined},
    {seo_title:"updated"},{seo_description:"updated"},{description:source+" "}]) {
    assert.equal(await matchesEpisodeIntentTrial({...e,...patch},p,t,now),false,JSON.stringify(patch));
  }
  for(const rejected of ["reject_foreign","confirmed_foreign","reject_non_hungarian","uncertain"])
   assert.equal(await matchesEpisodeIntentTrial(e,{...p,language_decision:rejected},t,now),false);
 }
 const [haz,sch,red,buda,lassu,balsai]=trials;
 assert.equal(haz.expectedSummarySource,"transcript");assert.equal(balsai.expectedSummarySource,null);
 assert.match(haz.description,/19 éves volt a 2026\. július 31-i adásban/);
 assert.match(sch.title,/Union Berlin, DAC, Olaszország/);
 assert.match(red.title,/Láng Téka alapítója/);
 assert.match(buda.title,/Buda Barbara interjúja Hallerné Nagy Anikóval/);
 assert.match(lassu.description,/3\. évadának 9\. része/);
 assert.doesNotMatch(lassu.description,/tanács|hozam|profit|sikeres befektetés/i);
 assert.match(balsai.description,/Perfect Smile Podcast 44\. részében Dr\. Balsai Tamás/);
 assert.doesNotMatch(balsai.description,/gyógyít|hatékony|garantált|fogyás/i);
});
test("APUTEST 2026 archive truthful exact identity, current index count and stable external publisher references",()=>{
 const input={podcastId:"1533e552-a341-494e-9377-123ed41e0245",podcastSlug:"aputest-podcast",podcastTitle:"APUTEST Podcast",year:2026,page:1,totalCount:10,totalPages:1,startIndex:1,endIndex:10};
 const c=annualArchive.formatAnnualArchiveCopy(input);
 assert.match(c.heading,/2026-os epizódok/);assert.match(c.intro,/jelenleg 10 2026-os APUTEST-epizódot tart nyilván/);
 assert.equal(c.sourceLinks.length,2);
 assert.deepEqual(c.sourceLinks.map(x=>x.url),["https://www.youtube.com/watch?v=tEb-55gOraQ","https://apa.aputest.gg/archivum/2026"]);
 assert.match(c.description,/hivatalos eredményeinek linkjeivel/);
 assert.match(annualArchive.formatAnnualArchiveCopy({...input,totalCount:11}).intro,/jelenleg 11 /);
 for(const patch of [{podcastId:"wrong"},{podcastSlug:"wrong"},{podcastTitle:"wrong"},{year:2025},{page:2},{totalCount:2}])
   assert.equal(annualArchive.formatAnnualArchiveCopy({...input,...patch}).sourceLinks,undefined);
 const frid=annualArchive.formatAnnualArchiveCopy({...input,podcastId:"2f564d96-279a-49b5-a4c1-21796fec2b73",podcastSlug:"friderikusz-podcast",podcastTitle:"Friderikusz Podcast"});
 assert.match(frid.title,/legújabb adások/);assert.equal(frid.sourceLinks,undefined);
});
test("actual crawler archive renderer keeps canonical/list unchanged and links genuine publisher sources outside list",async()=>{
 const pre=readFileSync(new URL("../supabase/functions/prerender/index.ts",import.meta.url),"utf8");
 const react=readFileSync(new URL("../src/pages/PodcastYearArchivePage.tsx",import.meta.url),"utf8");
 const st=pre.indexOf("async function buildPodcastYear("),en=pre.indexOf("async function buildPersonTopic(",st);
 assert.ok(st>=0&&en>st);
 const env={...annualArchive,resolvePodcastAliasRedirect:async()=>null,SITE:"https://podiverzum.hu",esc:s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;"),stripHtml:s=>s||"",truncate:(s,n)=>s.slice(0,n),shell:x=>JSON.stringify(x),baseHeaders:{}};
 const render=new Function(...Object.keys(env),stripTypeScriptTypes(pre.slice(st,en))+"\nreturn buildPodcastYear")(...Object.values(env));
 const pod={id:"1533e552-a341-494e-9377-123ed41e0245",slug:"aputest-podcast",title:"APUTEST Podcast"};
 const episodes=[{slug:"episode",title:"Vihar előtti csend",published_at:"2026-11-12T16:24:00Z"}];
 const db={rpc:async()=>({data:{found:true,podcast:pod,total_count:10,episodes}})};
 const data=await (await render(db,pod.slug,"2026")).json();
 assert.equal(data.canonical,"https://podiverzum.hu/podcast/aputest-podcast/epizodok/2026");
 assert.equal(data.jsonLd[0].numberOfItems,10); assert.equal(data.jsonLd[0].itemListElement.length,1);
 assert.match(data.bodyHtml,/aria-label="Kiadói források"/);
 assert.match(data.bodyHtml,/https:\/\/apa\.aputest\.gg\/archivum\/2026/);
 assert.match(data.bodyHtml,/https:\/\/www\.youtube\.com\/watch\?v=tEb-55gOraQ/);
 assert.match(data.bodyHtml,/Legutóbbi indexelt epizód/);
 assert.match(react,/\{copy\.sourceLinks && \(/);
 assert.match(react,/copy\.sourceLinks\.map/);
 assert.match(react,/href=\{url\}/);
});

test("third cohort exact guards, dates, roles, uncertainty and historical years",async()=>{
 const trials=EPISODE_INTENT_TRIALS.slice(9,18);
 assert.equal(trials.length,9);
 for(const original of trials){
   const t={...original,descriptionSha256:sha(source)};
   const e={id:t.id,slug:t.slug,title:t.sourceTitle,episode_url:t.sourceUrl,description:source,ai_summary_source:t.expectedSummarySource,published_at:t.sourcePublishedAt,is_prefetch_placeholder:false,seo_title:t.oldSeoTitle,seo_description:t.oldSeoDescription};
   const p={slug:t.podcastSlug,language_decision:"accept_hungarian",rss_status:"active"};
   assert.equal(await matchesEpisodeIntentTrial(e,p,t,now),true,t.id);
   for(const patch of [{published_at:undefined},{published_at:"bad"},{published_at:"2026-01-01"},{ai_summary_source:undefined},{seo_title:"updated"},{seo_description:"updated"},{description:source+" "}]) assert.equal(await matchesEpisodeIntentTrial({...e,...patch},p,t,now),false);
   for(const rejected of ["reject_foreign","confirmed_foreign","reject_non_hungarian","uncertain"]) assert.equal(await matchesEpisodeIntentTrial(e,{...p,language_decision:rejected},t,now),false);
 }
 const [full,one,two,buga,fur,lovasz,valyi,aw25,aw24]=trials;
 assert.match(full.title,/2026 .*teljes adás/);assert.match(one.title,/2025 .*1\. rész/);assert.match(two.title,/2025 .*2\. rész/);
 assert.doesNotMatch(one.title+two.title,/teljes adás/);
 assert.match(buga.description,/vitatott.*feltevéseket/);assert.doesNotMatch(buga.description,/hidegsugárzás|tömegmanipuláció|bizonyított|idegen bizonyíték/);
 assert.match(fur.title,/Für Anikó Ábel Anita vendége/);assert.match(lovasz.title,/Lovász László Ábel Anita vendége/);
 assert.match(lovasz.description,/Lovász saját hosszú házasságáról/);
 assert.match(valyi.title,/Vályi István és Lakatos László/);assert.doesNotMatch(valyi.title+valyi.description,/származás|etnikum/i);
 assert.match(aw25.title,/2025/);assert.match(aw24.title,/2024/);
});
function exactSource(id,description,podcastId) {
 const t=EPISODE_INTENT_TRIALS.find(t=>t.id===id);
 return {episode:{id:t.id,slug:t.slug,title:t.sourceTitle,episode_url:t.sourceUrl,description,ai_summary_source:t.expectedSummarySource,published_at:t.sourcePublishedAt,is_prefetch_placeholder:false,seo_title:t.oldSeoTitle,seo_description:t.oldSeoDescription},podcast:{id:podcastId,slug:t.podcastSlug,language_decision:"accept_hungarian",rss_status:"active"}};
}
const oldBalazs=exactSource("367618cd-ade1-40f5-9a61-806ab5d36d78","1 - Disznóvágás by Balázsék","5a551e08-be6e-4f12-a4bb-7390ce726016");
const targetRows=[
  {
    "id": "ba46deb6-12e9-4926-aeb7-911bf29fc9d1",
    "podcast_id": "5a551e08-be6e-4f12-a4bb-7390ce726016",
    "slug": "2025-12-19-pentek-balazsek-teljes-adas",
    "title": "2025 12 19 Péntek Balázsék (Teljes adás)",
    "episode_url": "https://soundcloud.com/balazsek/2025-12-19-pentek-balazsek-teljes-adas",
    "description": "Disznovágás",
    "published_at": "2025-12-19T09:59:38.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "id": "ea395bff-f4b6-4697-b450-1674e35374d9",
    "podcast_id": "5a551e08-be6e-4f12-a4bb-7390ce726016",
    "slug": "2026-12-18-pentek-balazsek-teljes-adas-59479935",
    "title": "2026 12 18 Péntek Balázsék (Teljes adás)",
    "episode_url": "https://soundcloud.com/balazsek/2026-12-18-adas",
    "description": "Balázsék Disznót vágnak a teraszon",
    "published_at": "2026-12-18T09:40:55.000Z",
    "is_prefetch_placeholder": false
  }
];
function navDB(rows=targetRows,redirectSet=new Set(),error=false) {
 let calls=0;
 const db={from(table){assert.equal(table,"episodes");calls++;const q={select(){return q},eq(k,v){assert.equal(k,"podcast_id");assert.equal(v,oldBalazs.podcast.id);return q},in(k,ids){assert.equal(k,"id");assert.deepEqual(ids,targetRows.map(x=>x.id));return Promise.resolve({data:rows,error:error?{message:"failed"}:null})}};return q},
 rpc(name,args){assert.equal(name,"resolve_podcast_redirect_v1");assert.equal(args.p_podcast_slug,"balazsek");calls++;return Promise.resolve({data:redirectSet.has(args.p_episode_slug)?[{redirect_path:"/other"}]:[],error:null})}};
 return {db,calls:()=>calls};
}
test("old Balázsék parts get only two currently exact public, nonalias full-adás links; drift fails closed",async()=>{
 const {episode,podcast}=oldBalazs;
 const {db,calls}=navDB();
 const link=await resolveEpisodeIntentNavigation(episode,podcast,db,now);
 assert.equal(link.length,2);assert.equal(calls(),3);
 assert.match(link[0].label,/2025\. december 19\..*teljes adás/);assert.match(link[1].label,/2026\. december 18\..*teljes adás/);
 assert.deepEqual(link.map(x=>x.href),targetRows.map(x=>"/podcast/balazsek/"+x.slug));
 const second=exactSource("98c3fc83-8da7-47b1-b0d7-b339409844f9","2 - Disznóvágás by Balázsék",podcast.id);
 assert.deepEqual(await resolveEpisodeIntentNavigation(second.episode,second.podcast,navDB().db,now),link);
 for(const patch of [{description:"changed"},{title:"changed"},{slug:"changed"},{is_prefetch_placeholder:true},{published_at:"2025-01-01"},{podcast_id:"other"},{episode_url:"changed"}]){
  const altered=[{...targetRows[0],...patch},targetRows[1]];
  assert.deepEqual(await resolveEpisodeIntentNavigation(episode,podcast,navDB(altered).db,now),[link[1]]);
 }
 assert.deepEqual(await resolveEpisodeIntentNavigation(episode,podcast,navDB([targetRows[1]]).db,now),[link[1]]);
 assert.deepEqual(await resolveEpisodeIntentNavigation(episode,podcast,navDB(targetRows,new Set([targetRows[0].slug])).db,now),[link[1]]);
 assert.deepEqual(await resolveEpisodeIntentNavigation(episode,podcast,navDB(targetRows,new Set(),true).db,now),[]);
 for(const e of [{...episode,seo_title:"updated"},{...episode,id:"other"},{...episode,description:"changed"}]){
  const mock=navDB();assert.deepEqual(await resolveEpisodeIntentNavigation(e,podcast,mock.db,now),[]);assert.equal(mock.calls(),0);
 }
 assert.deepEqual(await resolveEpisodeIntentNavigation(episode,{...podcast,language_decision:"reject_foreign"},navDB().db,now),[]);
});
test("old awards link only to official year-specific 2026 results, without DB lookup; both render paths share resolver",async()=>{
 const x=exactSource("e6d18a8a-ad02-4d65-94c3-b3a835d86690","Eljött az idő, felfedjük, hogy melyek voltak a 2025-ös év legjobb játékok a Ti szavazataitok alapján! Az APUTEST Podcast Awards mostmár hagyománnyá vált a csatornáinkon és most először új helyen, az Aputest Gaming csatornán látható. A műsor támogatója az OTP Bank. Köszönjük nekik! @otpbankhu Idén 15+1 kategóriában szavaztatok a legjobb játékokra!","1533e552-a341-494e-9377-123ed41e0245");
 const mock=navDB();
 assert.deepEqual(await resolveEpisodeIntentNavigation(x.episode,x.podcast,mock.db,now),[{href:"https://apa.aputest.gg/archivum/2026",label:"APUTEST Podcast Awards 2026 – a kiadó hivatalos eredményei",external:true}]);
 assert.equal(mock.calls(),0);
 const react=readFileSync(new URL("../src/pages/EpisodeDetail.tsx",import.meta.url),"utf8");
 const edge=readFileSync(new URL("../supabase/functions/prerender/index.ts",import.meta.url),"utf8");
 assert.match(react,/resolveEpisodeIntentNavigation\(data.e,data.p,supabase as any\)/);
 assert.match(react,/intentNavigation && intentNavigation\.episodeId === e.id/);
 assert.match(react,/<Link to=\{link.href\}/);
 assert.match(react,/target="_blank" rel="noopener noreferrer"/);
 assert.match(edge,/resolveEpisodeIntentNavigation\(ep,pod,supabase as any\)/);
 assert.match(edge,/\$\{intentNavigationHtml\}/);
});

test("Bible daily scope: actual published prefetch-origin rows only, exact metadata, official chapter references",async()=>{
 const trials=EPISODE_INTENT_TRIALS.slice(18);
 assert.equal(trials.length,7);
 const days=[334,338,341,342,345,346,350];
 for(let i=0;i<trials.length;i++){
  const t={...trials[i],descriptionSha256:sha(source)};
  const e={id:t.id,slug:t.slug,title:t.sourceTitle,episode_url:t.sourceUrl,description:source,ai_summary_source:t.expectedSummarySource,published_at:t.sourcePublishedAt,is_prefetch_placeholder:false,seo_title:null,seo_description:t.oldSeoDescription};
  const p={id:t.expectedPodcastId,slug:t.podcastSlug,language_decision:"accept_hungarian",rss_status:"active"};
  assert.equal(await matchesEpisodeIntentTrial(e,p,t,now),true,t.id);
  assert.match(t.title,new RegExp("Fábry Kornél "+days[i]+"\\. nap"));
  assert.match(t.description,/Olvasmányok:/);assert.match(t.description,/2026\./);
  assert.doesNotMatch(t.description,/Hallgasd most|új epizód|ma este/);
  for(const patch of [{is_prefetch_placeholder:true},{is_prefetch_placeholder:null},{is_prefetch_placeholder:undefined},{published_at:"2027-01-01"},{published_at:undefined},{ai_summary_source:"description"},{seo_title:"updated"},{seo_description:"updated"}])
   assert.equal(await matchesEpisodeIntentTrial({...e,...patch},p,t,now),false,JSON.stringify(patch));
  assert.equal(await matchesEpisodeIntentTrial(e,{...p,id:"wrong"},t,now),false);
  assert.equal(await matchesEpisodeIntentTrial(e,p,t,Date.parse(t.sourcePublishedAt)-1),false);
  for(const status of ["reject_foreign","confirmed_foreign","reject_non_hungarian","uncertain"])
   assert.equal(await matchesEpisodeIntentTrial(e,{...p,language_decision:status},t,now),false);
 }
});
const bibleRss="Kövesd a hivatalos Biblia egy év alatt olvasási tervet: https://zarandok.ma/biblia-egy-ev-alatt Köszönjük, ha egy fagyi, egy kávé árával támogatod munkánkat: https://zarandok.ma/tamogatas/ Töltsd le és hallgasd a Zarándok mobil appban: https://zarandok.ma/app Biblia egy év alatt KIHÍVÁS: https://zarandok.ma/biblia-egy-ev-alatt/biblia-egy-ev-alatt-kihivas/---Permission to use the official The Bible in a Year (with Fr. Mike Schmitz) reading plan and commentary was granted by Ascension. You can download a free English copy of the reading plan by visiting www.ascensionpress.com/bibleinayear. All rights to The Bible in a Year (with Fr. Mike Schmitz) reading plan and The Great Adventure Bible Timeline learning system are reserved by Ascension. The commentary and creative elements of \"Biblia egy év alatt podcast Fábry Kornél atyával\" are not created or reviewed by Ascension.";
const bibleRows=[
  {
    "day": 333,
    "id": "be6ebfe5-6bba-4ae9-95c1-c8eb3385f3f2",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "333-nap",
    "title": "333. nap: Péter kiszabadul a börtönből – Biblia egy év alatt podcast Fábry Kornél püspök atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/333--nap-Pter-kiszabadul-a-brtnbl--Biblia-egy-v-alatt-podcast-Fbry-Kornl-pspk-atyval-e3t6b3v",
    "published_at": "2026-11-29T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 335,
    "id": "9978ecb2-9344-4570-8e49-481e429376dd",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "335-nap",
    "title": "335. nap: Fuss a cél felé! – Biblia egy év alatt podcast Fábry Kornél püspök atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/335--nap-Fuss-a-cl-fel---Biblia-egy-v-alatt-podcast-Fbry-Kornl-pspk-atyval-e3t94jm",
    "published_at": "2026-12-01T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 337,
    "id": "5e92dcb5-a5d7-4a09-a4a6-41e69bc43950",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "337-nap",
    "title": "337. nap: A szeretet fontossága – Biblia egy év alatt podcast Fábry Kornél püspök atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/337--nap-A-szeretet-fontossga--Biblia-egy-v-alatt-podcast-Fbry-Kornl-pspk-atyval-e3tdq33",
    "published_at": "2026-12-03T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 339,
    "id": "a2252d94-c8a6-4c8c-bad8-73cd0be0e1fb",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "339-nap",
    "title": "339. nap: Priszcilla és Aquila – Biblia egy év alatt podcast Fábry Kornél püspök atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/339--nap-Priszcilla-s-Aquila--Biblia-egy-v-alatt-podcast-Fbry-Kornl-pspk-atyval-e3timbp",
    "published_at": "2026-12-05T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 340,
    "id": "aa0690c1-f87f-4d6e-97ba-b1e8704bac31",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "340-nap",
    "title": "340. nap: A Szentlélek ereje – Biblia egy év alatt podcast Fábry Kornél püspök atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/340--nap-A-Szentllek-ereje--Biblia-egy-v-alatt-podcast-Fbry-Kornl-pspk-atyval-e3tkp9v",
    "published_at": "2026-12-06T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 341,
    "id": "4139176a-dc46-4afc-8284-9e9b0c0aa2ca",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "341-nap",
    "title": "341. nap: Az örök dicsőség túláradó mértéke – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/341--nap-Az-rk-dicssg-tlrad-mrtke--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3tmd3g",
    "published_at": "2026-12-07T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 342,
    "id": "8fa9b6c5-4bc9-4b75-beb1-7e3922a15d4a",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "342-nap",
    "title": "342. nap: Nagylelkű szívek – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/342--nap-Nagylelk-szvek--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3tohnh",
    "published_at": "2026-12-08T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 343,
    "id": "378dbaea-63df-4512-b136-0f8ab138388c",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "343-nap",
    "title": "343. nap: Isten felhasználja Pál múltját – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/343--nap-Isten-felhasznlja-Pl-mltjt--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3tqjef",
    "published_at": "2026-12-09T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 344,
    "id": "1c53a2fb-06a9-4614-a8b2-2223e5c2200e",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "344-nap",
    "title": "344. nap: A tövis Pál testében – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/344--nap-A-tvis-Pl-testben--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3tsqub",
    "published_at": "2026-12-10T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 345,
    "id": "ffce3e0e-cefe-4f79-a1c9-adf6d9666d58",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "345-nap",
    "title": "345. nap: Krisztusban egyek – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/345--nap-Krisztusban-egyek--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3tvhup",
    "published_at": "2026-12-11T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 346,
    "id": "27751fb0-2558-4046-9bd3-1268db089018",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "346-nap",
    "title": "346. nap: A Lélek gyümölcsei – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/346--nap-A-Llek-gymlcsei--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3u24j3",
    "published_at": "2026-12-12T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 347,
    "id": "f8f574db-8eee-4a09-9368-873dc5352072",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "347-nap",
    "title": "347. nap: Tanúságtétel a nem hívők felé – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/347--nap-Tansgttel-a-nem-hvk-fel--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3u49ot",
    "published_at": "2026-12-13T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 349,
    "id": "03da2678-3ce1-4491-b906-91fe2beb6b95",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "349-nap",
    "title": "349. nap: Mindenre készen Jézusért – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/349--nap-Mindenre-kszen-Jzusrt--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3u7mkn",
    "published_at": "2026-12-15T00:00:00.000Z",
    "is_prefetch_placeholder": false
  },
  {
    "day": 351,
    "id": "6e130984-f0a2-4be0-88df-618bd80575b7",
    "podcast_id": "b9b62713-d314-4da2-a69a-0b0dd2749df3",
    "slug": "351-nap",
    "title": "351. nap: Közeledj Istenhez – Biblia egy év alatt podcast Fábry Kornél atyával",
    "episode_url": "https://podcasters.spotify.com/pod/show/harasztovics-arnold/episodes/351--nap-Kzeledj-Istenhez--Biblia-egy-v-alatt-podcast-Fbry-Kornl-atyval-e3ucdvi",
    "published_at": "2026-12-17T00:00:00.000Z",
    "is_prefetch_placeholder": false
  }
].map(row=>({...row, description: row.day===339
  ? bibleRss.replace("-kihivas/---", "-kihivas/ Fejezetek:00:00 - Intro00:37 - Bevezető01:42 - Első olvasmány - ApCel 1805:39 - Második olvasmány - 1Kor 1608:13 - Harmadik olvasmány - Péld 28,19-2108:44 - Ima09:28 - Tanítás ---")
  : row.day===347 ? bibleRss.replace("-kihivas/---Permission", "-kihivas/ --- Permission") : bibleRss}));
const bibleSpecs=[
  {
    "id": "b8dbbdc6-85ad-45a8-96ec-5b8a8e9ac90e",
    "day": 334,
    "sourceUrl": "https://zarandok.ma/334-nap-mit-jelent-bojtolni/",
    "readingRefs": "ApCsel 13; 1Kor 7–8; Péld 28,4–6"
  },
  {
    "id": "b67f3f25-7597-43db-ba59-7a0b80a70516",
    "day": 338,
    "sourceUrl": "https://zarandok.ma/338-nap-a-halal-legyozetett/",
    "readingRefs": "ApCsel 17; 1Kor 15; Péld 28,16–18"
  },
  {
    "id": "4139176a-dc46-4afc-8284-9e9b0c0aa2ca",
    "day": 341,
    "sourceUrl": "https://zarandok.ma/341-nap-az-orok-dicsoseg-tularado-merteke/",
    "readingRefs": "ApCsel 20; 2Kor 3–5; Péld 28,25–28"
  },
  {
    "id": "8fa9b6c5-4bc9-4b75-beb1-7e3922a15d4a",
    "day": 342,
    "sourceUrl": "https://zarandok.ma/342-nap-nagylelku-szivek/",
    "readingRefs": "ApCsel 21; 2Kor 6–8; Péld 29,1–4"
  },
  {
    "id": "ffce3e0e-cefe-4f79-a1c9-adf6d9666d58",
    "day": 345,
    "sourceUrl": "https://zarandok.ma/345-nap-krisztusban-egyek/",
    "readingRefs": "ApCsel 24; Gal 1–3; Péld 29,12–14"
  },
  {
    "id": "27751fb0-2558-4046-9bd3-1268db089018",
    "day": 346,
    "sourceUrl": "https://zarandok.ma/346-nap-a-lelek-gyumolcsei/",
    "readingRefs": "ApCsel 25; Gal 4–6; Péld 29,15–17"
  },
  {
    "id": "a3819a77-48ef-46ef-b549-23580e8d9223",
    "day": 350,
    "sourceUrl": "https://zarandok.ma/350-nap-hit-es-cselekedetek/",
    "readingRefs": "Jak 1–2; Fil 3–4; Péld 30,1–6"
  }
];
function bibleDb(rows,redirectSet=new Set(),error=false){
 let calls=0;
 const db={from(table){assert.equal(table,"episodes");calls++;const q={select(){return q},eq(k,v){assert.equal(k,"podcast_id");assert.equal(v,"b9b62713-d314-4da2-a69a-0b0dd2749df3");return q},in(k,ids){assert.equal(k,"id");assert.equal(ids.length,2);return Promise.resolve({data:rows.filter(r=>ids.includes(r.id)),error:error?{message:"failed"}:null})}};return q},
 rpc(name,args){assert.equal(name,"resolve_podcast_redirect_v1");assert.equal(args.p_podcast_slug,"biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval");calls++;return Promise.resolve({data:redirectSet.has(args.p_episode_slug)?[{redirect_path:"/other"}]:[],error:null})}};
 return {db,calls:()=>calls};
}
test("Bible exact source navigation validates both true neighbouring days and publisher source, fail closed for drift",async()=>{
 for(const t of bibleSpecs){
  const x=exactSource(t.id,bibleRss,"b9b62713-d314-4da2-a69a-0b0dd2749df3");
  const actual=await resolveEpisodeIntentNavigation(x.episode,x.podcast,bibleDb(bibleRows).db,now);
  assert.equal(actual.length,3); assert.match(actual[0].label,/Előző nap/);assert.match(actual[1].label,/Következő nap/);
  const adjacent=bibleRows.filter(e=>Math.abs(e.day-t.day)===1);
  assert.deepEqual(actual.slice(0,2).map(y=>y.href),adjacent.map(e=>"/podcast/"+x.podcast.slug+"/"+e.slug));
  assert.equal(actual[2].href,t.sourceUrl);assert.ok(actual[2].label.includes(t.readingRefs));assert.equal(actual[2].external,true);
  assert.equal((await resolveEpisodeIntentNavigation(x.episode,x.podcast,bibleDb([],new Set(),true).db,now)).length,1);
  assert.equal((await resolveEpisodeIntentNavigation({...x.episode,is_prefetch_placeholder:true},x.podcast,bibleDb(bibleRows).db,now)).length,0);
  assert.equal((await resolveEpisodeIntentNavigation(x.episode,{...x.podcast,language_decision:"reject_foreign"},bibleDb(bibleRows).db,now)).length,0);
 }
 const t=bibleSpecs[0],x=exactSource(t.id,bibleRss,"b9b62713-d314-4da2-a69a-0b0dd2749df3"),target=bibleRows.find(e=>e.day===t.day-1);
 for(const patch of [{description:"changed"},{slug:"changed"},{title:"changed"},{published_at:"2026-01-01"},{is_prefetch_placeholder:null},{is_prefetch_placeholder:true},{podcast_id:"other"},{episode_url:"changed"}]){
  const altered=bibleRows.map(e=>e.id===target.id?{...e,...patch}:e);
  assert.equal((await resolveEpisodeIntentNavigation(x.episode,x.podcast,bibleDb(altered).db,now)).length,2);
 }
 assert.equal((await resolveEpisodeIntentNavigation(x.episode,x.podcast,bibleDb(bibleRows,new Set([target.slug])).db,now)).length,2);
});
test("Bible archive page3 only counts actual unique contiguous numbered days and other records, actual crawler keeps canonical/pagination",async()=>{
 const titles=[...Array.from({length:88},(_,i)=>`${181-i}. nap: Próba`),...Array.from({length:12},(_,i)=>`Kérdezz-felelek ${i}`)];
 const pod={id:"b9b62713-d314-4da2-a69a-0b0dd2749df3",slug:"biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval",title:"Biblia egy év alatt - podcast Fábry Kornél püspök atyával"};
 const input={podcastId:pod.id,podcastSlug:pod.slug,podcastTitle:pod.title,year:2026,page:3,totalCount:393,totalPages:4,startIndex:201,endIndex:300,episodeTitles:titles};
 const copy=annualArchive.formatAnnualArchiveCopy(input);
 assert.match(copy.title,/94–181\. nap, 3\. oldal/);assert.match(copy.intro,/88 számozott napi olvasmány.*12 egyéb epizód/);
 assert.match(copy.intro,/393 2026-os megjelenést tart nyilván/);
 assert.ok(copy.title.length<=60);assert.ok(copy.description.length<=160);
 assert.doesNotMatch(annualArchive.formatAnnualArchiveCopy({...input,episodeTitles:[...titles.slice(1),titles[1]]}).title,/94–181/);
 assert.doesNotMatch(annualArchive.formatAnnualArchiveCopy({...input,page:2}).title,/94–181/);
 assert.doesNotMatch(annualArchive.formatAnnualArchiveCopy({...input,podcastId:"wrong"}).title,/94–181/);
 assert.doesNotMatch(annualArchive.formatAnnualArchiveCopy({...input,episodeTitles:titles.slice(0,50)}).title,/94–181/);
 const pre=readFileSync(new URL("../supabase/functions/prerender/index.ts",import.meta.url),"utf8");
 const react=readFileSync(new URL("../src/pages/PodcastYearArchivePage.tsx",import.meta.url),"utf8");
 const st=pre.indexOf("async function buildPodcastYear("),en=pre.indexOf("async function buildPersonTopic(",st);
 const env={...annualArchive,resolvePodcastAliasRedirect:async()=>null,SITE:"https://podiverzum.hu",esc:s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;"),stripHtml:s=>s||"",truncate:(s,n)=>s.slice(0,n),shell:x=>JSON.stringify(x),baseHeaders:{}};
 const render=new Function(...Object.keys(env),stripTypeScriptTypes(pre.slice(st,en))+"\nreturn buildPodcastYear")(...Object.values(env));
 const episodes=titles.map((title,i)=>({slug:"fixture-"+i,title,published_at:"2026-04-04T00:00:00Z"}));
 const db={rpc:async()=>({data:{found:true,podcast:pod,total_count:393,episodes}})};
 const data=await (await render(db,pod.slug,"2026","3")).json();
 assert.equal(data.canonical,"https://podiverzum.hu/podcast/"+pod.slug+"/epizodok/2026/oldal/3");
 assert.equal(data.prevHref,"https://podiverzum.hu/podcast/"+pod.slug+"/epizodok/2026/oldal/2");
 assert.equal(data.nextHref,"https://podiverzum.hu/podcast/"+pod.slug+"/epizodok/2026/oldal/4");
 assert.equal(data.jsonLd[0].numberOfItems,393);assert.equal(data.jsonLd[0].itemListElement.length,100);
 assert.equal(data.title,copy.title);assert.equal(data.description,copy.description);
 assert.match(react,/episodeTitles: \(payload.episodes \|\| \[\]\).map\(e => e.title\)/);
 assert.match(react,/episodeTitles: eps.map\(e => e.title\)/);
});
