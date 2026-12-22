import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {inspect} from './inspect.mjs';
import {ledger,prepare,summary,submit,poll,report} from './audit.mjs';
import {cost,request,parse,disposition} from './policy.mjs';

const base={id:'a',podcast_id:'b',show:'Teszt',title:'A magazin 2026. június 4-i adása',
  description:'Az adás egy első verseskötetről és egy új regényről szól.',
  ai_summary:'A magazin 2024. június 4-i adása egy első verseskötetről szól.',
  ai_summary_source:'description',cleaner_method:'deterministic_v4',has_row:true,
  quality_status:null,tid:null,protection:null,is_prefetch_placeholder:false};
const stream=(...items)=>Readable.from(items.map(x=>JSON.stringify({...base,...x})+'\n'));
const supported={verdict:'supported',issues:[]};
const conflict={verdict:'review',issues:[{kind:'contradiction',claim:'2024',field:'title',
  evidence:'2026. június 4-i',reason:'Másik adásév.'}]};
function answer(line,value) {
  return {custom_id:line.custom_id,response:{status_code:200,body:{status:'completed',model:line.body.model,
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}],
    usage:{input_tokens:1000,output_tokens:120}}}};
}
function mock(transform=xs=>xs) {
  let lines,job;
  return async (path,body)=>{
    if(path==='files') {
      assert.equal(body.get('purpose'),'batch');
      lines=(await body.get('file').text()).trim().split('\n').map(s=>JSON.parse(s));
      for(const line of lines) {
        assert.equal(line.body.store,false);assert.equal(line.body.text.format.strict,true);
        assert.equal(line.url,'/v1/responses');
        assert.equal('id' in JSON.parse(line.body.input),false);
      }
      return {id:'file-in'};
    }
    if(path==='batches') {
      job={...body,id:'batch-1',output_file_id:'file-out',status:'completed'};
      return job;
    }
    if(path==='batches/batch-1') return job;
    if(path==='files/file-out/content') return transform(lines.map(l=>answer(l,
      JSON.parse(l.body.input).summary.includes('2024')?conflict:supported)).reverse())
      .map(x=>JSON.stringify(x)).join('\n');
    throw Error('unexpected path');
  };
}

