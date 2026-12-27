import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseExactPhraseQuery,exactPhraseMatch} from "../supabase/functions/_shared/search-exact-phrase.ts";
import {publisherTranscriptPhraseTokens,publisherTranscriptIds,publisherTranscriptMatch,PUBLISHER_TRANSCRIPT_FIELD,PUBLISHER_TRANSCRIPT_LABEL} from "../supabase/functions/_shared/search-publisher-transcript.ts";
const cfg={publisher_transcript_exact_enabled:true,publisher_transcript_exact_staging_ref:"fixture"};
const opts={bot:false,trustedAgent:false,lang:"hu"};
const tokens=(q,c=cfg,o=opts)=>publisherTranscriptPhraseTokens(q,parseExactPhraseQuery(q),c,o);
test("complete quoted HU phrase only: no truncation, negatives, unquoted, bot or client flag",()=>{
 assert.deepEqual(tokens("„Hajós András”"),["hajos","andras"]);
 assert.deepEqual(tokens('"a magyar podcast"'),["a","magyar","podcast"]);
 for(const q of ['"Hajós"','Hajós András','"Hajós András','"Hajós András" -zene','"Hajós András" a','"Hajós András" "vendég volt"','"a b"', '"'+Array(13).fill("szó").join(" ")+'"'])assert.equal(tokens(q),null,q);
 for(const c of [{},{publisher_transcript_exact_enabled:true},{publisher_transcript_exact_enabled:"true",publisher_transcript_exact_staging_ref:"fixture"}]) assert.equal(tokens('"Hajós András"',c),null);
 assert.equal(tokens('"Hajós András"',cfg,{...opts,bot:true}),null);
 assert.equal(tokens('"Hajós András"',cfg,{...opts,trustedAgent:true}),null);
 assert.equal(tokens('"Hajós András"',cfg,{...opts,lang:"en"}),null);
});
test("only fixed safe verified ID badge; preserve metadata title priority; no excerpt passthrough",()=>{
 const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
 const q='"Hajós András"', parsed=parseExactPhraseQuery(q), t=tokens(q);
 const ids=publisherTranscriptIds([{episode_id:a,transcript:"private",first_char:123},{episode_id:"bad"},null,{}]);
 assert.deepEqual([...ids],[a]);
 const miss=exactPhraseMatch([{key:"title",text:"Másik téma"}],parsed);
 assert.deepEqual(publisherTranscriptMatch(miss,a,t,ids),{ok:true,fields:[PUBLISHER_TRANSCRIPT_FIELD]});
 assert.equal(publisherTranscriptMatch(miss,b,t,ids).ok,false);
 assert.equal(publisherTranscriptMatch(miss,a,null,ids).ok,false);
 const title=exactPhraseMatch([{key:"title",text:"Hajós András interjú"}],parsed);
 assert.deepEqual(publisherTranscriptMatch(title,a,t,ids),title);
 assert.equal(PUBLISHER_TRANSCRIPT_LABEL,"Pontos egyezés a kiadói átiratban");
});
test("deployed edge branch uses only safe RPC and existing visibility hydrator",()=>{
 const edge=readFileSync(new URL("../supabase/functions/search-hybrid/index.ts",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../src/pages/SearchPage.tsx",import.meta.url),"utf8");
 const sql=readFileSync(new URL("../supabase/migrations/20261227113000_publisher_transcript_exact_search.sql",import.meta.url),"utf8");
 assert.match(edge,/rpc\("search_publisher_transcript_exact_v1"/);
 assert.match(edge,/eps = visibleEpisodes\(hydrated.flatMap/);
 assert.match(edge,/\.filter\(\(e\) => isAcceptedHungarianPodcast\(e.podcasts\)\)/);
 assert.match(edge,/publisher_transcript_exact_enabled: false/);
 assert.match(edge,/transcriptFailed \? new Set<string>\(\)/);
 assert.match(edge,/!exactQuery\.hasExact && !isBot && !trustedAgent && !\(await takePublicAiCall/);
 assert.match(ui,/const cached = initial && !exactQuery\.hasExact \? readSearchResultsCache/);
 assert.match(ui,/if \(!exactQuery\.hasExact\) writeSearchResultsCache/);
 assert.match(ui,/if \(!exactQuery\.hasExact && mapped\.length >= 1\)/);
 assert.match(ui,/if \(!exactQuery\.hasExact && rankedPs\.length === 0/);
 assert.match(ui,/const exactLabel = typeof e\.exact_match\?\.label === "string"/);
 // SQL contracts: live runtime verification in the companion PGlite test.
 for(const re of [
 /REVOKE ALL ON TABLE public.episode_transcript_lexical_chunks FROM PUBLIC,anon,authenticated/,
 /WITH latest AS MATERIALIZED/,
 /ORDER BY tr.episode_id,tr.updated_at DESC NULLS LAST,tr.created_at DESC NULLS LAST,tr.id DESC/,
 /t.rights_status='rss_public_index_only' AND t.public_display IS FALSE/,
 /t.content_hash=encode\(sha256\(convert_to\(t.transcript,'UTF8'\)\),'hex'\)/,
 /ARRAY\['publisher_rss_transcript'\]/,
 /c.transcript_id=cur.transcript_id AND c.transcript_content_hash=cur.content_hash/,
 /strpos\(/,
 /RETURNS TABLE\(episode_id uuid\)/,
 /publisher_transcript_exact_staging_ref/,
 /REVOKE ALL ON FUNCTION public.search_publisher_transcript_exact_v1\(text\[\],integer\) FROM PUBLIC,anon,authenticated/
 ]) assert.match(sql,re);
});
