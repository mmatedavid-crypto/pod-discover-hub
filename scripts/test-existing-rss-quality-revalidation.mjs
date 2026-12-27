import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
Object.defineProperty(globalThis,"Deno",{value:{env:{get:()=>""}},configurable:true});
globalThis.fetch=()=>{throw new Error("network prohibited")};
const { heuristicClean }=await import("../supabase/functions/_shared/episode-text-cleaner.ts");
const { decideCleanText }=await import("../supabase/functions/_shared/clean-text-validation.ts");
const { planExistingRssQuality }=await import("../supabase/functions/_shared/revalidate-existing-rss-quality.ts");
const raw="A Palkonyán működő Mokos Pincészet borairól beszélget a házigazda. A szőlőtermesztés és a pincészet története is szóba kerül. A műsorban a vendég bemutatja a helyi gyümölcsborok készítését.";
const cleaned=decideCleanText({raw,v4:heuristicClean(raw),priorCleanedText:null});
assert.equal(cleaned.action,"write");
const sha=s=>createHash("sha256").update(s).digest("hex");
const row={episode_id:"12345678-1234-1234-1234-123456789abc",raw,cleaned_text:cleaned.text,source_hash:sha("deterministic_v4::"+raw),cleaner_method:"deterministic_v4",source_type:null,quality_status:null,quality_version:null,quality_reasons:null,ai_summary_source:"description",same_description_count:1,protected:false};
const good=await planExistingRssQuality(row);
assert.equal(good.gate,"reproduced_valid_source");
assert.equal(good.item.expected_cleaned_sha256,sha(row.cleaned_text));
assert.equal(good.item.expected_raw_sha256,sha(raw));
assert.equal("cleaned_text" in good.item,false);
assert.equal("raw" in good.item,false);
assert.equal((await planExistingRssQuality({...row,source_hash:sha("deterministic_v4::rss::"+raw)})).gate,"reproduced_valid_source");
for(const bad of [{protected:true},{quality_status:"valid"},{source_type:"transcript"},{ai_summary_source:"transcript"},{cleaner_method:"deterministic_v4+chatgpt_source_review"},{same_description_count:3},{raw:raw+" Nem egyező változás."},{cleaned_text:row.cleaned_text+" Hamis állítás."},{source_hash:"invalid"},{raw:null}]){
 const result=await planExistingRssQuality({...row,...bad});
 assert.equal(result.item,null,JSON.stringify(bad));
}
const sql=readFileSync(new URL("../supabase/migrations/20261227082000_revalidate_existing_rss_quality.sql",import.meta.url),"utf8");
assert.match(sql,/FOR UPDATE NOWAIT/);
assert.match(sql,/c\.quality_status IS NOT NULL/);
assert.match(sql,/c\.source_hash IS DISTINCT FROM/);
assert.match(sql,/expected_cleaned_sha256/);
assert.match(sql,/expected_raw_sha256/);
assert.match(sql,/rolled_back_at IS NULL/);
assert.match(sql,/REVOKE ALL ON FUNCTION public\.apply_existing_rss_quality_v1\(uuid,jsonb\) FROM PUBLIC, anon, authenticated/);
for(const update of sql.matchAll(/UPDATE episode_clean_text(?: c)? SET ([\s\S]*?) WHERE/g)){assert.doesNotMatch(update[1],/cleaned_text\s*=|source_hash\s*=|cleaner_method\s*=/);}
console.log("Existing RSS quality: offline gate, protected rows, hash checks and SQL write surface passed; no API or database writes.");
