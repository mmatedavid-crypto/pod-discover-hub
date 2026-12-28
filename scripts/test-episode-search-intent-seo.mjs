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
test("eighteen narrowly scoped precise SERP-length titles/descriptions; no false relationship claim or placeholders",()=>{
 assert.equal(EPISODE_INTENT_TRIALS.length,18);
 assert.equal(new Set(EPISODE_INTENT_TRIALS.map(x=>x.id)).size,18);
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
 const trials=EPISODE_INTENT_TRIALS.slice(9);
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
