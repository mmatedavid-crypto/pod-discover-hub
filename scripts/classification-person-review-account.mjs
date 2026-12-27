// Offline, terminal Batch output accounting. Never submits, retries, or writes.
import {createHash} from 'node:crypto';
import {buildRequest,MODELS} from './legacy-classification-review.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const isInt=v=>Number.isSafeInteger(v)&&v>=0;
const terminal=new Set(['completed','failed','expired','cancelled']);
const priceValid=p=>p&&[p.input,p.cached_input,p.output].every(x=>Number.isFinite(x)&&x>=0)&&p.input>0&&p.output>0&&p.cached_input<=p.input;
function parseLines(s) {
  if(typeof s!=='string')throw Error('missing output');
  return s.trim()?s.trim().split('\n').map(l=>JSON.parse(l)):[];
}
export function accountPass(manifest, pass, remote, files, pricing) {
  const requestIds=new Set(manifest.packets.map(p=>buildRequest(p,pass).custom_id));
  const result={pass,model:MODELS[pass],batch_id:remote?.id,status:remote?.status,known_usd:0,complete:false,
    expected:requestIds.size,accounted:0,successful:0,unknown:0,price_verified:false,output_sha256:null,error_sha256:null,decisions:{}};
  if(!remote?.id||!terminal.has(remote.status)||remote.metadata?.ref!==manifest.ref||remote.metadata?.pass!==pass||
    remote.metadata?.payload_hash!==manifest[pass+'_sha256']||remote.endpoint!=='/v1/responses')throw Error('wrong/nonterminal batch');
  if(remote.output_file_id!==files?.output_id||remote.error_file_id!==files?.error_id)throw Error('file id mismatch');
  result.output_sha256=hash(files.output||'');result.error_sha256=hash(files.error||'');
  result.price_verified=pricing?.verified===true&&typeof pricing.source==='string'&&pricing.source.length>8&&priceValid(pricing.rates?.[pass]);
  const rate=pricing?.rates?.[pass];
  const seen=new Set();
  for(const item of [...parseLines(files.output||''),...parseLines(files.error||'')]) {
    const id=item.custom_id;
    if(!requestIds.has(id)||seen.has(id))throw Error('unexpected or duplicate terminal custom_id');
    seen.add(id);
    const body=item.response?.body, u=body?.usage;
    const validUsage=isInt(u?.input_tokens)&&isInt(u?.output_tokens)&&isInt(u?.input_tokens_details?.cached_tokens)&&
      u.input_tokens_details.cached_tokens<=u.input_tokens&&(!Object.hasOwn(u,'total_tokens')||u.total_tokens===u.input_tokens+u.output_tokens);
    if(validUsage&&result.price_verified&&body.model===MODELS[pass]){
      const cache=u.input_tokens_details.cached_tokens;
      result.known_usd+=((u.input_tokens-cache)*rate.input+cache*rate.cached_input+u.output_tokens*rate.output)/1e6;
      result.accounted++;
    }
    if(item.response?.status_code===200&&body?.status==='completed'&&body.model===MODELS[pass]&&!item.error) {
      result.successful++;
      const texts=(body.output||[]).flatMap(x=>(x.content||[]).filter(y=>y.type==='output_text').map(y=>y.text));
      if(texts.length===1){try{result.decisions[id]=JSON.parse(texts[0]);}catch{}}
    }
  }
  result.unknown=result.expected-result.accounted;
  const counts=remote.request_counts;
  result.complete=result.price_verified&&seen.size===requestIds.size&&result.accounted===requestIds.size&&
   counts?.total===requestIds.size&&counts.completed+counts.failed===counts.total&&counts.completed===result.successful;
  return result;
}
export function accountBoth(manifest,primaryRemote,primaryFiles,secondRemote,secondFiles,pricing) {
  const a=accountPass(manifest,'primary',primaryRemote,primaryFiles,pricing);
  const b=accountPass(manifest,'independent',secondRemote,secondFiles,pricing);
  if(a.batch_id===b.batch_id)throw Error('independent remote batch required');
  const actual=Math.ceil((a.known_usd+b.known_usd)*1e9)/1e9;
  return {ref:manifest.ref,manifest_hash:hash(JSON.stringify(manifest)),price_hash:hash(JSON.stringify(pricing??null)),
    pricing_source:pricing?.source??null,complete:a.complete&&b.complete,known_usd:actual,
    over_reserve:actual>manifest.reservation_usd,
    primary:a,independent:b};
}
export function settlementArgs(account,token){
 const strip=({decisions,...x})=>x;
 return {_ref:account.ref,_token:token,_manifest_hash:account.manifest_hash,_price_hash:account.price_hash,
  _primary:strip(account.primary),_independent:strip(account.independent),_known:account.known_usd,_complete:account.complete};
}
