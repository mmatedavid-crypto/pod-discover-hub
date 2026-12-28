import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { resolveVerifiedTextArticle } from "../supabase/functions/_shared/verified-text-article.ts";
const ep={"apple_url":null,"audio_url":null,"description":"Halifa Haftár kelet-líbiai hadúr csütörtökön hivatalosan is a fiának, Szaddám Haftárnak adta át a főparancsnokságot a Líbiai Nemzeti Hadsereg (LNH) felett, bebetonozva az utódlással családja hatalmát a megosztott ország keleti és déli területei felett. Ezzel továbbra is marad kettészakadva az ország, instabilitást keltve a Földközi-tenger medencéjében.","display_title":"A fő hadúr átadta fiának a parancsnokságot, Európának van mitől tartania","episode_url":"https://infostart.hu/kulfold/2026/12/25/a-fo-hadur-atadta-fianak-a-parancsnoksagot-europanak-van-mitol-tartania","id":"0d388f97-9906-4bee-ad8e-4056de4ce40a","is_prefetch_placeholder":false,"language_decision":"accept_hungarian","podcast_id":"0ea2df6e-2c58-4b86-8125-26e03af56467","podcast_slug":"infostart-hu-osszes-hir","published_at":"2026-12-25 07:40:00+00","rss_status":"active","seo_description":"🎧▶️ Hallgasd ingyen: Halifa Haftár átadta a Líbiai Nemzeti Hadsereg főparancsnokságát fiának. A hatalomátadás következményeit és a líbiai instabilitást…","seo_title":"Hatalomátadás Líbiában: mi várható a Haftár-dinasztiától? - Infostart","slug":"a-fo-hadur-atadta-fianak-a-parancsnoksagot-europanak-van-mitol-tartania-tartania","spotify_url":null,"title":"A fő hadúr átadta fiának a parancsnokságot, Európának van mitől tartania","youtube_url":null,"youtube_video_id":null};
const pod={id:ep.podcast_id,slug:ep.podcast_slug,title:"Infostart.hu összes hír",language_decision:"accept_hungarian",rss_status:"active"};
const edge=readFileSync(new URL("../supabase/functions/prerender/index.ts",import.meta.url),"utf8");
const react=readFileSync(new URL("../src/pages/EpisodeDetail.tsx",import.meta.url),"utf8");
test("exact actual article, current SERP copy and canonical, no podcast schema",async()=>{
 const x=await resolveVerifiedTextArticle(ep,pod);
 assert.equal(x.title,"Halifa Haftár és Szaddám Haftár: líbiai parancsnokváltás");
 assert.equal(x.description,"Halifa Haftár fiának, Szaddám Haftárnak adta át a Líbiai Nemzeti Hadsereg főparancsnokságát. Az Infostart híre az utódlásról és Líbia megosztottságáról.");
 assert.equal(x.canonical,`https://podiverzum.hu/podcast/${pod.slug}/${ep.slug}`);
 assert.equal(x.schema["@type"],"WebPage"); assert.equal(x.schema.isBasedOn,ep.episode_url); assert.equal(x.sourceUrl,ep.episode_url);
 assert(!/PodcastEpisode|PodcastSeries|ListenAction|NewsArticle|FAQPage|AudioObject/.test(JSON.stringify(x.schema)));
 const titleOnly=await resolveVerifiedTextArticle({...ep,seo_title:"Új ellenőrzött cím"},pod);
 assert.equal(titleOnly.title,"Új ellenőrzött cím");assert.equal(titleOnly.description,x.description);
 const descOnly=await resolveVerifiedTextArticle({...ep,seo_description:"Új leírás"},pod);
 assert.equal(descOnly.title,x.title);assert.equal(descOnly.description,"Új leírás");
 const both=await resolveVerifiedTextArticle({...ep,seo_title:"Új ellenőrzött cím",seo_description:"Új leírás"},pod);
 assert.equal(both.title,"Új ellenőrzött cím");assert.equal(both.description,"Új leírás");
 for(const bad of ["Hallgasd meg a hírt!","🎧 Hanganyag","<b>Hír</b>","Lejátszható hangfelvétel"]) {
   const item=await resolveVerifiedTextArticle({...ep,seo_title:bad,seo_description:bad},pod);
   assert.equal(item.title,x.title);assert.equal(item.description,x.description);
 }
});
test("no classification for media-bearing, missing-column, wrong source, foreign, inactive or placeholders",async()=>{
 for(const key of ["audio_url","youtube_url","youtube_video_id","spotify_url","apple_url"]){
  assert.equal(await resolveVerifiedTextArticle({...ep,[key]:"some-media"},pod),null,key);
  const x={...ep};delete x[key];assert.equal(await resolveVerifiedTextArticle(x,pod),null,key);
 }
 for(const changed of [{id:"other"},{podcast_id:"other"},{slug:"other"},{title:"other"},{episode_url:ep.episode_url+"/"},{description:ep.description+" "},{published_at:"2026-12-26"},{is_prefetch_placeholder:true},{is_prefetch_placeholder:null}])
  assert.equal(await resolveVerifiedTextArticle({...ep,...changed},pod),null,JSON.stringify(changed));
 for(const changed of [{id:"other"},{slug:"other"},{language_decision:"reject_foreign"},{language_decision:"unknown"},{rss_status:"inactive"},{rss_status:"failed"},{rss_status:null}])
  assert.equal(await resolveVerifiedTextArticle(ep,{...pod,...changed}),null,JSON.stringify(changed));
});
test("actual prerender entry short circuits generic episode only for exact article",async()=>{
 const start=edge.indexOf("async function buildEpisode(");
 const end=edge.indexOf("  // Fetch supporting content in parallel:",start);
 const source=edge.slice(start,end)+'return null; }';
 const code=stripTypeScriptTypes(source);
 const SITE="https://podiverzum.hu";
 let seen;
 const build=new Function("SITE","resolvePodcastAliasRedirect","isAcceptedHungarianPrerenderPodcast","resolveVerifiedTextArticle","selectEpisodeEditorialImage","shell","baseHeaders","esc",code+";return buildEpisode;")(
 SITE,async()=>null,p=>p.language_decision==="accept_hungarian"&&p.rss_status!=="inactive",resolveVerifiedTextArticle,()=>({url:null}),opts=>(seen=opts,opts.bodyHtml),{},s=>String(s));
 const supabaseFor=(record,parent=pod)=>({from(table){return {select(){return this},eq(){return this},maybeSingle(){return Promise.resolve({data:table==="podcasts"?parent:table==="episodes"?record:null})}}}});
 const r=await build(supabaseFor(ep),pod.slug,ep.slug);
 assert.equal(r.status,200);assert.equal(seen.noindex,false);assert.equal(seen.canonical,`${SITE}/podcast/${pod.slug}/${ep.slug}`);
 assert.equal(seen.jsonLd[0]["@type"],"WebPage");assert(!/ListenAction|PodcastEpisode|PodcastSeries|FAQPage|NewsArticle/.test(JSON.stringify(seen.jsonLd)));
 const html=await r.text();assert(html.includes("<h1>"+seen.title+"</h1>"));assert(html.includes(ep.episode_url));assert(html.includes("Az eredeti Infostart-cikk megnyitása"));
 assert(!/Hallgasd meg|<audio|Megnyitás külső platformon|FAQ/.test(html));
 assert.equal(await build(supabaseFor({...ep,audio_url:"audio"}),pod.slug,ep.slug),null);
 assert.equal(await build(supabaseFor({...ep,description:"changed"}),pod.slug,ep.slug),null);
});
test("visitor renders before generic audio, recommendation and PodcastEpisode paths",()=>{
 const lookup=react.indexOf("const textArticle = await resolveVerifiedTextArticle(e, p)");
 assert(lookup>0&&lookup<react.indexOf("recordVisit({",lookup));
 const guarded=react.slice(lookup,react.indexOf("setData(e ?",lookup));
 assert(guarded.includes("jsonLd: [textArticle.schema"));assert(guarded.includes("setData({ p, e, textArticle })"));assert(guarded.includes("return;"));
 const start=react.indexOf("if (textArticle) return (");const end=react.indexOf("const summary = pickEpisodeFullSummary",start);assert(start>0&&end>start);
 const branch=react.slice(start,end);for(const field of ["heading","context","sourceLabel","sourceUrl","notice","publishedDate"])assert(branch.includes("textArticle."+field));
 assert(!/Hallgasd|PodcastEpisode|ListenAction|EpisodeAnswers|EpisodeAudioPlayer|SimilarEpisodes/.test(branch));
 assert(react.includes('"@type": "PodcastEpisode"'));assert(edge.includes('"@type": "PodcastEpisode"'));
});
