// Offline, read-only second screening of persisted Wave2 proposals. A candidate
// is NOT independently validated or approved to publish; no database/transport here.
import {validProposal,type Snapshot} from "./rss-wave2-review.ts";
import {checkEpisodeMetadata,checkEpisodeSummary,type SummaryFacts} from "./episode-summary-guard.ts";
export const VALIDATOR_VERSION="rss-wave2-extractive-screen-v1";
export type Field="ai_summary"|"seo_title"|"seo_description"|"person"|"organization"|"topic"|"category";
export type ScreenState="rejected"|"protected"|"stale"|"review_required"|"canary_candidate"|"unchanged";
type Correction={field:Field;action:string;old_value:string;replacement:string;evidence_field:"title"|"description";evidence:string;evidence_2?:string;evidence_3?:string;reason:string};
export type Protection={
 id:string;fingerprint:string; complete:boolean; public_identity_verified:boolean;
 protected_fields:Field[]; active_writer:boolean; observed_at:string;
 // True iff all active source-backed public presentation overlays and manually
 // edited original fields have been checked, not just stored DB SEO fields.
 overlays_checked:boolean; writable_fields:Field[];
};
export type ReviewRow={lane:"episode"|"show";target_id:string;status:string;snapshot:Snapshot;
 result:unknown;current_snapshot:Snapshot|null;protection:Protection|null};
export type FieldScreen={field:Field;state:ScreenState;reason:string;before:unknown;replacement:string;
 evidence:{field:string;quote:string;extra:string[]};action:string};
