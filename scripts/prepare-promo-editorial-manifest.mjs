// Prepare private admission payloads; never calls provider/database.
// Usage: node scripts/prepare-promo-editorial-manifest.mjs GSC.ndjson RSS-revalidation.ndjson broad-prefilter.ndjson > private-manifest.ndjson
// All three inputs originate from read-only exact canonical joins. Actual
// admission repeats source eligibility and stores exact current fingerprint.
import {readFileSync} from 'node:fs';
const [gsc,rss,broad]=process.argv.slice(2);
if(!gsc||!rss||!broad)throw Error('three private NDJSON exports required');
const rows=path=>readFileSync(path,'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const seen=new Set();
function group(items,priority){
 const ids=[];
 for(const x of items){const id=x.episode_id;if(!uuid.test(id||''))throw Error('invalid episode id');if(seen.has(id))continue;seen.add(id);ids.push(id);}
 // 50-call chunks fit edge timeout under realistic source-read latency;
 // action has an upper bound 250 if measured latency allows it.
 for(let at=0;at<ids.length;at+=50) console.log(JSON.stringify({action:'promo_editorial_admit',priority,episode_ids:ids.slice(at,at+50)}));
}
group(rows(gsc).filter(x=>x.ai_summary_source==='description'&&['valid','valid_short'].includes(x.quality_status)&&String(x.cleaner_method).startsWith('deterministic_v4')&&x.seo_status==='current'&&x.clean_hash&&x.clean_hash===x.seo_hash).sort((a,b)=>Number(b.impressions)-Number(a.impressions)||a.episode_id.localeCompare(b.episode_id)),1);
group(rows(rss).filter(x=>x.gate==='reproduced_valid_source'),2);
// Broad export fields: episode_id, summary_source, quality_status,
// cleaner_method, seo_status, score (defect/traffic priority computed
// deterministically in the read-only export). Never pass arbitrary non-eligible IDs.
group(rows(broad).filter(x=>x.summary_source==='description'&&['valid','valid_short'].includes(x.quality_status)&&String(x.cleaner_method).startsWith('deterministic_v4')&&['current','awaiting_initial','stale','no_state'].includes(x.seo_status)).sort((a,b)=>Number(b.score||0)-Number(a.score||0)||a.episode_id.localeCompare(b.episode_id)),3);
