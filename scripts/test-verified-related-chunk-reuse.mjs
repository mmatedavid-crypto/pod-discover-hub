import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sql=readFileSync(new URL("../supabase/migrations/20261227123000_verified_related_chunk_reuse.sql",import.meta.url),"utf8");
const main=sql.split("CREATE OR REPLACE FUNCTION public.get_related_episodes_by_embedding")[1];
const routes=main.split("CREATE OR REPLACE FUNCTION public.similar_episodes");
assert.equal(routes.length,2);
for(const route of routes){
 assert.match(route,/chunk_cand AS \(SELECT \* FROM public\.verified_related_chunk_candidates_v1\(p_episode_id\)\)/);
 assert.match(route,/chunk_cand AS \(SELECT NULL::uuid AS eid,NULL::uuid AS pid,NULL::double precision AS sim WHERE false\)/);
 assert.doesNotMatch(route,/FROM episode_chunks/);
 assert.match(route,/FROM episode_embeddings ee WHERE/);
 assert.match(route,/recommendation_empty_fallback/);
 assert.match(route,/hnsw\.max_scan_tuples', '4000'/);
 assert.match(route,/recommendation_is_compatible_v2/);
}
const helper=sql.split("CREATE OR REPLACE FUNCTION public.get_related_episodes_by_embedding")[0];
for(const x of ["c.chunk_idx=0","c.chunk_count=1","c.timestamp_start_seconds IS NULL","ct.quality_status IN ('valid','valid_short')","ct.source_type='rss'","ct.source_hash IN","c.content_hash=encode","c.content='PODCAST: '||p.title","episode_clean_text_quarantine","episode_cards ec","p.language_decision='accept_hungarian'","NOT COALESCE(e.is_prefetch_placeholder,false)","e.audio_manual_override","LIMIT 800","LIMIT 40","z.similarity>=0.82","overlap_words)>=2","REVOKE ALL ON FUNCTION public.verified_related_chunk_candidates_v1(uuid) FROM PUBLIC,anon,authenticated","GRANT EXECUTE ON FUNCTION public.verified_related_chunk_candidates_v1(uuid) TO service_role","RETURNS TABLE(eid uuid,pid uuid,sim double precision)","value->'enabled'='true'::jsonb","THEN RETURN; END IF;"]) assert.ok(helper.includes(x),x);
assert.doesNotMatch(helper,/^SET hnsw\./m,"Cold migration must not assign extension GUCs");
assert.doesNotMatch(helper,/INSERT INTO app_settings|UPDATE app_settings|CREATE EXTENSION|http[s]?:\/\//i);
assert.match(sql,/Existing related route changed; rebase guard before applying/);
console.log("verified chunk and unchanged baseline route structure: all assertions passed (static only)");