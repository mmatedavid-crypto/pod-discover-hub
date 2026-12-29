import test from "node:test";
import assert from "node:assert/strict";
import {parseInfostartNewsMediaFeed, isInfostartNewsSource, INFOSTART_NEWS_ID, INFOSTART_NEWS_FEED} from "../supabase/functions/_shared/infostart-news-media-admission.ts";
import {parseFeed} from "../supabase/functions/_shared/rss.ts";
import {fetchOne} from "../supabase/functions/_shared/fetch-one.ts";
const audio="https://dts.podtrac.com/redirect.mp3/audio.infostart.hu/archive/audio/N2612/N261226.mp3";
const audio2="https://dts.podtrac.com/redirect.mp3/audio.infostart.hu/archive/audio/512AD/512AD367.mp3";
const direct="https://audio.infostart.hu/archive/audio/512AD/512AD367.mp3";
const article=n=>"https://infostart.hu/belfold/2026/12/25/cikk-"+n;
function item(n, extra="",content="") {
 return '<item><title>Minta '+n+'</title><guid>'+article(n)+'</guid><link>'+article(n)+'</link><pubDate>Wed, 01 Jan 2025 07:40:00 GMT</pubDate><description><![CDATA[<p>forráscikk</p>'+content+']]></description>'+extra+'</item>';
}
const enclosure=(url,type="audio/mpeg")=>'<enclosure type="'+type+'" url="'+url+'" length="6762072"/>';
const feed=(items)=>'<rss version="2.0"><channel><title>Infostart</title><language>hu</language>'+items.join("")+'</channel></rss>';
const currentShape=feed([item(1,enclosure(audio)),item(2,enclosure(audio2)),...Array.from({length:18},(_,i)=>item(i+3))]);
test("observed 20-item mixed news shape retains 2 exact audio, skips 18 unknown",()=>{
 const r=parseInfostartNewsMediaFeed(currentShape);
 assert.equal(r.items.length,2);assert.equal(r.unproved,18);
 assert.deepEqual(r.items.map(x=>x.audio_url),[audio,audio2]);
 assert.equal(r.items[0].publisherMediaAdmission.article_guid,article(1));
 assert.equal(parseFeed(currentShape).length,20); // ordinary parser unchanged for other feeds
 assert.equal(isInfostartNewsSource(INFOSTART_NEWS_ID),true);
 assert.equal(isInfostartNewsSource("another"," HTTPS://INFOSTART.HU/24ora/rss/ "),true);
 assert.equal(isInfostartNewsSource("another","https://infostart.hu/magazin/adoinfo/rss"),false);
 assert.equal(isInfostartNewsSource("another","https://infostart.hu.evil.test/24ora/rss"),false);
});
test("publisher audio/video enclosures and actual official embedded media accepted; plain links are not",()=>{
 const mixed=feed([item(1,enclosure(direct)),item(2,enclosure("https://infostart.hu/assets/static/a.mp4","video/mp4")),
 item(3,"",'<audio controls><source src="'+direct+'" type="audio/mpeg"/></audio>'),
 item(4,"",'<video src="https://infostart.hu/assets/static/real.mp4"></video>'),
 item(5,"",'<iframe src="https://www.youtube-nocookie.com/embed/AbCdEf_1234"></iframe>'),
 item(6,"",'<a href="https://www.youtube.com/watch?v=AbCdEf_1234">link</a>')]);
 const r=parseInfostartNewsMediaFeed(mixed);
 assert.deepEqual(r.items.map(x=>x.publisherMediaAdmission.media_kind),["audio","video_file","audio","video_file","youtube"]);assert.equal(r.unproved,1);
 assert.equal(r.items[4].sourceYoutubeId,"AbCdEf_1234");
 assert.equal(r.items[4].audio_url,""); assert.equal(r.items[4].publisherMediaAdmission.media_url,"https://www.youtube.com/watch?v=AbCdEf_1234");
});
test("spoofed media, image, ambiguous declarations, quoted markup, fake nested item remain unknown",()=>{
 const r=parseInfostartNewsMediaFeed(feed([
 item(1,enclosure("https://evil.test/a.mp3")),item(2,enclosure("https://audio.infostart.hu.evil.test/archive/audio/X/X.mp3")),
 item(3,enclosure("https://dts.podtrac.com/redirect.mp3/evil.test/a.mp3")),item(4,enclosure(direct,"image/jpeg")),
 item(5,enclosure("https://infostart.hu/assets/file.mp4","audio/mpeg")),item(6,enclosure("")),
 item(7,"",'<iframe src="https://www.youtube.com.evil.test/embed/AbCdEf_1234"></iframe>'),
 item(8,"",'<pre><audio src="'+direct+'"></audio></pre>'),item(9,"",enclosure(audio)),
 item(10,enclosure(audio)+enclosure(audio2)),item(11,"",'<iframe data-src="https://www.youtube.com/embed/AbCdEf_1234"></iframe>'),
 item(12,"",item(99,enclosure(audio))),item(13,enclosure("https://audio.infostart.hu@evil.test/archive/audio/X/X.mp3"))
 ]));
 assert.equal(r.items.length,0); assert.equal(r.unproved,13);
 assert.equal(parseInfostartNewsMediaFeed(feed([item(14)])).items.length,0);
 assert.equal(parseInfostartNewsMediaFeed(feed([item(14,enclosure(audio))])).items.length,1);
});
function mockSupabase(podcast, existing=[], authoritative=podcast){
 const written=[],updates=[],notifications=[];
 function builder(table){
  let mode="read",payload=null,filters={};
  const b={};
  for(const name of ["eq","is","in","like","not","or","order","limit"])b[name]=(k,v)=>{filters[k]=v;return b;};
  b.select=()=>b;
  b.update=v=>{mode="update";payload=v;updates.push({table,v});return b;};
  b.upsert=v=>{mode="upsert";payload=v;if(table==="episodes")written.push(...v);return b;};
  b.insert=v=>{mode="insert";payload=v;return b;};
  b.maybeSingle=async()=>({data:table==="podcasts"?authoritative:null,error:null});
  b.then=(resolve,reject)=>Promise.resolve({data:table==="episodes"?(mode==="upsert"?payload.map(x=>({slug:x.slug})):filters.slug instanceof Array?[...existing,...written].map(x=>({slug:x.slug})):Object.entries(filters).some(([k,v])=>["guid","episode_url","published_at"].includes(k)&&Array.isArray(v))?existing:[]):[],error:null}).then(resolve,reject);
  return b;
 }
 return {from:builder,functions:{invoke:(...args)=>{notifications.push(args);return Promise.resolve({});}},written,updates,notifications};
}
test("actual fetchOne filters before newest cap, writes proof only, no unknown notifications or articles",async()=>{
 const p={id:INFOSTART_NEWS_ID,rss_url:INFOSTART_NEWS_FEED,language_decision:"accept_hungarian",language:"hu",title:"Infostart",language_evidence:{manual_correction:{preserve_manual_decision:true}},notify_new_episodes:false};
 const mock=mockSupabase(p), original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(feed([...Array.from({length:18},(_,i)=>item(i+3)),item(1,enclosure(audio)),item(2,enclosure(audio2))]),{status:200});
 try{
  const result=await fetchOne(mock,p,{episodeCap:2});
  assert.equal(result.ok,true);assert.equal(result.new,2);assert.equal(mock.written.length,2);
  assert.equal(result.feed_reconciliation.unproved_media_items,18);
  assert.equal(result.feed_reconciliation.checked_items,2);
  assert.equal(result.feed_reconciliation.missing_items,0);
  assert(mock.written.every(x=>x.publisher_media_admission_v1?.source==="infostart_news_item_v1" && x.audio_url));
  assert.equal(mock.notifications.length,0);
 }finally{globalThis.fetch=original;}
});
test("actual fetchOne keeps unrelated legitimate link-only show unchanged",async()=>{
 const p={id:"ordinary",rss_url:"https://infostart.hu/magazin/adoinfo/rss",language_decision:"accept_hungarian",language:"hu",title:"Podcast",language_evidence:{manual_correction:{preserve_manual_decision:true}},notify_new_episodes:false};
 const mock=mockSupabase(p), original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(feed([item(1)]),{status:200});
 try{const r=await fetchOne(mock,p,{episodeCap:2});assert.equal(r.ok,true);assert.equal(mock.written.length,1);assert.equal(mock.written[0].publisher_media_admission_v1,undefined);}
 finally{globalThis.fetch=original;}
});

