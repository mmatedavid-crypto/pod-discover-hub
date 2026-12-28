import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const ts=require("typescript");
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const transpile=(s,fileName="test.ts")=>{
  const r=ts.transpileModule(s,{fileName,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});
  assert.equal((r.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,fileName);
  return r.outputText;
};
const mod=p=>{let exports={};new Function("exports",transpile(read(p)))(exports);return exports};
const show=mod("supabase/functions/_shared/reviewed-show-intent.ts");
const top=mod("supabase/functions/_shared/toplista-reviewed-copy.ts");
const pre=read("supabase/functions/prerender/index.ts");
const react=read("src/pages/PodcastDetail.tsx");
const toplist=read("src/pages/ToplistaPage.tsx");
const NOW=Date.parse("2026-12-27T21:20:00Z");
const fixtures=[
  {
    "description": "Ez a csatorna prédikációkat tölt fel a Marosvásárhelyi Hit Gyülekezetéből, és bármikor megnézhetőek különösen a családdal eggyütt. Egy remek lehetőség az Istenhez való csatlakozáshoz. \nMunka közben, vezetéskor is hallgathatod mindig áldás lessz számodra.",
    "display_title": "Marosvásárhely Hit Gyülekezete",
    "id": "1864ebe8-47f2-44f4-be95-f44e390f0192",
    "language_decision": "accept_hungarian",
    "latest": "2026-12-27 09:34:31+00",
    "rss_status": "active",
    "rss_url": "https://anchor.fm/s/222bf940/podcast/rss",
    "slug": "marosvasarhely-hit-gyulekezete",
    "title": "Marosvásárhely Hit Gyülekezete",
    "website_url": null
  },
  {
    "description": "Korom Gábor podcastje kutyákról és emberekről.",
    "display_title": "Neked Ugatok!",
    "id": "77f7709d-9935-4f17-a0ff-8a6e0d8e3d46",
    "language_decision": "accept_hungarian",
    "latest": "2026-12-27 04:55:00+00",
    "rss_status": "active",
    "rss_url": "https://anchor.fm/s/e8dc24fc/podcast/rss",
    "slug": "neked-ugatok",
    "title": "Neked Ugatok!",
    "website_url": "https://kutyasuli.hu/"
  },
  {
    "description": "Konok, Ceglédi, Schiffer és Hont – politikai vitaműsor a hét legfontosabb eseményeiről.",
    "display_title": "Öt",
    "id": "947cbcf9-b352-4fae-a8b9-2683db388e63",
    "language_decision": "accept_hungarian",
    "latest": "2026-05-27 09:55:17+00",
    "rss_status": "active",
    "rss_url": "https://anchor.fm/s/fd342ff8/podcast/rss",
    "slug": "ot",
    "title": "Öt",
    "website_url": "https://www.atv.hu/musor/ot"
  },
  {
    "description": "A PODkedd egy minden héten kedden megjelenő magyar nyelvű podcast sorozat, mely 2013 nyarán indult útjára. Könnyed hangvételű, szórakoztatónak szánt műsor.",
    "display_title": "Podkedd",
    "id": "9afaf417-0dff-4c96-a7a0-35ea7b4bc449",
    "language_decision": "accept_hungarian",
    "latest": "2018-05-08 19:37:00+00",
    "rss_status": "active",
    "rss_url": "http://feeds.feedburner.com/Podkedd",
    "slug": "podkedd",
    "title": "Podkedd",
    "website_url": "http://podkedd.hu/podcastgen/"
  },
  {
    "description": "Minden héten útra kelhet az InfoRádió utazási magazinjával. Bejárhatja kedvenc nyaralóhelyeit, kiválasztja a következő téli/nyári úti célt, felkészülhet a nagy utazásra.",
    "display_title": "Világszám - InfoRádió - Infostart.hu",
    "id": "a1c26235-312e-4cd3-8963-da10ccd7c3ad",
    "language_decision": "accept_hungarian",
    "latest": "2026-12-23 13:39:00+00",
    "rss_status": "active",
    "rss_url": "https://infostart.hu/inforadio/vilagszam/rss",
    "slug": "vilagszam-inforadio-infostart-hu",
    "title": "Világszám - InfoRádió - Infostart.hu",
    "website_url": "https://infostart.hu"
  }
];
const samples=[
  {
    "episode_slug": "hogyan-mutatkozik-meg-az-igazi-hit-a-halaadasban-2e71d695",
    "published_at": "2026-12-27 09:34:31+00",
    "slug": "marosvasarhely-hit-gyulekezete",
    "title": "Hogyan mutatkozik meg az igazi hit a hálaadásban?"
  },
  {
    "episode_slug": "istentisztelet-2026-12-19-bd26962e",
    "published_at": "2026-12-26 14:00:00+00",
    "slug": "marosvasarhely-hit-gyulekezete",
    "title": "ISTENTISZTELET 2026.12.19."
  },
  {
    "episode_slug": "istentisztelet-2026-12-12-0dc4faca",
    "published_at": "2026-12-19 15:00:00+00",
    "slug": "marosvasarhely-hit-gyulekezete",
    "title": "ISTENTISZTELET 2026.12.12."
  },
  {
    "episode_slug": "ne-felj-csak-higgy-jezusban-szekely-csaba-2026-12-12-633a8329",
    "published_at": "2026-12-12 22:38:20+00",
    "slug": "marosvasarhely-hit-gyulekezete",
    "title": "Ne félj, csak higgy Jézusban | Székely Csaba | 2026.12.12."
  },
  {
    "episode_slug": "amit-minden-kutyasnak-tudnia-kell-szilveszter-elott-kulonkiadas-ed299891",
    "published_at": "2026-12-27 04:55:00+00",
    "slug": "neked-ugatok",
    "title": "amit minden KUTYÁSNAK tudnia kell SZILVESZTER előtt | #KÜLÖNKIADÁS"
  },
  {
    "episode_slug": "a-kutya-evolucios-ugrasban-van-124-699d3852",
    "published_at": "2026-12-16 05:00:00+00",
    "slug": "neked-ugatok",
    "title": "a kutya evolúciós ugrásban van | #124"
  },
  {
    "episode_slug": "a-masodik-kutya-erkezese-szakertoi-szemmel-123-ba8ff650",
    "published_at": "2026-12-02 05:01:00+00",
    "slug": "neked-ugatok",
    "title": "a MÁSODIK kutya érkezése - szakértői szemmel | #123"
  },
  {
    "episode_slug": "a-kutyazas-es-az-uzleti-elet-kapcsolata-122-23f1f1ad",
    "published_at": "2026-11-18 05:00:00+00",
    "slug": "neked-ugatok",
    "title": "A kutyázás és az üzleti élet kapcsolata | #122"
  },
  {
    "episode_slug": "ot-hont-andras-elmagyarazta-miert-kapott-500-milliot-a-cege-78c33dac",
    "published_at": "2026-05-27 09:55:17+00",
    "slug": "ot",
    "title": "ÖT ➡️ Hont András elmagyarázta, miért kapott 500 milliót a cége"
  },
  {
    "episode_slug": "ot-fordulat-a-kegyelmi-ugyben-magyar-peter-vs-sulyok-tamas-f51152dc",
    "published_at": "2026-05-20 09:50:07+00",
    "slug": "ot",
    "title": "ÖT ➡️Fordulat a kegyelmi ügyben ¦ Magyar Péter vs. Sulyok Tamás"
  },
  {
    "episode_slug": "ot-magyar-peter-a-karmelitaban-kormanyalakitas-nepunnepely-a-kossuth-teren-d5e1f418",
    "published_at": "2026-05-13 12:09:31+00",
    "slug": "ot",
    "title": "ÖT ➡️ Magyar Péter a Karmelitában ¦ Kormányalakítás ¦ Népünnepély a Kossuth téren"
  },
  {
    "episode_slug": "ot-balasy-konnyei-vita-az-interjurol-kommenthaboru-magyar-peter-es-karacsony-ger-61f5672b",
    "published_at": "2026-05-06 10:03:26+00",
    "slug": "ot",
    "title": "ÖT ➡️ BALÁSY-KÖNNYEI： vita az interjúról ¦ Kommentháború Magyar Péter és Karácsony Gergely között"
  },
  {
    "episode_slug": "podkedd-e200-koszonjuk-az-elmult-5-evet-5evetmp3",
    "published_at": "2018-05-08 19:37:00+00",
    "slug": "podkedd",
    "title": "PODKedd E200 - KÖSZÖNJÜK AZ ELMÚLT 5 ÉVET"
  },
  {
    "episode_slug": "podkedd-e195-csaladias-hangulat-gulatmp3",
    "published_at": "2018-04-17 20:15:00+00",
    "slug": "podkedd",
    "title": "PODKedd E195 - CSALÁDIAS HANGULAT"
  },
  {
    "episode_slug": "podkedd-e194-politikamentes-adas-sadasmp3",
    "published_at": "2018-04-03 20:03:00+00",
    "slug": "podkedd",
    "title": "PODKedd E194 - POLITIKAMENTES ADÁS"
  },
  {
    "episode_slug": "podkedd-e193-alex-es-a-vr-3d-nyomtatunk-twitch-drone-dronemp3",
    "published_at": "2018-03-13 21:26:00+00",
    "slug": "podkedd",
    "title": "PODKedd E193 - Alex és a VR 3D, nyomtatunk, Twitch drone"
  },
  {
    "episode_slug": "a-vilagszam-magazin-2026-december-26-i-adasa-karacsonyi-etelek-yietelek",
    "published_at": "2026-12-23 13:39:00+00",
    "slug": "vilagszam-inforadio-infostart-hu",
    "title": "A Világszám magazin 2026. december 26-i adása - Karácsonyi ételek"
  },
  {
    "episode_slug": "a-vilagszam-magazin-2026-december-19-i-adasa-bolivia-abolivia",
    "published_at": "2026-12-18 13:31:00+00",
    "slug": "vilagszam-inforadio-infostart-hu",
    "title": "A Világszám magazin 2026. december 19-i adása - Bolívia"
  },
  {
    "episode_slug": "a-vilagszam-magazin-2026-december-12-i-adasa-thaifold-thaifold",
    "published_at": "2026-12-12 09:00:00+00",
    "slug": "vilagszam-inforadio-infostart-hu",
    "title": "A Világszám magazin 2026. december 12-i adása - Thaiföld"
  },
  {
    "episode_slug": "a-vilagszam-magazin-2026-december-5-i-adasa-pozsony-apozsony",
    "published_at": "2026-12-05 09:00:00+00",
    "slug": "vilagszam-inforadio-infostart-hu",
    "title": "A Világszám magazin 2026. december 5-i adása - Pozsony"
  }
];
const episodeRows=(slug)=>samples.filter(e=>e.slug===slug).map(e=>({...e,slug:e.episode_slug,people:[],companies:[],topics:[]}));
const { categoryLabel } = mod("supabase/functions/_shared/category-labels.ts");
const esc=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function actualEntry(name,next,env) {
 const begin=pre.indexOf("async function "+name+"("), end=pre.indexOf(next,begin);
 assert.ok(begin>=0&&end>begin);
 env = { ...env, categoryLabel };
 const keys=Object.keys(env);
 return new Function(...keys,transpile(pre.slice(begin,end))+"\nreturn "+name)(...keys.map(k=>env[k]));
}
function mockDB(p,episodes) {
 const q=(table)=>{let head=false;
   const o={select(_cols,opts){head=!!opts?.head;return o},eq(){return o},is(){return o},or(){return o},in(){return o},order(){return o},limit(){return o},maybeSingle(){return Promise.resolve({data:p})},then(resolve){return Promise.resolve(head?{count:episodes.length}:{data:table==="episodes"?episodes:[]}).then(resolve)}};
   return o;
 };
 return {from:q,rpc:async()=>({data:[{year:2026,episode_count:3}]})};
}
test("five exact source identities; stale/source drift/noindex/future/placeholder rejected",()=>{
 for(const r of fixtures){
   const e=episodeRows(r.slug);
   const v=show.reviewedShowIntent(r,e,NOW);
   assert.ok(v,r.slug);assert.ok(v.title.length<=60);assert.ok(v.description.length<=160);
   assert.equal(v.latest.href,"/podcast/"+r.slug+"/"+e[0].slug);
   assert.equal(v.olderCollection,["ot","podkedd"].includes(r.slug));
   for(const changed of [{id:"x"},{slug:"x"},{title:"x"},{rss_url:"x"},{description:"x"},{language_decision:"reject"},{rss_status:"inactive"}])assert.equal(show.reviewedShowIntent({...r,...changed},e,NOW),null);
   assert.equal(show.reviewedShowIntent(r,[{slug:"future",title:"future",published_at:"2027-01-01"},{slug:"placeholder",title:"placeholder",published_at:"2026-12-26",is_prefetch_placeholder:true},{slug:"../escape",title:"bad",published_at:"2026-12-26"}],NOW).latest,null);
 }
 const maros=fixtures.find(f=>f.slug==="marosvasarhely-hit-gyulekezete");
 const v=show.reviewedShowIntent(maros,[...episodeRows(maros.slug),{slug:"fodor-old",title:"Fodor Sándor prédikációja",published_at:"2026-12-08"}],NOW);
 assert.equal(v.featured.href,"/podcast/marosvasarhely-hit-gyulekezete/fodor-old"); assert.match(v.intro,/élő közvetítéseket.*saját csatornáján/);
});
test("actual crawler buildPodcast invokes same strict overlay and links source + current indexed episode",async()=>{
 const entry=actualEntry("buildPodcast","async function buildEpisode(",{
   resolvePodcastAliasRedirect:async()=>null, isAcceptedHungarianPrerenderPodcast:p=>p.language_decision==="accept_hungarian",
   EPISODE_ALIAS_ANTIJOIN:"alias_map", ANNUAL_ARCHIVE_MIN_EPISODES:2, podcastHostNamesForPrerender:async()=>[],
   formatActiveShowTrial:()=>null, SITE:"https://podiverzum.hu",esc, firstSentence:s=>s, podcastSeoDescription:s=>s,
   reviewedShowIntent:(s,e)=>show.reviewedShowIntent(s,e,NOW),stripHtml:s=>s||"",truncate:(s,n)=>s.slice(0,n),slugify:s=>s,
   shell:x=>JSON.stringify(x),baseHeaders:{}
 });
 for(const r of fixtures){
   const data=await (await entry(mockDB({...r,category:"Society & Culture"},episodeRows(r.slug)),r.slug)).json();
   assert.match(data.bodyHtml,/Kultúra és társadalom/);
   assert.doesNotMatch(data.bodyHtml,/Society &amp; Culture/);
   const v=show.reviewedShowIntent(r,episodeRows(r.slug),NOW);
   assert.equal(data.title,v.title);assert.equal(data.description,v.description);assert.equal(data.preserveTitle,true);
   assert.ok(data.bodyHtml.includes(esc(v.intro)));assert.ok(data.bodyHtml.includes(v.latest.href));assert.ok(data.bodyHtml.includes(v.sourceUrl));assert.equal(data.jsonLd[0].description,v.description);
   const fallback=await (await entry(mockDB({...r,description:"changed"},episodeRows(r.slug)),r.slug)).json();
   assert.notEqual(fallback.title,v.title);assert.equal(fallback.preserveTitle,false);
 }
});
test("actual crawler buildToplistaHub keeps ranked order and uses truthful shared data",async()=>{
 const rows=[{slug:"one",title:"One",category:"News & Politics",snapshot_at:"2026-12-26T05:00:00Z",sources:[{source:"apple",rank:2}]},{slug:"two",title:"Two",snapshot_at:"2026-12-27T05:00:07Z",sources:[{source:"spotify",rank:1}]}];
 const entry=actualEntry("buildToplistaHub","// ---------- router ----------",{...top,SITE:"https://podiverzum.hu",esc,shell:x=>JSON.stringify(x),baseHeaders:{}});
 let args;
 const data=await (await entry({rpc:async(...a)=>{args=a;return {data:rows}}})).json();
 assert.match(data.bodyHtml,/Hírek és politika/);
 assert.doesNotMatch(data.bodyHtml,/News &amp; Politics/);
 assert.deepEqual(args,["get_trending_podcasts",{p_limit:50}]);assert.equal(data.title,top.TOPLISTA_TITLE);assert.equal(data.description,top.TOPLISTA_DESCRIPTION);
 assert.match(data.bodyHtml,/Spotify és a YouTube adatai nem hivatalos/); assert.match(data.bodyHtml,/Legutóbbi bevont mérés/);assert.match(data.bodyHtml,/2026-12-27T05:00:07.000Z/);
 assert.ok(data.bodyHtml.indexOf("1. One")<data.bodyHtml.indexOf("2. Two"));
 assert.equal(data.jsonLd[0].dateModified,"2026-12-27T05:00:07.000Z");
 assert.equal(top.latestToplistaSnapshot([{snapshot_at:"bad"}]),null);
});
test("React consumer metadata and visible content are wired to the same functions",()=>{
 transpile(react,"PodcastDetail.tsx");transpile(toplist,"ToplistaPage.tsx");transpile(pre,"prerender.ts");
 assert.match(react,/const reviewedIntent = reviewedShowIntent\(data, allEps\)/);
 assert.match(react,/const reviewedIntent = reviewedShowIntent\(p, eps\)/);
 assert.match(react,/seoTitle = reviewedIntent\?\.title/);assert.match(react,/seoDescription = reviewedIntent\?\.description/);
 assert.match(react,/reviewedIntent\?\.intro/);assert.match(react,/reviewedIntent\.latest\.href/);
 assert.match(react,/const noindex = !isAcceptedHungarian \|\| data.rss_status === "inactive"/);
 assert.match(toplist,/title: TOPLISTA_TITLE/);assert.match(toplist,/description: TOPLISTA_DESCRIPTION/);
 assert.match(toplist,/\{TOPLISTA_INTRO\}/);assert.match(toplist,/\{TOPLISTA_METHOD\}/);assert.match(toplist,/get_trending_podcasts", \{ p_limit: 50 \}/);
});
