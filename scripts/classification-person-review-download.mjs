// Explicit operator-only download from official OpenAI Batch API. No new model requests.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
const [workdir,outdir,primaryId,independentId,flag]=process.argv.slice(2);
if(!workdir||!outdir||!/^batch_[a-zA-Z0-9_-]+$/.test(primaryId||'')||!/^batch_[a-zA-Z0-9_-]+$/.test(independentId||'')||primaryId===independentId||flag!=='--download-terminal-only'||!process.env.OPENAI_API_KEY)
 throw Error('explicit official terminal download and authorized key required');
const manifest=JSON.parse(readFileSync(workdir+'/manifest.json','utf8'));
const terminal=new Set(['completed','failed','expired','cancelled']);
const get=async path=>{const r=await fetch('https://api.openai.com/v1/'+path,{headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY},signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('provider GET '+r.status);return r;};
mkdirSync(outdir,{mode:0o700});
for(const [pass,id] of [['primary',primaryId],['independent',independentId]]){
 const batch=await (await get('batches/'+id)).json();
 if(batch.id!==id||!terminal.has(batch.status)||batch.metadata?.ref!==manifest.ref||batch.metadata?.pass!==pass||
    batch.metadata?.payload_hash!==manifest[pass+'_sha256']||batch.endpoint!=='/v1/responses')throw Error('wrong/nonterminal official batch');
 for(const [kind,fid] of [['output',batch.output_file_id],['error',batch.error_file_id]]){
  if(fid){if(!/^file-[a-zA-Z0-9_-]+$/.test(fid))throw Error('invalid provider file id');
    const data=await (await get('files/'+fid+'/content')).text();writeFileSync(outdir+'/'+pass+'.'+kind+'.jsonl',data,{flag:'wx',mode:0o600});}
 }
 writeFileSync(outdir+'/'+pass+'.batch.json',JSON.stringify(batch,null,2),{flag:'wx',mode:0o600});
}
console.log(JSON.stringify({ref:manifest.ref,downloaded:true,model_requests:0}));
