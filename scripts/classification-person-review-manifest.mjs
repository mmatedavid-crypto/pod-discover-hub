// Prepare immutable two-pass review batches; no API requests, no live writes.
import { createHash } from 'node:crypto';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { packet, buildRequest, estimateBoth, MAX_CANDIDATES, POLICY } from './legacy-classification-review.mjs';
export const GRANT_ID='openai_legacy_classification_review_2026_12_27';
export const GRANT_PROVIDER='openai_legacy_classification_review';
const hash=v=>createHash('sha256').update(v).digest('hex');
export function makeManifest(rows,{maxUsd,maxPackets=1403,pricing=null}={}) {
  if(!Array.isArray(rows)||!Number.isFinite(maxUsd)||maxUsd<=0||!Number.isInteger(maxPackets)||maxPackets<1||maxPackets>2000)throw Error('Explicit budget and bounded input required');
  const prepared=[], deferred=[], allIds=new Set(), allEpisodes=new Set();
  let projected=0;
  for(const row of rows) {
    if(allEpisodes.has(row.episode_id))throw Error('duplicate episode source export');
    allEpisodes.add(row.episode_id);
    const candidates=Array.isArray(row.candidates)?row.candidates:[];
    for(const c of candidates) {
      if(c.kind!=='person'||allIds.has(c.id))throw Error('wrong lane or duplicate candidate');
      allIds.add(c.id);
    }
    const eligible=candidates.filter(c=>c.protected===false);
    for(let i=0;i<eligible.length;i+=MAX_CANDIDATES) {
      const group=eligible.slice(i,i+MAX_CANDIDATES);
      const p=packet({...row,candidates:group});
      if(p.status!=='review_only'){deferred.push({episode_id:row.episode_id,ids:group.map(c=>c.id),reason:p.status});continue;}
      const amount=estimateBoth(p,pricing?.rates);
      if(prepared.length>=maxPackets||projected+amount>maxUsd){deferred.push({episode_id:row.episode_id,ids:group.map(c=>c.id),reason:'cap'});continue;}
      prepared.push(p);projected+=amount;
    }
  }
  const lines=pass=>prepared.map(p=>JSON.stringify(buildRequest(p,pass))).join('\n')+(prepared.length?'\n':'');
  const primary=lines('primary'), independent=lines('independent');
  if(new Set(prepared.flatMap(p=>p.candidates.map(c=>c.id))).size!==prepared.flatMap(p=>p.candidates).length)throw Error('duplicate prepared candidate');
  const manifest={policy:POLICY,grant_id:GRANT_ID,provider:GRANT_PROVIDER,lane:'legacy',review_only:true,pricing,pricing_sha256:pricing?hash(JSON.stringify(pricing)):null,
    primary_sha256:hash(primary),independent_sha256:hash(independent),packet_count:prepared.length,
    candidate_count:prepared.flatMap(p=>p.candidates).length,protected_count:[...rows].flatMap(x=>x.candidates||[]).filter(c=>c.protected!==false).length,
    reservation_usd:Math.ceil(projected*1e6)/1e6,cap_usd:maxUsd,
    deferred, packets:prepared};
  if(manifest.reservation_usd>maxUsd)throw Error('rounding exceeds approved budget');
  manifest.ref='legacy_classification_review:'+hash(JSON.stringify(manifest)).slice(0,40);
  return {manifest,primary,independent};
}
export function assertReservation(m,grant,{now=new Date(),outsideReserved=0}={}) {
  if(m.review_only!==true||m.candidate_count<1||!Number.isFinite(m.reservation_usd)||m.reservation_usd<=0||
     m.grant_id!==GRANT_ID||m.provider!==GRANT_PROVIDER||m.lane!=='legacy'||
     grant?.id!==GRANT_ID||grant?.provider!==GRANT_PROVIDER||grant.status!=='active'||
     !Number.isFinite(outsideReserved)||outsideReserved!==0||
     !Number.isFinite(Date.parse(grant.starts_at))||!Number.isFinite(Date.parse(grant.expires_at))||
     now.getTime()<Date.parse(grant.starts_at)||now.getTime()+48*3600e3>=Date.parse(grant.expires_at)||
     [grant.total_cap_usd,grant.legacy_cap_usd,grant.daily_cap_usd,grant.account_ceiling_usd].some(x=>!Number.isFinite(Number(x))||Number(x)<m.reservation_usd))
     throw Error('classification reservation denied: verify exclusive grant, cap and 48h remaining');
  return true; // Preflight only; central transactional reservation RPC is still mandatory.
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [input,dir,cap,pricingPath]=process.argv.slice(2);
  if(!input||!dir||!cap)throw Error('usage: node scripts/classification-person-review-manifest.mjs packet-export.json NEW_DIR cap-usd [verified-pricing.json]');
  const raw=JSON.parse(readFileSync(input,'utf8')); const result=makeManifest(Array.isArray(raw)?raw:raw.rows,{maxUsd:Number(cap),pricing:pricingPath?JSON.parse(readFileSync(pricingPath,'utf8')):null});
  mkdirSync(dir,{mode:0o700}); // refuse overwriting an existing workdir
  for(const [name,value] of [['manifest.json',JSON.stringify(result.manifest,null,2)],['primary.jsonl',result.primary],['independent.jsonl',result.independent]])writeFileSync(dir+'/'+name,value,{flag:'wx',mode:0o600});
  console.log(JSON.stringify({ref:result.manifest.ref,candidates:result.manifest.candidate_count,packets:result.manifest.packet_count,reservation_usd:result.manifest.reservation_usd,protected:result.manifest.protected_count,deferred:result.manifest.deferred.length,submitted:false}));
}