test("prospective scoped refresh leaves preexisting media and article rows intact",async()=>{
 const p={id:INFOSTART_NEWS_ID,rss_url:INFOSTART_NEWS_FEED,language_decision:"accept_hungarian",language:"hu",title:"Infostart",language_evidence:{manual_correction:{preserve_manual_decision:true}},notify_new_episodes:false};
 const existing=[{guid:article(1),episode_url:article(1),slug:"old-audio"},{guid:article(2),episode_url:article(2),slug:"old-article"}];
 const mock=mockSupabase(p,existing), original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(feed([item(1,enclosure(audio)),item(2,enclosure(audio2)),item(3)]),{status:200});
 try{const r=await fetchOne(mock,p,{episodeCap:10});assert.equal(r.ok,true);assert.equal(r.new,0);assert.equal(r.duplicates,2);assert.equal(mock.written.length,0);assert.equal(r.feed_reconciliation.unproved_media_items,1);}
 finally{globalThis.fetch=original;}
});

const legitimatePrimary="https://infostart.hu/magazin/adoinfo/rss";
const nativePlaylist="https://www.youtube.com/feeds/videos.xml?playlist_id=PLAbCdEf123456";
const videoFixture='<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>yt:video:AbCdEf_1234</id><title>Official video</title><link rel="alternate" href="https://www.youtube.com/watch?v=AbCdEf_1234"/><published>2025-01-01T07:40:00Z</published></entry></feed>';
function officialPod(supplemental){return {id:"ordinary",rss_url:legitimatePrimary,publisher_feed_url:supplemental,language_decision:"accept_hungarian",language:"hu",title:"Podcast",language_evidence:{manual_correction:{preserve_manual_decision:true}},notify_new_episodes:false};}
test("exact mixed-news supplemental ignored even when selected/current metadata disagree; primary retained",async()=>{
 const original=globalThis.fetch;
 try{
  for(const [selected,current] of [[INFOSTART_NEWS_FEED,INFOSTART_NEWS_FEED],[nativePlaylist," HTTPS://INFOSTART.HU/24ora/rss/ "],[INFOSTART_NEWS_FEED,nativePlaylist],[null,INFOSTART_NEWS_FEED]]){
   const p=officialPod(selected),mock=mockSupabase(p,[],officialPod(current)),requests=[];
   globalThis.fetch=async(url)=>{requests.push(url);return new Response(feed([item(1)]),{status:200});};
   const r=await fetchOne(mock,p);
   assert.deepEqual(requests,[legitimatePrimary]);assert.equal(r.ok,true);
   assert.equal(r.feed_reconciliation.supplemental_status,"ignored_mixed_news");
   assert.equal(r.feed_reconciliation.status,"in_sync");
   assert.equal(mock.written.length,1);assert.equal(mock.written[0].publisher_media_admission_v1,undefined);
  }
 }finally{globalThis.fetch=original;}
});
test("legitimate native playlist unaffected; exact unexpected supplemental redirect ignored without reading body",async()=>{
 const original=globalThis.fetch;
 try{
  for(const redirected of [false,true]){
   const p=officialPod(nativePlaylist),mock=mockSupabase(p),requests=[];
   globalThis.fetch=async(url,options)=>{
    requests.push(url);
    if(url===legitimatePrimary)return new Response(feed([item(1)]),{status:200});
    assert.equal(options.redirect,"error");
    if(redirected)return {ok:true,status:200,url:INFOSTART_NEWS_FEED,text:async()=>{throw Error("must not read mixed news response");}};
    return new Response(videoFixture,{status:200});
   };
   const r=await fetchOne(mock,p);assert.deepEqual(requests,[legitimatePrimary,nativePlaylist]);assert.equal(r.ok,true);
   assert.equal(r.feed_reconciliation.supplemental_status,redirected?"ignored_mixed_news":"available");
   assert.equal(mock.written.length,redirected?1:2);
   if(!redirected)assert(mock.written.some(x=>x.youtube_url==="https://www.youtube.com/watch?v=AbCdEf_1234"));
  }
 }finally{globalThis.fetch=original;}
});
test("exact scoped parent fails closed on selected/authoritative main source mismatch before HTTP",async()=>{
 const base={...officialPod(null),id:INFOSTART_NEWS_ID,rss_url:INFOSTART_NEWS_FEED};
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>{throw Error("unexpected fetch");};
  for(const [p,current] of [[base,{...base,rss_url:legitimatePrimary}],[{...base,rss_url:legitimatePrimary},base],[base,{...base,rss_url:null}]]){
   const mock=mockSupabase(p,[],current), r=await fetchOne(mock,p);
   assert.equal(r.ok,false);assert.equal(r.error,"infostart_news_source_changed");assert.equal(mock.written.length,0);
  }
 }finally{globalThis.fetch=original;}
});

