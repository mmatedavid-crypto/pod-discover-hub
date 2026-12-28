import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import * as annualArchive from "../supabase/functions/_shared/podcast-annual-archive.ts";
import { EPISODE_INTENT_TRIALS, EPISODE_INTENT_TRIAL_END, matchesEpisodeIntentTrial, formatEpisodeSearchIntentSeo } from "../supabase/functions/_shared/episode-search-intent-seo.ts";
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
test("nine narrowly scoped precise SERP-length titles/descriptions; no false relationship claim or placeholders",()=>{
 assert.equal(EPISODE_INTENT_TRIALS.length,9);
 assert.equal(new Set(EPISODE_INTENT_TRIALS.map(x=>x.id)).size,9);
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
 const trials=EPISODE_INTENT_TRIALS.slice(3);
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
