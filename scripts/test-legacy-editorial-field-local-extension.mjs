import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// Executable policy/transaction simulation, not a PostgreSQL integration test.
// The SQL static contracts below ensure the production entry points implement
// the same guards. Run the staging cases in the runbook before enabling.
const sql=readFileSync(new URL('../supabase/migrations/20261227085000_legacy_editorial_field_local_extension.sql',import.meta.url),'utf8');
const copy=structuredClone;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const seed=(state)=>({source:'description',hash:'H',state,fields:{ai_summary:'Restored summary',seo_title:'Old title',seo_description:'Old description'},entityEvidence:'automated',time:'original',active:null,admitted:true,prior:null});
const fingerprint=e=>digest([e.source,e.hash,e.state,e.fields,e.entityEvidence,e.time,e.prior]);
function apply(e,expected,updated,enabled=true){
 if(!enabled||!e.admitted||e.source!=='description'||e.entityEvidence==='human'||fingerprint(e)!==expected||e.active||e.prior?.proof===false) return 'skip';
 const before=copy(e.fields), next={...before,...updated};
 e.fields=next; e.active={before,after:copy(next),fingerprint:fingerprint(e)}; return 'ok';
}
function undoLatest(e){
 const b=e.active;
 if(!b||b.fingerprint!==fingerprint(e)) return 'skip';
 e.fields=b.before;e.active=null;return 'ok';
}
function undoOlder(e){
 if(e.active) return 'skip_newer_editorial_repair';
 if(!e.prior||e.fields.ai_summary!==e.prior.after) return 'skip';
 e.fields.ai_summary=e.prior.before;e.prior=null;return 'ok';
}
test('older automated restoration cannot undo SEO-only newer edit; LIFO works',()=>{
 const e=seed({status:'current',hash:'H'}); e.prior={before:'Truncated…',after:e.fields.ai_summary,proof:true};
 assert.equal(apply(e,fingerprint(e),{seo_title:'Fixed title'}),'ok');
 assert.equal(undoOlder(e),'skip_newer_editorial_repair');
 assert.equal(undoLatest(e),'ok');assert.equal(undoOlder(e),'ok');
 assert.equal(e.fields.ai_summary,'Truncated…');assert.equal(e.fields.seo_title,'Old title');
});
test('source mismatch, later edit and protected human stop CAS',()=>{
 let e=seed(null), h=fingerprint(e); e.hash='changed'; assert.equal(apply(e,h,{seo_title:'New'}),'skip');
 e=seed(null); e.entityEvidence='human'; assert.equal(apply(e,fingerprint(e),{seo_title:'New'}),'skip');
 e=seed(null); assert.equal(apply(e,fingerprint(e),{seo_title:'New'}),'ok');e.fields.seo_description='Later';assert.equal(undoLatest(e),'skip');
});
test('partial state stays byte-identical; absent stays absent; only selected field changes',()=>{
 for(const s of [null,{status:'stale',hash:'old',at:'old',other:{status:'current'}},{status:'awaiting_initial',hash:null}]){
  const e=seed(s),old=copy(e);assert.equal(apply(e,fingerprint(e),{seo_title:'New'}),'ok');
  assert.deepEqual(e.state,old.state);assert.equal(e.time,old.time);assert.equal(e.fields.ai_summary,old.fields.ai_summary);
  assert.equal(undoLatest(e),'ok');assert.deepEqual(e,old);
 }
});
test('explicit admission and disabled/unproven flags fail closed',()=>{
 const e=seed(null);assert.equal(apply(e,fingerprint(e),{seo_title:'New'},false),'skip');e.admitted=false;assert.equal(apply(e,fingerprint(e),{seo_title:'New'}),'skip');
 e.admitted=true;e.prior={proof:false};assert.equal(apply(e,fingerprint(e),{seo_title:'New'}),'skip');
});
test('migration safety contracts on exported RPCs',()=>{
 for(const re of [
 /"enabled":false,"apply_enabled":false/, /"allow_partial_states":false,"allow_prior_automated_restore":false/,
 /source_fingerprint=x->>'fingerprint'/, /source_fingerprint=i.fingerprint/, /primary_usd,0\)=0/, /second_usd,0\)=0/,
 /fingerprint IS NULL/, /existing_jobs_open/, /b.tier IS DISTINCT FROM 'hash_verified'/,
 /seo_legacy_trim_280_v2\(b.after_summary\)/, /source_changed|field_local_cas_lost/,
 /manual\|human\|editorial/, /CASE WHEN state_present THEN h ELSE NULL END/,
 /seo_status=d.seo_status,seo_hash=d.seo_hash,seo_at=d.seo_at/, /after_present IS DISTINCT FROM state_present/,
 /field_local_unexpected_episode_change/, /field_local_search_trigger_mismatch/, /live->>'fingerprint' IS DISTINCT FROM b.after_fingerprint/,
 /skip_newer_editorial_repair/, /REVOKE ALL ON FUNCTION public.undo_ai_summary_restore_unstacked_v1\(uuid\).*service_role/
 ]) assert.match(sql,re);
});
