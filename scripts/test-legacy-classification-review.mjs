import assert from 'node:assert/strict';
import {packet,buildRequest,estimateBoth,validate,reconcile,healthHealingContext} from './legacy-classification-review.mjs';
const src={episode_id:'ep-1',title:'Beszélgetés a megújulásról',rss_description:'Műsorvezető: Harasztovics Arnold. Vendég: Mijo Barada. A lelki gyógyulás, a megtérés és a keresztény hit témája.',ai_summary:'Mijo Barada saját magával beszélget.',seo_title:'2024',candidates:[
{id:'p1',kind:'person',name:'Mijo Barada',role:'host',protected:false,expected_old:{role:'host',source:'legacy'}},
{id:'t1',kind:'topic',name:'Egészség',role:'unknown',protected:false,expected_old:{source:'title_match',confidence:0.6}},
{id:'x',kind:'person',name:'Kézi rekord',role:'guest',protected:true,expected_old:{role:'guest'}},
]};
const p=packet(src);
assert.equal(p.status,'review_only');assert.equal(p.candidates.length,2);
assert.equal(p.excluded.length,1);assert.equal(p.source.verified_clean,'');assert(!JSON.stringify(p).includes('saját magával'));
assert.notEqual(buildRequest(p,'primary').custom_id,buildRequest(p,'independent').custom_id);
assert.equal(buildRequest(p,'primary').body.store,false);assert(estimateBoth(p)>0);
const result={decisions:[{id:'p1',verdict:'change_role',role:'guest',evidence_field:'rss',quote:'Vendég: Mijo Barada.',reason:'A kiadó szerint vendég.'},{id:'t1',verdict:'wrong_link',role:'unknown',evidence_field:'rss',quote:'A lelki gyógyulás, a megtérés és a keresztény hit témája.',reason:'Lelki, nem automatikusan klinikai.'}]};
assert.equal(validate(p,result)[0].status,'reviewed_suggestion');assert.equal(validate(p,result)[1].apply,false);
const r=reconcile(p,result,result,packet(src));assert.equal(r.items[0].status,'corroborated_change_proposal');assert.equal(r.apply,false);
const contrad={decisions:[{...result.decisions[0],verdict:'keep'},result.decisions[1]]};
assert.equal(reconcile(p,result,contrad,p).items[0].status,'needs_source_review');
assert.equal(reconcile(p,result,result,packet({...src,rss_description:'Más forrás'})).status,'stale_skip');
assert.equal(reconcile(p,result,result,packet({...src,candidates:src.candidates.map(c=>c.id==='p1'?{...c,expected_old:{role:'guest'}}:c)})).status,'stale_skip');
assert.equal(validate(p,{decisions:[{...result.decisions[0],quote:'Mijo Barada saját magával beszélget.'},result.decisions[1]]})[0].status,'uncertain');
assert.equal(validate(p,{decisions:[{...result.decisions[0],quote:'Műsorvezető: Harasztovics Arnold.'},result.decisions[1]]})[0].status,'uncertain');
assert.equal(validate(p,{decisions:[result.decisions[0],result.decisions[0],result.decisions[1]]})[0].status,'uncertain');
assert.equal(validate(p,{decisions:[{...result.decisions[0],id:'unknown'},result.decisions[1]]})[0].status,'uncertain');
assert.equal(packet({...src,title:'',rss_description:'',ai_summary:'Van egy jó összefoglaló.'}).status,'blocked_missing_publisher_evidence');
assert.equal(packet({...src,clean_usable:true,clean_hash:'a'.repeat(64),actual_clean_hash:'b'.repeat(64),clean_text:'Ellenőrizetlen',cleaner_method:'deterministic_v4',clean_source_type:'rss',clean_quality_status:'valid'}).source.verified_clean,'');
assert.equal(packet({...src,clean_usable:true,clean_hash:'a'.repeat(64),actual_clean_hash:'a'.repeat(64),clean_text:'Hiteles RSS-tisztítás',cleaner_method:'deterministic_v4',clean_source_type:'rss',clean_quality_status:'valid'}).source.verified_clean,'Hiteles RSS-tisztítás');
assert.equal(healthHealingContext(src.title,src.rss_description),'spiritual_review');assert.equal(healthHealingContext('Gyógyulás a műtét után','Kórházi rehabilitáció'),'clinical_context');assert.equal(healthHealingContext('Lelki gyógyulás','A betegségek és gyógyszerek'),'mixed_review');
assert.equal(healthHealingContext('Gyógyulás',''),'uncertain');
assert.throws(()=>packet({...src,candidates:Array(9).fill(src.candidates[0])}));
assert.throws(()=>estimateBoth(p,{primary:{input:0,output:0}}));
console.log('Classification review: all source, scope, duplicate, disagreement, health context, CAS and cost checks passed; example max both passes USD',estimateBoth(p).toFixed(6));
