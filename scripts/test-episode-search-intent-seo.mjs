import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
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
test("three narrowly scoped precise SERP-length titles/descriptions; no false relationship claim or placeholders",()=>{
 assert.equal(EPISODE_INTENT_TRIALS.length,3);
 assert.equal(new Set(EPISODE_INTENT_TRIALS.map(x=>x.id)).size,3);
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