export type RowScreen={id:string;lane:string;fingerprint:string|null;validator:string;source_status:string;fields:FieldScreen[]};
const FIELDS=new Set<Field>(["ai_summary","seo_title","seo_description","person","organization","topic","category"]);
const scalar=new Set<Field>(["ai_summary","seo_title","seo_description","category"]);
const canonical=(x:unknown):string=>{
 if(Array.isArray(x))return "["+x.map(canonical).join(",")+"]";
 if(x&&typeof x==="object")return "{"+Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+":"+canonical(v)).join(",")+"}";
 return JSON.stringify(x)??"undefined";
};
const norm=(s:string)=>s.normalize("NFC").trim().replace(/\s+/gu," ");
const lower=(s:string)=>norm(s).toLocaleLowerCase("hu-HU");
const isWord=(s:string)=>/[\p{L}\p{N}]/u.test(s);
function wholeOccurrences(text:string,quote:string):number[]{
 const out:number[]=[];if(!quote)return out;let from=0;
 for(;;){const i=text.indexOf(quote,from);if(i<0)break;
  const before=text.slice(0,i).at(-1)||"",after=text.slice(i+quote.length,i+quote.length+1);
  if(!(isWord(before)&&isWord(quote[0]))&&!(isWord(after)&&isWord(quote.at(-1)||"")))out.push(i);
  from=i+Math.max(1,quote.length);
 }
 return out;
}
// Exact contiguous source sentence(s), not a selective quote that can lose a
// question, denial, attribution or condition. Conservative on abbreviations.
export function isWholeSourceSentence(source:string,excerpt:string):boolean{
 if(!/[.!?]$/u.test(excerpt.trim()))return false;
 return wholeOccurrences(source,excerpt).some(i=>{
  const prefix=source.slice(0,i).trimEnd();
  const suffix=source.slice(i+excerpt.length);
  return (!prefix||/[.!?]$/u.test(prefix))&&(!suffix||/^\s/u.test(suffix));
 });
}
const pureGeneric=/^(?:(?:🎧\s*▶️?\s*)?hallgasd (?:meg|ingyen)(?: a (?:podcastot|műsort|teljes adást|epizódot))?(?: a podiverzumon)?[.!]?|nincs (?:elérhető |elegendő |további )?(?:leírás|információ)[.!]?|nem áll rendelkezésre (?:leírás|információ)[.!]?|podcast epizód[.!]?)$/iu;
const visiblyBad=/(?:<[^>]*>|https?:\/\/|www\.|[\u0000-\u0008\u000b\u000c\u000e-\u001f]|🎧|▶️?|hallgasd meg|hallgasd ingyen|iratkozz fel|kövess minket|kuponkód|kedvezménykód|regisztrálj|tarts velünk|ignore previous|system prompt|hagyd figyelmen kívül az utasítás)/iu;
// Even a verbatim source claim may need attribution and independent review.
const anaphoric=/(?:^|^„)[\s]*(?:ő|szerinte|ez|ezt|azt|ennek|ezért|emiatt|ilyenkor|akkor|a fentiek|a korábbiak)(?:$|[^\p{L}])/iu;
const highRiskClaim=/(?:gyógyít|daganat|rákbeteg|gyógyszer|diagnózis|betegség|kezelés|befektet|garantált|hozam|csalás|bűnös|bűncselekmény|korrupció|áldozat|jogsértés)/iu;
const clipped=/[.…]…$|…$|\.\.\.$/u;
const roles=/(?:^|[^\p{L}])(?:műsorvezető|vendég|interjúalany|kutató|orvos|pszichiáter|pszichológus|újságíró|elnök|miniszter|színész|rendező|zenész|énekes|költő|író|szerző|ügyvéd|jogász|professzor|alapító|igazgató|vezérigazgató|edző|szakértő|politológus|közgazdász)(?=$|[^\p{L}])/giu;
const orgCue=/(?:Kft\.|Zrt\.|Nyrt\.|Bt\.|Rt\.|egyesület|alapítvány|intézet|vállalat|társaság|szervezet|cég)/iu;
const roleWords=(s:string)=>new Set([...s.matchAll(roles)].map(m=>lower(m[0]).replace(/^[^\p{L}]+/u,"")));
const entityName=(c:Correction)=>c.action==="add"?c.replacement:c.old_value;
const beforeFor=(s:Snapshot,c:Correction)=>scalar.has(c.field)?(s.current[c.field]??null):s.current[c.field==="person"?"people":c.field==="organization"?"companies":"topics"]??null;
const screen=(s:Snapshot,c:Correction,state:ScreenState,reason:string):FieldScreen=>({
 field:c.field,state,reason,before:beforeFor(s,c),replacement:c.replacement,action:c.action,
 evidence:{field:c.evidence_field,quote:c.evidence,extra:[c.evidence_2??"",c.evidence_3??""].filter(Boolean)},
});
function goodProtection(p:Protection|null,s:Snapshot,now:number):boolean{
 return !!p&&p.id===s.id&&p.fingerprint===s.fingerprint&&p.complete===true&&p.public_identity_verified===true&&p.overlays_checked===true&&p.active_writer===false&&
 Array.isArray(p.protected_fields)&&p.protected_fields.every(f=>FIELDS.has(f))&&Array.isArray(p.writable_fields)&&p.writable_fields.every(f=>FIELDS.has(f))&&
 Number.isFinite(Date.parse(p.observed_at))&&Date.parse(p.observed_at)<=now&&now-Date.parse(p.observed_at)<=24*3600*1000;
}
function originalReplaceable(s:Snapshot,c:Correction):boolean{
 const prior=s.current[c.field];
 if(prior===null||prior===undefined)return true;
 if(typeof prior!=="string")return false;
 if(!prior.trim()||pureGeneric.test(prior.trim()))return true;
 // An SEO description identical to the exact title adds no information.
 return c.field==="seo_description"&&norm(prior)===norm(s.source.title);
}
function entityScreen(s:Snapshot,c:Correction):FieldScreen{
 const name=entityName(c);
 if(c.field==="person"||c.field==="organization"){
  if(!wholeOccurrences(c.evidence,name).length)return screen(s,c,"rejected","name_not_exact_whole_word_in_evidence");
  const inReason=roleWords(c.reason),inEvidence=roleWords(c.evidence);
  if([...inReason].some(x=>!inEvidence.has(x)))return screen(s,c,"rejected","role_in_reason_not_in_evidence");
  if(c.action==="reclassify"){
   if(c.replacement==="organization"&&!orgCue.test(c.evidence))return screen(s,c,"review_required","organization_type_not_explicit");
   if(c.replacement==="person"&&inEvidence.size===0)return screen(s,c,"review_required","person_type_not_explicit");
  }
  // An exact name plus a role elsewhere in a sentence does NOT establish
  // which person the role belongs to, or identity/guest/host/canonical linkage.
  return screen(s,c,"review_required","canonical_identity_and_local_role_verification");
 }
 return screen(s,c,"review_required","topic_aboutness_and_taxonomy_verification");
}
function contentScreen(s:Snapshot,c:Correction):FieldScreen{
 const replacement=c.replacement;
 if(visiblyBad.test(replacement)||clipped.test(replacement))return screen(s,c,"rejected","non_editorial_markup_cta_or_fragment");
 if(typeof s.current[c.field]==="string"&&norm(String(s.current[c.field]))===norm(replacement))return screen(s,c,"unchanged","normalized_no_change");
 const facts:SummaryFacts={title:s.source.title,description:s.source.description,transcript:"",show:""};
 const replacementRoles=roleWords(replacement),evidenceRoles=roleWords(s.source.title+" "+c.evidence);
 if([...replacementRoles].some(role=>!evidenceRoles.has(role)))return screen(s,c,"rejected","unsupported_role_detail");
 // Require exact evidence with whole-word boundaries before the content guard.
 if(!wholeOccurrences(s.source[c.evidence_field],c.evidence).length)return screen(s,c,"rejected","partial_word_evidence");
 if(c.field==="ai_summary"){
  if(c.evidence_field!=="description")return screen(s,c,"review_required","title_only_summary_evidence");
  const verdict=checkEpisodeSummary(facts,replacement,[c.evidence]);
  if(verdict.decision==="reject")return screen(s,c,"rejected",verdict.reason);
  if(verdict.decision==="review")return screen(s,c,"review_required",verdict.reason);
 } else if(!checkEpisodeMetadata(facts,replacement))return screen(s,c,"rejected","metadata_source_guard");
 // Automatic candidates only mechanically safe: fill a missing/pure template
 // field, not erase an existing meaningful statement because an RSS omits it.
 if(highRiskClaim.test(replacement))return screen(s,c,"review_required","high_stakes_claim_requires_attribution_review");
 if(!originalReplaceable(s,c))return screen(s,c,"review_required","meaningful_current_field_requires_independent_review");
 if(c.field==="seo_title"&&replacement===s.source.title)return screen(s,c,"canary_candidate","exact_publisher_title_for_blank_or_template");
 // Summary/description must be the exact full source sentence, and its own
 // supporting excerpt the same. No novel paraphrase/role/number inference.
 if((c.field==="seo_description"||c.field==="ai_summary")&&c.evidence_field==="description"&&replacement===c.evidence&&isWholeSourceSentence(s.source.description,replacement)){
  if(anaphoric.test(replacement)||replacement.length<45||(replacement.match(/[\p{L}\p{N}]+/gu)||[]).length<5)
   return screen(s,c,"review_required","extractive_sentence_needs_context");
  return screen(s,c,"canary_candidate","exact_complete_rss_sentence_for_blank_or_template");
 }
 return screen(s,c,"review_required","non_extractive_replacement");
}
export function screenWave2Row(row:ReviewRow,now=Date.now()):RowScreen{
 const s=row?.snapshot;
 const output:RowScreen={id:row?.target_id??"",lane:row?.lane??"",fingerprint:s?.fingerprint??null,validator:VALIDATOR_VERSION,source_status:"unreviewed",fields:[]};
 if(row?.status!=="proposed"){output.source_status=String(row?.status??"invalid");return output}
 if(!s||s.id!==row.target_id||s.lane!==row.lane||!/^[a-f0-9]{64}$/.test(s.fingerprint)||!s.source||typeof s.source.title!=="string"||typeof s.source.description!=="string"||!s.current){
  output.source_status="invalid_snapshot";return output;
 }
 if(!row.current_snapshot||canonical(s)!==canonical(row.current_snapshot)){
  output.source_status="stale";return output;
 }
 if(!validProposal(s,row.result)||(row.result as {decision?:unknown}).decision!=="review_needed"){output.source_status="invalid_proposal";return output;}
 const corrections=(row.result as {corrections:Correction[]}).corrections;
 const protectionOK=goodProtection(row.protection,s,now);
 output.source_status=protectionOK?"current_proposal_screened":"protection_unverified";
 const scalarCounts=new Map<Field,number>();
 const entityCounts=new Map<string,number>();
 for(const c of corrections){
  if(scalar.has(c.field))scalarCounts.set(c.field,(scalarCounts.get(c.field)??0)+1);
  else {const key=lower(entityName(c));entityCounts.set(key,(entityCounts.get(key)??0)+1)}
 }
 for(const c of corrections){
  if(!protectionOK||row.protection!.protected_fields.includes(c.field)||!row.protection!.writable_fields.includes(c.field)){
   output.fields.push(screen(s,c,"protected","current_public_field_or_overlay_not_cleared"));continue;
  }
  if((scalarCounts.get(c.field)??0)>1||(!scalar.has(c.field)&&(entityCounts.get(lower(entityName(c)))??0)>1)){
   output.fields.push(screen(s,c,"review_required","conflicting_or_duplicate_target_proposals"));continue;
  }
  if(!wholeOccurrences(s.source[c.evidence_field],c.evidence).length){
   output.fields.push(screen(s,c,"rejected","partial_word_evidence"));continue;
  }
  if(s.lane==="show"){
   output.fields.push(screen(s,c,"review_required","show_category_three_source_evidence_requires_taxonomy_review"));continue;
  }
  output.fields.push(scalar.has(c.field)?contentScreen(s,c):entityScreen(s,c));
 }
 return output;
}
export function summarizeScreens(rows:RowScreen[]){
 const rowStates:Record<string,number>=Object.create(null),fieldStates:Record<string,Record<string,number>>=Object.create(null);
 let candidateRows=0,candidateFields=0,proposedRows=0;
 for(const r of rows){
  rowStates[r.source_status]=(rowStates[r.source_status]??0)+1;
  if(r.source_status==="current_proposal_screened"||r.source_status==="protection_unverified")proposedRows++;
  if(r.fields.some(x=>x.state==="canary_candidate"))candidateRows++;
  for(const f of r.fields){const acc=fieldStates[f.field]??={};acc[f.state]=(acc[f.state]??0)+1;if(f.state==="canary_candidate")candidateFields++}
 }
 return {rows:rows.length,row_states:rowStates,field_states:fieldStates,screened_proposed_rows:proposedRows,
  canary_candidate_rows:candidateRows,canary_candidate_fields:candidateFields,independently_validated:0,approved:0,applied:0};
}
