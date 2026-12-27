// Explicit operator-only OpenAI Batch submission; tests use injected fake RPC/transport.
// API key and service key must come from environment, never command arguments or manifest.
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {buildRequest,estimateBoth,POLICY} from './legacy-classification-review.mjs';
import {GRANT_ID,GRANT_PROVIDER} from './classification-person-review-manifest.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
export async function submitReview({manifest:m,primary,independent,rpc,upload,batch,token=randomUUID()}) {
  const {ref,...body}=m;
  if(m.policy!==POLICY||m.review_only!==true||m.grant_id!==GRANT_ID||m.provider!==GRANT_PROVIDER||m.lane!=='legacy'||
    !Array.isArray(m.packets)||m.packets.length!==m.packet_count||!m.packet_count||m.packet_count>1779||
    m.packets.some(p=>p.status!=='review_only'||p.candidates.some(c=>c.kind!=='person'))||
    m.pricing?.verified!==true||typeof m.pricing.source!=='string'||m.pricing.source.length<9||m.pricing_sha256!==hash(JSON.stringify(m.pricing))||
    ['primary','independent'].some(pass=>!Number.isFinite(m.pricing.rates?.[pass]?.cached_input)||m.pricing.rates[pass].cached_input<0||m.pricing.rates[pass].cached_input>m.pricing.rates[pass].input)||
    ref!=='legacy_classification_review:'+hash(JSON.stringify(body)).slice(0,40)||
    hash(primary)!==m.primary_sha256||hash(independent)!==m.independent_sha256||
    !Number.isFinite(m.reservation_usd)||m.reservation_usd<=0||m.reservation_usd>m.cap_usd)throw Error('invalid review manifest');
  const ids=m.packets.flatMap(p=>p.candidates.map(c=>c.id));
  const rendered=pass=>m.packets.map(p=>JSON.stringify(buildRequest(p,pass))).join('\n')+'\n';
  const required=Math.ceil(m.packets.reduce((a,p)=>a+estimateBoth(p,m.pricing.rates),0)*1e6)/1e6;
  if(ids.length!==m.candidate_count||new Set(ids).size!==ids.length||ids.length>1779||required!==m.reservation_usd||rendered('primary')!==primary||rendered('independent')!==independent)
    throw Error('review manifest candidate, cost or payload mismatch');
  const reservation=await rpc('reserve_award_classification_review_v1',{_ref:ref,_manifest_hash:hash(JSON.stringify(m)),
    _primary_hash:m.primary_sha256,_independent_hash:m.independent_sha256,_count:m.candidate_count,_packets:m.packet_count,_amount:m.reservation_usd,_token:token,_ids:ids,_price_hash:m.pricing_sha256});
  if(reservation?.grant_id!==GRANT_ID||reservation.ref!==ref||reservation.review_only!==true||Number(reservation.reserved_usd)!==m.reservation_usd)
    throw Error('central reservation not verified');
  const batches={};
  for(const [pass,payload] of [['primary',primary],['independent',independent]]) {
    const file=await upload(pass,payload); // no Responses call here; budget already reserved
    if(!/^file-[a-zA-Z0-9_-]+$/.test(file||''))throw Error('file upload result unverified');
    const permit=await rpc('mark_award_classification_submit_v1',{_ref:ref,_token:token,_pass:pass,_hash:hash(payload)});
    if(permit!==true)throw Error('central submit denied');
    // No retry. An ambiguous timeout leaves durable submitting state; search remote metadata first.
    const remote=await batch(file,{ref,pass,payload_hash:hash(payload)});
    if(!/^batch_[a-zA-Z0-9_-]+$/.test(remote||''))throw Error('remote batch ID unverified');
    const recorded=await rpc('record_award_classification_batch_v1',{_ref:ref,_token:token,_pass:pass,_batch:remote});
    if(recorded!==true)throw Error('central batch recording failed');
    batches[pass]=remote;
  }
  return {ref,batches,review_only:true,reserved_usd:m.reservation_usd};
}
export function liveAdapters(env=process.env,fetcher=fetch) {
  const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,OPENAI_API_KEY}=env;
  if(!SUPABASE_URL?.startsWith('https://')||!SUPABASE_SERVICE_ROLE_KEY||!OPENAI_API_KEY)throw Error('missing authorized credentials');
  async function json(url,opts){const res=await fetcher(url,{...opts,signal:AbortSignal.timeout(60000)});if(!res.ok)throw Error('remote HTTP '+res.status+'; no retry');return res.json();}
  const rpc=(name,args)=>json(SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:JSON.stringify(args)});
  const openai={Authorization:'Bearer '+OPENAI_API_KEY};
  const upload=async(pass,payload)=>{const form=new FormData();form.append('purpose','batch');form.append('file',new Blob([payload],{type:'application/jsonl'}),pass+'.jsonl');return (await json('https://api.openai.com/v1/files',{method:'POST',headers:openai,body:form})).id;};
  const batch=async(file,metadata)=>(await json('https://api.openai.com/v1/batches',{method:'POST',headers:{...openai,'Content-Type':'application/json'},body:JSON.stringify({input_file_id:file,endpoint:'/v1/responses',completion_window:'24h',metadata})})).id;
  return {rpc,upload,batch};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [dir,confirm,token]=process.argv.slice(2);
  if(!dir||confirm!=='--submit-verified-classification-grant'||!token)throw Error('explicit scoped submission and durable UUID token required');
  const manifest=JSON.parse(readFileSync(dir+'/manifest.json','utf8')),primary=readFileSync(dir+'/primary.jsonl','utf8'),independent=readFileSync(dir+'/independent.jsonl','utf8');
  console.log(JSON.stringify(await submitReview({manifest,primary,independent,token,...liveAdapters()})));
}
