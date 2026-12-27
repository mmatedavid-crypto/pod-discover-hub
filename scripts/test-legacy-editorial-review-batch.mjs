import assert from 'node:assert/strict';
import {buildLegacyReviewRequest,validateLegacyReview,buildIndependentReviewRequest,validateIndependentReview,estimatedMaximumBatchCost} from '../supabase/functions/_shared/legacy-editorial-review-batch.ts';
const x={episode_id:'12345678-1234-1234-1234-123456789abc',fingerprint:'a'.repeat(64),clean_hash:'c'.repeat(64),summary_source:'description',protected_reason:null,source_complete:true,
 facts:{title:'Pincelesen',show:'Szellem a palackból',description:'A Mokos Pincészet Palkonyán található. A borok és a gyümölcsborok kerülnek szóba.',transcript:''},
 fields:{ai_summary:'A Mokos Pincészet Villányban található.',seo_title:'Pincelesen',seo_description:'A Mokos Pincészet Villányban található.'},signals:['year_outside_rss_title_date']};
const keep={action:'keep',old_excerpt:null,replacement:null,evidence:[],reason:''};
const replace={action:'replace',old_excerpt:'Villányban található',replacement:'A Mokos Pincészet Palkonyán található.',evidence:[{field:'description',quote:'A Mokos Pincészet Palkonyán található.'}],reason:'Helyszín'};
const raw={ai_summary:replace,seo_title:keep,seo_description:replace};
const out=validateLegacyReview(x,raw);
assert.equal(out.proposals.length,2);
assert.equal(out.status,'needs_independent_review');
assert.equal(buildLegacyReviewRequest(x).body.model,'gpt-6-luna');
assert.equal(buildLegacyReviewRequest(x).body.store,false);
assert(estimatedMaximumBatchCost(buildLegacyReviewRequest(x))>0);
assert.throws(()=>buildLegacyReviewRequest({...x,summary_source:null}),/protected/);
assert.throws(()=>buildLegacyReviewRequest({...x,protected_reason:'manual'}),/protected/);
assert.throws(()=>buildLegacyReviewRequest({...x,source_complete:false}),/incomplete/);
assert.throws(()=>buildLegacyReviewRequest({...x,facts:{...x.facts,description:''}}),/no_episode_content/);
assert.throws(()=>buildLegacyReviewRequest({...x,facts:{...x.facts,description:'a'.repeat(50000)}}),/source_package/);
assert.equal(validateLegacyReview(x,{...raw,ai_summary:{...replace,evidence:[{field:'show',quote:x.facts.show}]}}).proposals.length,1);
assert.equal(validateLegacyReview(x,{...raw,ai_summary:{...replace,old_excerpt:'Nem létező mondat'}}).proposals.length,1);
assert.equal(validateLegacyReview(x,{...raw,ai_summary:{...replace,replacement:'A Mokos Pincészet Londonban található.'}}).proposals.length,1);
assert.equal(validateLegacyReview(x,{...raw,ai_summary:{...replace,action:'omit',replacement:null}}).proposals.length,1);
const repeated={...x,fields:{...x.fields,ai_summary:x.facts.title}};
const omit={action:'omit',old_excerpt:x.facts.title,replacement:null,evidence:[{field:'title',quote:x.facts.title}],reason:'címismétlés'};
const omitted=validateLegacyReview(repeated,{ai_summary:omit,seo_title:keep,seo_description:keep});
assert.equal(omitted.proposals.length,1);
const independent=buildIndependentReviewRequest(x,out.proposals);
assert.equal(independent.body.model,'gpt-6.1-terra');
assert.throws(()=>buildIndependentReviewRequest(x,[]));
assert.throws(()=>buildIndependentReviewRequest(x,[{...out.proposals[0],replacement:'Párizsban található.'}]));
const verdict=validateIndependentReview(x,out.proposals,{decisions:[
{field:'ai_summary',accept:true,evidence:replace.evidence,reason:'igen'},
{field:'seo_description',accept:false,evidence:[],reason:'nem'}
]});
assert.equal(verdict[0].status,'reviewed_suggestion');
assert.equal(verdict[0].apply,false);
assert.equal(verdict[1].status,'not_accepted');
assert.equal(validateIndependentReview(x,out.proposals,{decisions:[
{field:'ai_summary',accept:true,evidence:[{field:'description',quote:'Nem létező bizonyíték.'}]},
{field:'seo_description',accept:false,evidence:[]}
]})[0].status,'not_accepted');
assert.throws(()=>validateIndependentReview(x,out.proposals,{decisions:[{field:'ai_summary',accept:true}]}));
assert.equal(validateIndependentReview(repeated,omitted.proposals,{decisions:[{field:'ai_summary',accept:true,evidence:omit.evidence}]})[0].requires_display_check,true);
console.log('Legacy review request/validation: all assertions passed; no network, DB or model calls.');
