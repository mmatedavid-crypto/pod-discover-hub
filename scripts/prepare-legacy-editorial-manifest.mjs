import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
// Offline: do not copy private IDs into GitHub. Run only on the owner-approved
// 861-row hash-only candidate file. Output JSON for the service-role seed RPC
// into an untracked private file. Never obtains keys or calls the backend.
const path=process.argv[2];if(!path) throw Error('usage: node scripts/prepare-legacy-editorial-manifest.mjs private-review-candidates.ndjson');
const raw=fs.readFileSync(path,'utf8');
const x=raw.trim().split('\n').map(JSON.parse);
assert(x.length>0&&x.length<=861&&new Set(x.map(r=>r.episode_id)).size===x.length,'bounded unique cohort');
assert(x.every(r=>r.gate==='review_only'&&['description','transcript'].includes(r.ai_summary_source)),'only AI-labeled review candidates');
const priorities=new Map();
if(process.argv[3]){
 const priorityText=fs.readFileSync(process.argv[3],'utf8').trim();
 const records=priorityText.startsWith('[')?JSON.parse(priorityText):priorityText.split('\n').filter(Boolean).map(JSON.parse);
 assert(Array.isArray(records),'optional private GSC priority array');
 for(const row of records) if(typeof row.episode_id==='string'&&Number.isFinite(row.impressions)&&row.impressions>=0) priorities.set(row.episode_id,row.impressions);
}
x.sort((a,b)=>Number(b.approved_clean)-Number(a.approved_clean)||Number(Boolean(b.clean_hash))-Number(Boolean(a.clean_hash))||(priorities.get(b.episode_id)||0)-(priorities.get(a.episode_id)||0)||a.episode_id.localeCompare(b.episode_id));
const rows=x.map((r,i)=>({episode_id:r.episode_id,ordinal:i+1,expected_clean_hash:r.clean_hash??null,expected_summary_source:r.ai_summary_source,
 signals:[...(r.unsupported_year_literals||[]).map(y=>'unsupported_year:'+y),...['guest_title_no_person_signal','exact_rss_repeat','exact_title_repeat'].filter(k=>r[k]===true)]}));
console.error('cohort:',rows.length,'manifest source sha256:',createHash('sha256').update(raw).digest('hex'));
console.log(JSON.stringify(rows));
