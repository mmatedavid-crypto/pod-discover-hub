// Pure review-only salvage. The existing validator remains authoritative.
import { diagnoseValidationOutput, parseOutput, validProposal, type Snapshot } from "./rss-wave2-review.ts";
export const RECOVERY_JOB="4c976af4-13d9-492c-a6f3-a1915bffffd5";
export const RECOVERY_BATCH="batch_6b32de5c68bc8190921fba795cc6a74b";
export const RECOVERY_ORG="org-XiCu9aHgxyjN0Ei1gW1Tdpt2";
export const RECOVERY_DIAGNOSTIC="actual_scheduler_diag_http200_req196498";
const required=["action","evidence","evidence_2","evidence_3","evidence_field","field","old_value","reason","replacement"];
export type RecoveryCandidate={target_id:string;fingerprint:string;candidate_index:number;response_sha256:string;correction:Record<string,string>};
const exactShape=(c:any):c is Record<string,string>=>!!c&&typeof c==="object"&&!Array.isArray(c)&&Object.keys(c).sort().join("|")===required.join("|")&&required.every(k=>typeof c[k]==="string");
export function inspectRejectedRow(s:Snapshot,body:any,responseSha:string){
 // A previously invalid row must still fail the genuine whole-output parser.
 if(!/^[a-f0-9]{64}$/.test(responseSha)||body?.status!=="completed"||parseOutput(s,body)!==null)return null;
 const diag=diagnoseValidationOutput(s,body);
 if(diag.accepted||diag.corrections_truncated||!Array.isArray(body.output))return null;
 const parts=body.output.filter((o:any)=>o.type==="message").flatMap((o:any)=>o.content??[]);
 if(parts.some((p:any)=>p?.type==="refusal")||parts.some((p:any)=>p?.type==="output_text"&&typeof p.text!=="string"))return null;
 const raw=parts.filter((p:any)=>p.type==="output_text").map((p:any)=>p.text).join("");
 if(!raw||new TextEncoder().encode(raw).length>16000)return null;
 let x:any;try{x=JSON.parse(raw);}catch{return null;}
 if(x?.decision!=="review_needed"||!Array.isArray(x.corrections)||x.corrections.length<1||x.corrections.length>4)return null;
 const candidates:RecoveryCandidate[]=[];let shapeHeld=0;
 for(const [index,c] of x.corrections.entries()){
  // One correction, exact original snapshot, exact existing validator; no edit.
  if(!validProposal(s,{decision:"review_needed",corrections:[c]}))continue;
  if(!exactShape(c)){shapeHeld++;continue;}
  candidates.push({target_id:s.id,fingerprint:s.fingerprint,candidate_index:index,response_sha256:responseSha,correction:c});
 }
 if(candidates.length+shapeHeld!==diag.individual_structural_pass)return null;
 return {diagnosis:diag,candidates,shapeHeld};
}
const scalar=new Set(["ai_summary","seo_title","seo_description","category"]);
const norm=(s:string)=>s.normalize("NFC").replace(/\s+/gu," ").trim().toLocaleLowerCase("hu");
const group=(field:string)=>["person","organization"].includes(field)?"entity":field;
const tokens=(c:Record<string,string>)=>[c.old_value,c.action==="reclassify"?"":c.replacement].map(norm).filter(Boolean);
const key=(r:RecoveryCandidate)=>JSON.stringify([r.target_id,r.correction.field,r.correction.action,r.correction.old_value,r.correction.replacement]);
function conflicts(a:RecoveryCandidate,b:RecoveryCandidate){
 if(a.target_id!==b.target_id)return false;
 const x=a.correction,y=b.correction;
 if(scalar.has(x.field)||scalar.has(y.field))return x.field===y.field;
 return group(x.field)===group(y.field)&&tokens(x).some(t=>tokens(y).includes(t));
}
const utf8=new TextEncoder();const frame=(s:string)=>String(utf8.encode(s).length)+":"+s;
export async function recoverySha256(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",utf8.encode(s))),v=>v.toString(16).padStart(2,"0")).join("");}
export async function recoveredCandidateSetSha(rows:RecoveryCandidate[]){
 // Cross-language length-prefixed UTF-8 framing: same exact digest in SQL.
 const framed=[...rows].sort((a,b)=>a.target_id<b.target_id?-1:a.target_id>b.target_id?1:a.candidate_index-b.candidate_index).map(r=>frame([r.target_id,r.fingerprint,String(r.candidate_index),r.response_sha256,...required.map(k=>r.correction[k])].map(frame).join(""))).join("");
 return recoverySha256(framed);
}
export function selectConflictFreeRecovery(rows:RecoveryCandidate[]){
 const dedupe=new Map<string,RecoveryCandidate>();let duplicates=0;
 // Provider order can differ; choose deterministic target/index on exact duplicate.
 for(const r of [...rows].sort((a,b)=>a.target_id.localeCompare(b.target_id)||a.candidate_index-b.candidate_index)){
  const k=key(r);if(dedupe.has(k)){duplicates++;continue;}dedupe.set(k,r);
 }
 const unique=[...dedupe.values()];const bad=new Set<number>();
 for(let i=0;i<unique.length;i++)for(let j=i+1;j<unique.length;j++)if(conflicts(unique[i],unique[j])){bad.add(i);bad.add(j);}
 return {candidates:unique.filter((_,i)=>!bad.has(i)),duplicates,conflictHeld:bad.size};
}

// Adapter for the separately reviewed offline extractive/CAS screen (PR71).
// Never wired to a client route, never writes historical status or public data.
// A `status: proposed` here is an ephemeral screen input, not a stored mutation.
const canonical=(x:any):string=>x===null||typeof x!=="object"?(JSON.stringify(x)??"undefined"):Array.isArray(x)?"["+x.map(canonical).join(",")+"]":"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}";
export function prepareRecoveredScreenInput(snapshot:Snapshot,currentSnapshot:Snapshot|null,rows:any[],protection:unknown=null){
 if(!snapshot||!currentSnapshot||canonical(snapshot)!==canonical(currentSnapshot)||snapshot.lane!=="episode"||!Array.isArray(rows)||rows.length<1||rows.length>4)return null;
 if(rows.some(r=>r?.job_id!==RECOVERY_JOB||r?.target_id!==snapshot.id||r.fingerprint!==snapshot.fingerprint||r.review_status!=="requires_independent_validation"||!/^[a-f0-9]{64}$/.test(r.correction_key)||!exactShape(r.correction)))return null;
 const selected=selectConflictFreeRecovery(rows.map(r=>({target_id:r.target_id,fingerprint:r.fingerprint,candidate_index:r.candidate_index,response_sha256:r.response_sha256,correction:r.correction})));
 if(selected.duplicates||selected.conflictHeld||selected.candidates.length!==rows.length)return null;
 const result={decision:"review_needed",corrections:selected.candidates.map(r=>r.correction)};
 if(!validProposal(snapshot,result))return null;
 return {lane:"episode" as const,target_id:snapshot.id,status:"proposed" as const,snapshot,current_snapshot:currentSnapshot,result,protection,
  provenance:"recovered_canary_review_only" as const,review_only:true,independently_fact_validated:0,applied:0,recovery_keys:rows.map(r=>r.correction_key)};
}
