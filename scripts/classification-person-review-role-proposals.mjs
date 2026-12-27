// Build only guarded positive role-change proposals; never records negative/uncertain decisions.
import {buildRequest,packet,reconcile} from './legacy-classification-review.mjs';
const roleSet=new Set(['guest','host']);
export function prepareRoleCorrections(manifest,account,freshRows) {
 if(!account.complete||account.ref!==manifest.ref||account.primary.batch_id===account.independent.batch_id)
   throw Error('complete independently accounted review required');
 const fresh=new Map(freshRows.map(r=>[r.episode_id,r])),proposals=[],outcomes=[];
 for(const p of manifest.packets){
  const cur=fresh.get(p.episode_id);
  if(!cur){outcomes.push({episode_id:p.episode_id,status:'stale_skip'});continue;}
  const ids=new Set(p.candidates.map(c=>c.id));
  const f=packet({...cur,candidates:cur.candidates.filter(c=>ids.has(c.id))});
  const a=account.primary.decisions[buildRequest(p,'primary').custom_id],b=account.independent.decisions[buildRequest(p,'independent').custom_id];
  if(!a||!b){outcomes.push({episode_id:p.episode_id,status:'missing_decision'});continue;}
  const checked=reconcile(p,a,b,f);
  if(checked.status==='stale_skip'){outcomes.push({episode_id:p.episode_id,status:'stale_skip'});continue;}
  for(const item of checked.items){
   const candidate=p.candidates.find(c=>c.id===item.id), role=item.primary?.role;
   const sourceOK=ev=>ev&&['title','rss'].includes(ev.evidence_field)&&ev.verdict==='change_role'&&ev.role===role;
   if(item.status!=='corroborated_change_proposal'||!roleSet.has(role)||!sourceOK(item.primary)||!sourceOK(item.independent)||
      !candidate?.db_guard||!['mention_hash','person_hash','source_hash','disposition_hash','pair_hash'].every(x=>/^[0-9a-f]{32}$/.test(candidate.db_guard[x]||''))){
      outcomes.push({id:item.id,status:item.status==='corroborated_change_proposal'?'manual_source_review':item.status});
      continue;
   }
   proposals.push({id:item.id,verdict:'change_role',role,db_guard:candidate.db_guard,primary:item.primary,independent:item.independent,
    primary_output_sha256:account.primary.output_sha256,independent_output_sha256:account.independent.output_sha256,
    approved:false});
   outcomes.push({id:item.id,status:'positive_role_proposal'});
  }
 }
 return {proposals,outcomes,apply:false};
}
