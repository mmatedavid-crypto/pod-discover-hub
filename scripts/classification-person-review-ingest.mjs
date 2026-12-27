// Operator-only terminal ingest. Reads actual provider terminal snapshots saved separately.
// Default: offline report and unapproved proposals only. No provider network calls.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {accountBoth,settlementArgs} from './classification-person-review-account.mjs';
import {prepareRoleCorrections} from './classification-person-review-role-proposals.mjs';
import {liveAdapters} from './classification-person-review-submit.mjs';
const [workdir,terminalDir,freshPath,outdir,flag,token]=process.argv.slice(2);
if(!workdir||!terminalDir||!freshPath||!outdir||flag&&flag!=='--settle-verified-classification'||flag&&!token)
 throw Error('usage: node scripts/classification-person-review-ingest.mjs WORKDIR TERMINAL_DIR FRESH_EXPORT_JSON NEW_REPORT_DIR [--settle-verified-classification UUID_TOKEN]');
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const manifest=json(workdir+'/manifest.json');
if(!manifest.pricing?.verified)throw Error('verified pricing manifest required');
function readRemote(pass) {
 const remote=json(terminalDir+'/'+pass+'.batch.json');
 const read=(id,kind)=>id?readFileSync(terminalDir+'/'+pass+'.'+kind+'.jsonl','utf8'):'';
 return {remote,files:{output_id:remote.output_file_id,error_id:remote.error_file_id,
 output:read(remote.output_file_id,'output'),error:read(remote.error_file_id,'error')}};
}
const a=readRemote('primary'),b=readRemote('independent');
const account=accountBoth(manifest,a.remote,a.files,b.remote,b.files,manifest.pricing);
const fresh=json(freshPath);
const result=account.complete?prepareRoleCorrections(manifest,account,Array.isArray(fresh)?fresh:fresh.rows):{proposals:[],outcomes:[],apply:false};
mkdirSync(outdir,{mode:0o700});
const save=(name,data)=>writeFileSync(outdir+'/'+name,JSON.stringify(data,null,2),{flag:'wx',mode:0o600});
save('terminal-account.json',account);
save('unapproved-role-proposals.json',result);
let settlement=null;
if(flag)settlement=await liveAdapters().rpc('settle_award_classification_review_v1',settlementArgs(account,token));
if(settlement)save('ledger-settlement.json',settlement);
console.log(JSON.stringify({ref:account.ref,complete:account.complete,known_usd:account.known_usd,
  unknown_requests:account.primary.unknown+account.independent.unknown,proposals:result.proposals.length,
  settled:settlement?.complete===true,apply:false}));
