import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('../supabase/migrations/20261227095000_promo_editorial_campaign.sql',import.meta.url),'utf8');
test('campaign admission and account gate preserve initial scope, explicit overlap only',()=>{
 for(const r of [
 /"enabled":false,"apply_enabled":false/,
 /"staging_canary_ref":null,"allow_initial_overlap":false/,
 /"verified_balance_usd":null/,
 /verified_balance_usd'\)::numeric>=190/,
 /staging_canary_ref/,
 /legacy_editorial_review_controls' AND value->>'enabled'='false'/,
 /legacy_editorial_review_jobs WHERE status NOT IN\('ingested','aborted'\)/,
 /coalesce\(primary_usd,0\)>0 OR coalesce\(second_usd,0\)>0 OR fingerprint IS NOT NULL/,
 /legacy_editorial_prior_restore_proof_v1\(p_episode\)->>'exact_current'/,
 /admitted_fingerprint/,
 /ON CONFLICT\(episode_id\) DO NOTHING/,
 /hashtextextended\('external_ai_budget',0\)/,
 /grant_id NOT IN\('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27'\)/,
 /provider LIKE 'openai%'/,
 /initial_total>5/,
 /primary_total\+p_amount>65/,
 /least\(185,g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd,g.daily_cap_usd,190-initial_total\)/,
 /least\(5,g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd,g.daily_cap_usd\)/,
 /next_reserve:=p_amount\+p_second/,
 /p_amount>j.second_reserved_usd THEN RAISE EXCEPTION 'verifier_hold_invariant'/,
 /NOT j.second_prepared/,
 /primary_over_reservation/,
 /50 hours/,
 /25 hours/,
 /2026-12-30 00:00:00\+00/,
 /primary_custom_ids text\[\]/,
 /jsonb_array_length\(p_changes\) NOT BETWEEN 1 AND 100/,
 /requeue_legacy_editorial_extension_base_v1/,
 /legacy_editorial_write_fields_preserving_state_v1/,
 /promo_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL/
 ])assert.match(sql,r);
});
test('both grants coexist but each admitted first pass fully prefunds its verifier',()=>{
 let initial=0,jobs=[];
 const next=()=>jobs.reduce((s,j)=>s+j.held,0);
 const reserveInitial=p=>{if(initial+p>5||initial+p+next()>190)return false;initial+=p;return true};
 const reserve=(p,s)=>{if(s<=0||jobs.reduce((a,j)=>a+j.primary,0)+p>65||next()+p+s>185||initial+next()+p+s>190)return null;const j={primary:p,second:s,held:p+s};jobs.push(j);return j};
 assert(reserveInitial(3));
 const a=reserve(55,120);assert(a);assert.equal(reserve(11,1),null);
 assert(reserveInitial(2));assert.equal(reserveInitial(0.01),false);
 assert.equal(reserve(5,6),null);
 const verify=(j,actual,bound)=>{if(actual>j.primary||bound>j.second)return false;j.primary=actual;j.second=bound;j.held=actual+bound;return true};
 assert(!verify(a,25,121));assert(verify(a,25,70));
 assert(reserve(30,60));assert.equal(next(),185);assert.equal(initial+next(),190);
 assert.equal(reserve(.01,1),null);
 // Only a completed/known primary spend can release held budget.
 assert(!verify(a,26,70));
});