test("actual fetchOne skips article-only Gondola items before the cap and writes genuine audio",async()=>{
 const p={...officialPod(null),id:"d96406cc-ea69-44b6-8ef8-d3bd2a401a34",rss_url:"https://gondola.hu/gondola.rss",title:"Gondola"};
 const raw=(n,extra="")=>'<item><title>Gondola '+n+'</title><guid>https://gondola.hu/hirek/'+n+'</guid><link>https://gondola.hu/hirek/'+n+'</link><pubDate>Wed, 01 Jan 2025 07:40:00 GMT</pubDate>'+extra+'</item>';
 const inputs=feed([...Array.from({length:61},(_,i)=>raw(i+1)),raw(99,enclosure("https://gondola.hu/podcast/99.mp3"))]);
 const mock=mockSupabase(p),original=globalThis.fetch;globalThis.fetch=async()=>new Response(inputs,{status:200});
 try{const r=await fetchOne(mock,p,{episodeCap:1});assert.equal(r.ok,true);assert.equal(r.new,1);assert.equal(mock.written.length,1);assert.equal(mock.written[0].guid,"https://gondola.hu/hirek/99");assert.equal(r.feed_reconciliation.excluded_gondola_news_items,61);assert.equal(r.feed_reconciliation.missing_items,0);assert.equal(mock.notifications.length,0);assert(!mock.updates.some(x=>x.v?.rss_status==="failed"));}
 finally{globalThis.fetch=original;}
});
