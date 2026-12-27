import assert from 'node:assert/strict';
import {MODELS,buildRequest} from './legacy-classification-review.mjs';
import {makeManifest} from './classification-person-review-manifest.mjs';
import {accountBoth,settlementArgs} from './classification-person-review-account.mjs';
import {prepareRoleCorrections} from './classification-person-review-role-proposals.mjs';
const pricing={verified:true,source:'fake pricing fixture',rates:{primary:{input:1,cached_input:0.5,output:2},independent:{input:2,cached_input:1,output:3}}};
const guard=Object.fromEntries(['mention_hash','person_hash','source_hash','disposition_hash','pair_hash'].map(k=>[k,'a'.repeat(32)]));
const c={id:'c1',kind:'person',name:'Teszt Elek',role:'subject',protected:false,expected_old:{mention_type:'subject',db_guard:guard}};
const row={episode_id:'episode1',title:'Vendég: Teszt Elek, orvoskutató',rss_description:'Vendég: Teszt Elek, orvoskutató',candidates:[c]};
const {manifest:m}=makeManifest([row],{maxUsd:1,pricing});
const review={decisions:[{id:'c1',verdict:'change_role',role:'guest',evidence_field:'rss',quote:row.rss_description,reason:'explicit'}]};
function fixture(pass,analysis=review) {
 const remote={id:'batch_'+pass,status:'completed',endpoint:'/v1/responses',metadata:{ref:m.ref,pass,payload_hash:m[pass+'_sha256']},output_file_id:'file-'+pass,error_file_id:null,request_counts:{total:1,completed:1,failed:0}};
 const line={custom_id:buildRequest(m.packets[0],pass).custom_id,response:{status_code:200,body:{status:'completed',model:MODELS[pass],usage:{input_tokens:100,output_tokens:50,total_tokens:150,input_tokens_details:{cached_tokens:20}},output:[{content:[{type:'output_text',text:JSON.stringify(analysis)}]}]}}};
 return {remote,files:{output_id:remote.output_file_id,error_id:null,output:JSON.stringify(line),error:''}};
}
const a=fixture('primary'),b=fixture('independent');
const accounted=accountBoth(m,a.remote,a.files,b.remote,b.files,pricing);
assert.equal(accounted.complete,true);assert.ok(Math.abs(accounted.known_usd-0.00052)<1e-8);
assert.equal(settlementArgs(accounted,'token')._complete,true);
let x=prepareRoleCorrections(m,accounted,[row]);assert.equal(x.proposals.length,1);assert.equal(x.proposals[0].approved,false);
assert.equal(prepareRoleCorrections(m,accounted,[{...row,rss_description:'changed source'}]).proposals.length,0);
const missing=accountBoth(m,a.remote,{...a.files,output:''},b.remote,b.files,pricing);assert.equal(missing.complete,false);assert.equal(missing.primary.unknown,1);
assert.throws(()=>prepareRoleCorrections(m,missing,[row]),/complete/);
const duplicate={...a.files,output:a.files.output+'\n'+a.files.output};assert.throws(()=>accountBoth(m,a.remote,duplicate,b.remote,b.files,pricing),/duplicate/);
const missingPrice=accountBoth(m,a.remote,a.files,b.remote,b.files,{...pricing,verified:false});assert.equal(missingPrice.complete,false);assert.equal(missingPrice.known_usd,0);
const uncertain=fixture('independent',{decisions:[{...review.decisions[0],verdict:'uncertain'}]});assert.equal(prepareRoleCorrections(m,accountBoth(m,a.remote,a.files,uncertain.remote,uncertain.files,pricing),[row]).proposals.length,0);
const wrong={decisions:[{...review.decisions[0],verdict:'wrong_link',role:'unknown'}]};const wa=fixture('primary',wrong),wb=fixture('independent',wrong);assert.equal(prepareRoleCorrections(m,accountBoth(m,wa.remote,wa.files,wb.remote,wb.files,pricing),[row]).proposals.length,0);
console.log('PASS accounting totals/cached tokens, duplicate/missing files, unknown prices, role proposal, stale evidence, no negative apply');