test('existing editorial protections and missing/invalid sources stay offline',async()=>{
  for(const x of [{ai_summary_source:'manual'},{protection:'editorial_literary_author_v1'},
    {is_prefetch_placeholder:true},{ai_summary_source:'publisher_summary'}]) {
    const item=await inspect({...base,...x});
    assert.equal(item.stage,'protected');assert(!item.payload);
  }
  for(const x of [{description:''},{quality_status:'invalid'}]){
    assert.equal((await inspect({...base,...x})).stage,'recheck_source');
  }
  const x=await inspect(base);
  assert.equal(x.diagnostic,'offline_rss');assert(x.flags.includes('broadcast_year'));
  assert.notEqual(x.key,(await inspect({...base,transcript_hash:'changed'})).key);
});
test('roles, uncertainty, compact dates and truncated work titles',async()=>{
  for(const [description,ai_summary,flag] of [
    ['A műsorban Éva korábbi miniszter beszélget.','Éva miniszter beszélget.','former_role'],
    ['A mai felolvasónk Kata. A történet egy kiscicáról szól.','Kata az adás vendége.','reader_guest'],
    ['Próbáltuk a spoilereket mellőzni.','Spoilermentesen mesélnek.','certainty'],
    ['Az előző adásban említett városokról beszélgetünk.','Másik adás.','other_episode']
  ]){
    const row={...base,description,ai_summary};
    if(flag==='other_episode') row.transcript=description.repeat(6);
    assert((await inspect(row)).flags.includes(flag),flag);
  }
  const x=await inspect({...base,title:'20240322 kedd'});
  assert(!x.flags.includes('year_missing'));
  const y=await inspect({...base,clean_hash:'abc',quality_status:'valid',
    cleaned_text:'39:34 - V. G.: Ha az élet citrommal kínál...',ai_summary:'V. G.: Ha az élet című könyve.'});
  assert(y.flags.includes('title_cut'));
});
test('JSONL Unicode separators, duplicate input, changed source, no raw text in report',async()=>{
  const db=ledger(':memory:');
  const row={description:'Műsor\u2028két\u2029sorban szól az első verseskötetről.'};
  assert.equal(await prepare(db,stream(row,row)),1);
  assert.equal(await prepare(db,stream(row)),0);
  await assert.rejects(prepare(db,stream({})),/pillanatkép/);
  assert(!JSON.stringify([...report(db)]).includes('verseskötetről')); db.close();
});
test('parse verifies source offsets, claim, model, refusal, billed usage',async()=>{
  const {key,payload}=await inspect(base),line=request(key,'first',payload);
  const a=answer(line,conflict),r=parse(a,'first',payload);
  assert.equal(r.issues[0].evidence.offset,payload.title.indexOf('2026'));
  assert.equal(r.charge,80000);assert.equal(cost('second',1000,120),800000);
  assert.equal(disposition(r,supported),'disagreement');
  for(const patch of [{claim:'fiktív'},{evidence:'kitalált'},{kind:'other'},{field:'none',evidence:''}])
    assert.throws(()=>parse(answer(line,{...conflict,issues:[{...conflict.issues[0],...patch}]}),'first',payload));
  for(const patch of [{usage:null},{model:'unapproved'},{status:'incomplete'},{output:[{type:'message',content:[{type:'refusal'}]}]}])
    assert.throws(()=>parse({...a,response:{status_code:200,body:{...a.response.body,...patch}}},'first',payload));
});
test('budget and pending lock before upload, unordered output, two tiers, no repeat billing',async()=>{
  const db=ledger(':memory:'),send=mock();
  await prepare(db,stream({},{id:'b',ai_summary:'Egy első verseskötetről szól.'},{id:'c',description:''}));
  for(const cap of [0,NaN,0.00001,101])await assert.rejects(submit(db,'first',5,cap,send));
  assert.equal(summary(db).spentOrHeldUSD,0);
  await submit(db,'first',500,1,send);
  await assert.rejects(submit(db,'first',500,1,send),/Lezáratlan/);
  assert.equal(await poll(db,null,send),'completed');
  assert.equal(await poll(db,null,send),'idle');
  assert.deepEqual([...report(db)].map(x=>x.status),['second','supported','recheck_source']);
  await submit(db,'second',5,1,send);await poll(db,null,send);
  assert.equal(summary(db).spentOrHeldUSD,0.00096);
  assert.equal([...report(db)][0].status,'contradiction_candidate');
  await assert.rejects(submit(db,'first',500,1,send));db.close();
});
test('missing output is unresolved and reservation retained',async()=>{
  const db=ledger(':memory:'),send=mock(()=>[]);
  await prepare(db,stream({}));await submit(db,'first',1,1,send);
  const held=summary(db).spentOrHeldUSD;
  await poll(db,null,send);assert.equal([...report(db)][0].status,'incomplete');
  assert.equal(summary(db).spentOrHeldUSD,held);db.close();
});
test('duplicate or foreign IDs cannot close a job',async()=>{
  for(const fn of [xs=>[...xs,...xs],xs=>[{...xs[0],custom_id:'foreign'}]]){
    const db=ledger(':memory:'),send=mock(fn);
    await prepare(db,stream({}));await submit(db,'first',1,1,send);
    await assert.rejects(poll(db,null,send));assert(summary(db).open);db.close();
  }
});
test('timeout does not re-submit, recovery requires matching remote metadata',async()=>{
  const db=ledger(':memory:'),send=mock();
  await prepare(db,stream({}));
  await assert.rejects(submit(db,'first',1,1,async(p,b)=>{
    const result=await send(p,b);
    if(p==='batches') throw Error('timeout');
    return result;
  }));
  await assert.rejects(submit(db,'first',1,1,send));
  await assert.rejects(poll(db,'batch-1',async()=>({id:'batch-1',input_file_id:'file-in'})));
  assert.equal(await poll(db,'batch-1',send),'completed');db.close();
});
test('failed file upload releases budget only before the billable POST',async()=>{
  const db=ledger(':memory:');
  await prepare(db,stream({}));
  await assert.rejects(submit(db,'first',1,1,async path=>{
    assert.equal(path,'files');throw Error('offline');
  }),/offline/);
  const s=summary(db);
  assert.equal(s.open,undefined);assert.equal(s.spentOrHeldUSD,0);
  assert.equal(s.pending.first.n,1);db.close();
});
