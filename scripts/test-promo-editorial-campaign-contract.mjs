import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('../supabase/migrations/20261227095000_promo_editorial_campaign.sql',import.meta.url),'utf8');
test('campaign admission and account gate preserve initial scope',()=>{
 for(const r of [
 /"enabled":false,"apply_enabled":false/,
/"verified_balance_usd":null/,
/verified_balance_usd'\)::numeric>=190/,
/legacy_editorial_review_controls' AND value->>'enabled'='false'/,
/legacy_editorial_review_jobs WHERE status NOT IN\('ingested','aborted'\)/,
/coalesce\(primary_usd,0\)>0 OR coalesce\(second_usd,0\)>0 OR fingerprint IS NOT NULL/,
/legacy_editorial_prior_restore_proof_v1\(p_episode\)->>'exact_current'/,
/admitted_fingerprint/,
/ON CONFLICT\(episode_id\) DO NOTHING/,
/hashtextextended\('external_ai_budget',0\)/,
/initial_total>5/,
/primary_total\+p_amount>65/,
/least\(185,g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd,g.daily_cap_usd,190-initial_total\)/,
/primary_over_reservation/,
/48 hours/,
/24 hours/,
/2026-12-30 00:00:00\+00/,
/legacy_editorial_write_fields_preserving_state_v1/,
/promo_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL/
 ])assert.match(sql,r);
});
test('conservative budget accounting simulation: exact primary and conditional secondary only',()=>{
 let initial=5,jobs=[];
 const total=()=>jobs.reduce((s,j)=>s+j.held,0);
 const reserve=(p,s=0)=>{if(jobs.reduce((a,j)=>a+j.primary,0)+p>65||total()+p+s>185||initial+total()+p+s>190)return null;const j={primary:p,held:p+s};jobs.push(j);return j};
 const primary=reserve(55);assert(primary);assert.equal(reserve(11),null);
 // settle actual first usage releases conservative excess and permits more
 // first-stage work, while preserving all settled spend in account total.
 primary.primary=25;primary.held=25;
 const verify=(j,bound)=>{if(total()+bound>185||initial+total()+bound>190)return false;j.held+=bound;return true};
 assert(verify(primary,120));assert.equal(reserve(41),null);assert(reserve(40));
 assert.equal(total(),185);assert.equal(initial+total(),190);
 assert(!verify(primary,0.01));
});
