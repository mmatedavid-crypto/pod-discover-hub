import {DatabaseSync} from 'node:sqlite';
import {StringDecoder} from 'node:string_decoder';
import {randomUUID} from 'node:crypto';
import {mkdirSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspect} from './inspect.mjs';
import {request,estimates,parse,followUp,disposition,usd} from './policy.mjs';

export function ledger(path) {
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS items(
      id TEXT PRIMARY KEY, key TEXT UNIQUE, details TEXT, payload TEXT,
      stage TEXT, status TEXT, batch TEXT, first TEXT, second TEXT);
    CREATE TABLE IF NOT EXISTS jobs(
      token TEXT PRIMARY KEY,tier TEXT,reserved INTEGER,charged INTEGER,
      file TEXT,remote TEXT,done INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS queue ON items(status,stage);
    CREATE INDEX IF NOT EXISTS members ON items(batch);`);
  return db;
}

// JSON strings may contain literal U+2028 / U+2029. Only LF delimits JSONL.
async function* lines(stream) {
  const decoder=new StringDecoder('utf8');
  let buf='';
  for await (const chunk of stream) {
    buf+=decoder.write(Buffer.from(chunk));
    let end;
    while ((end=buf.indexOf('\n'))!==-1) {
      yield buf.slice(0,end);
      buf=buf.slice(end+1);
    }
    if (buf.length>8*1024*1024) throw Error('Túl hosszú exportsor');
  }
  buf+=decoder.end();
  if (buf.trim()) yield buf;
}

export async function prepare(db,stream) {
  const find=db.prepare('SELECT key FROM items WHERE id=?');
  const insert=db.prepare('INSERT INTO items(id,key,details,payload,stage,status) VALUES(?,?,?,?,?,?)');
  let n=0;
  for await (const line of lines(stream)) {
    if(!line.trim()) continue;
    const {payload,...item}=await inspect(JSON.parse(line));
    const prior=find.get(item.id);
    if(prior && prior.key!==item.key) throw Error('A pillanatkép megváltozott. A korábbi futást külön kell lezárni.');
    if(prior) continue;
    const eligible=payload && Buffer.byteLength(JSON.stringify(payload))<=32000;
    insert.run(item.id,item.key,JSON.stringify(item),eligible?JSON.stringify(payload):null,
      item.stage,eligible?'first':payload?'oversize':item.stage);
    n++;
  }
  return n;
}
export function summary(db) {
  const counts=db.prepare('SELECT stage,status,count(*) AS n FROM items GROUP BY stage,status ORDER BY stage,status').all();
  const spend=db.prepare('SELECT coalesce(sum(coalesce(charged,reserved)),0) AS total FROM jobs').get().total;
  const open=db.prepare('SELECT token,tier,remote,file FROM jobs WHERE done=0').get();
  const pending={};
  for(const x of db.prepare("SELECT key,payload,status FROM items WHERE status IN ('first','second')").iterate()) {
    const {estimate,reserve}=estimates(request(x.key,x.status,JSON.parse(x.payload)),x.status);
    const p=pending[x.status]??={n:0,estimate:0,reserve:0};
    p.n++; p.estimate+=estimate; p.reserve+=reserve;
  }
  for(const p of Object.values(pending)){p.estimate=usd(p.estimate);p.reserve=usd(p.reserve)}
  return {counts,pending,spentOrHeldUSD:usd(spend),open};
}
function atomic(db,fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r=fn(); db.exec('COMMIT'); return r }
  catch(e){db.exec('ROLLBACK');throw e}
}
function valid(value) {
  if(typeof value!=='string'||!/^[-a-zA-Z0-9_]{4,160}$/.test(value)) throw Error('Hibás távoli azonosító');
  return value;
}
export async function api(path,body) {
  const key=process.env.OPENAI_API_KEY;
  if(!key) throw Error('OPENAI_API_KEY hiányzik');
  const headers={Authorization:'Bearer '+key};
  if(body && !(body instanceof FormData)){
    headers['Content-Type']='application/json'; body=JSON.stringify(body);
  }
  const resp=await fetch('https://api.openai.com/v1/'+path,{
    method:body?'POST':'GET',headers,body,redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!resp.ok) throw Error('OpenAI HTTP '+resp.status+' · '+(resp.headers.get('x-request-id')||''));
  return path.endsWith('/content')?resp.text():resp.json();
}

// A single ledger has at most one in-flight job. Persist reservations BEFORE network I/O.
// Never replay a POST on timeout. A remote batch can be attached by verified input ID.
export async function submit(db,tier,limit,capUSD,send=api) {
  if(!['first','second'].includes(tier)||!Number.isInteger(limit)||limit<1||limit>5000||
      !Number.isFinite(capUSD)||capUSD<=0||capUSD>100) throw Error('Érvénytelen kör, méret vagy keret');
  if(send===api&&!process.env.OPENAI_API_KEY) throw Error('OPENAI_API_KEY hiányzik');
  const token=randomUUID();
  const jsonl=atomic(db,()=>{
    if(db.prepare('SELECT 1 FROM jobs WHERE done=0').get()) throw Error('Lezáratlan köteg');
    const spent=db.prepare('SELECT coalesce(sum(charged),0) AS total FROM jobs').get().total;
    const rows=db.prepare(`SELECT key,payload FROM items WHERE status=?
      ORDER BY CASE stage WHEN 'priority' THEN 0 WHEN 'review' THEN 1 ELSE 2 END,key LIMIT ?`).all(tier,limit);
    const mark=db.prepare("UPDATE items SET batch=?,status='waiting' WHERE key=?");
    const lines=[];
    let reserve=0,bytes=0;
    for(const x of rows) {
      const line=request(x.key,tier,JSON.parse(x.payload));
      const amount=estimates(line,tier).reserve,raw=JSON.stringify(line)+'\n';
      bytes+=Buffer.byteLength(raw);
      if(bytes>120_000_000||spent+reserve+amount>Math.floor(capUSD*1e9)) break;
      lines.push(raw); reserve+=amount; mark.run(token,x.key);
    }
    if(!lines.length) throw Error('Nincs küldhető sor vagy elfogyott a keret');
    db.prepare('INSERT INTO jobs(token,tier,reserved) VALUES(?,?,?)').run(token,tier,reserve);
    return lines.join('');
  });
  const form=new FormData();
  form.set('purpose','batch');
  form.set('expires_after[anchor]','created_at'); form.set('expires_after[seconds]','172800');
  form.set('file',new Blob([jsonl],{type:'application/jsonl'}),'episodes-'+token+'.jsonl');
  let file;
  try {
    file=valid((await send('files',form)).id);
  } catch(e) {
    // No /batches POST was attempted, so there is no billable job to duplicate.
    atomic(db,()=>{
      db.prepare('UPDATE items SET status=?,batch=NULL WHERE batch=?').run(tier,token);
      db.prepare('UPDATE jobs SET done=1,charged=0 WHERE token=?').run(token);
    });
    throw e;
  }
  db.prepare('UPDATE jobs SET file=? WHERE token=?').run(file,token);
  const remote=valid((await send('batches',{input_file_id:file,endpoint:'/v1/responses',completion_window:'24h',
    metadata:{audit:token},output_expires_after:{anchor:'created_at',seconds:604800}})).id);
  db.prepare('UPDATE jobs SET remote=? WHERE token=?').run(remote,token);
  return remote;
}
export async function poll(db,attach,send=api) {
  const job=db.prepare('SELECT * FROM jobs WHERE done=0').get();
  if(!job) return 'idle';
  if(!job.file||(!job.remote&&!attach)) throw Error('A küldés állapota bizonytalan. Ellenőrizd a szolgáltatónál.');
  const id=valid(job.remote||attach);
  const state=await send('batches/'+id);
  if(state.id!==id||state.input_file_id!==job.file||state.metadata?.audit!==job.token||
     state.endpoint!=='/v1/responses') throw Error('Másik köteg');
  if(!job.remote) db.prepare('UPDATE jobs SET remote=? WHERE token=?').run(id,job.token);
  if(!['completed','failed','expired','cancelled'].includes(state.status)) return state.status;
  const results=new Map();
  for(const file of [state.output_file_id,state.error_file_id].filter(Boolean)){
    const data=await send('files/'+valid(file)+'/content');
    for(const line of data.split('\n').filter(s=>s.trim())) {
      const obj=JSON.parse(line);
      if(results.has(obj.custom_id)) throw Error('Ismétlődő custom_id');
      results.set(obj.custom_id,obj);
    }
  }
  return atomic(db,()=>{
    if(!db.prepare('SELECT 1 FROM jobs WHERE token=? AND done=0').get(job.token)) return 'idle';
    const rows=db.prepare('SELECT key,payload,details,first FROM items WHERE batch=?').all(job.token);
    const update=db.prepare('UPDATE items SET status=?,first=?,second=?,batch=NULL WHERE key=?');
    let charge=0,uncertain=false;
    for(const x of rows) {
      const cid=job.tier+'-'+x.key;
      let result;
      try { result=parse(results.get(cid),job.tier,JSON.parse(x.payload)) }
      catch { uncertain=true }
      results.delete(cid);
      if(!result){update.run('incomplete',x.first,null,x.key);continue}
      charge+=result.charge;
      if(job.tier==='first') {
        const status=followUp(result,JSON.parse(x.details).flags)?'second':
          result.verdict==='supported'?'supported':'editorial';
        update.run(status,JSON.stringify(result),null,x.key);
      } else {
        update.run(disposition(JSON.parse(x.first),result),x.first,JSON.stringify(result),x.key);
      }
    }
    if(results.size) throw Error('Ismeretlen custom_id');
    db.prepare('UPDATE jobs SET done=1,charged=? WHERE token=?')
      .run(uncertain?Math.max(job.reserved,charge):charge,job.token);
    return state.status;
  });
}
export function* report(db) {
  for(const x of db.prepare('SELECT details,status,first,second FROM items ORDER BY id').iterate()) {
    yield {...JSON.parse(x.details),status:x.status,first:JSON.parse(x.first),second:JSON.parse(x.second)};
  }
}

async function main(){
  process.umask(0o077);
  const [cmd,dir,...args]=process.argv.slice(2);
  if(!dir||!['prepare','status','submit','poll','report'].includes(cmd)) throw Error('Lásd scripts/legacy-openai/README.md');
  if(cmd==='prepare') mkdirSync(dir,{recursive:true,mode:0o700});
  if(!statSync(dir).isDirectory()||(statSync(dir).mode&0o077)!==0) throw Error('Privát könyvtár szükséges (0700)');
  if(cmd!=='prepare') statSync(resolve(dir,'audit.sqlite'));
  const db=ledger(resolve(dir,'audit.sqlite'));
  try {
    if(cmd==='prepare') await prepare(db,process.stdin);
    if(cmd==='submit') {
      if(args.length!==4||args[3]!=='--send-openai') throw Error('Hiányzik az explicit küldési kapcsoló');
      await submit(db,args[0],Number(args[1]),Number(args[2]));
    }
    if(cmd==='poll') console.error(await poll(db,args[0]));
    if(cmd==='report') {for(const r of report(db)) console.log(JSON.stringify(r))}
    else console.log(JSON.stringify(summary(db),null,2));
  } finally {db.close()}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error(e instanceof SyntaxError?'Érvénytelen JSON':e.message);process.exitCode=1});

