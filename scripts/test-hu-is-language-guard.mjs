import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {PGlite}=await import(process.env.PGLITE_MODULE);
const db=new PGlite();
const oldSource=readFileSync(new URL("./fixtures/hu-is-language-guard-baseline.sql",import.meta.url),"utf8");
const newSource=readFileSync(new URL("../supabase/migrations/20261228080000_hu_is_particle_public_text_guard.sql",import.meta.url),"utf8");
await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE readonly_codex;");
await db.exec(oldSource);
await db.exec("GRANT EXECUTE ON FUNCTION public.is_hungarianish_public_ai_text(text) TO anon,authenticated,service_role,readonly_codex;");
const inspect=async()=> (await db.query("SELECT md5(prosrc) source, proacl::text acl, proconfig::text config, provolatile, prosecdef, pg_get_userbyid(proowner) owner FROM pg_proc WHERE oid='public.is_hungarianish_public_ai_text(text)'::regprocedure")).rows[0];
const meta=await inspect(); assert.equal(meta.source,"b25d8452b8b836efdd8ff141f15343b0");
const actual=[
 ["Nekünk is WHISKYT KELLENE GYÁRTANI? 🫠",false],
 ["Csontsoványan is kövér? – Anorexia és evészavar",false],
 ["Még úgy is – Salánki István igehirdetése",true],
 ["Álmában is – 2026. 11. 08.",true],
 ["Van üzemanyag, még ha drágább is",true],
 ["Már az ókori görögök is... | Rendes Irodalomóra #2",false],
 ["Anyámtól örököltem – Szeretni is az anyánktól tanulunk meg",false]
];
const controls=[
 "Ádám Kovács is a successful entrepreneur",
 "Katalin Nagy is an expert in economics",
 "Beyoncé is famous worldwide and influential",
 "René is a great musician from France",
 "Ádám is excellent at chess",
 "Éva is successful entrepreneur",
 "Kovács Ádám is an excellent professor",
 "Még úgy is – fantastic business strategy",
 "Még úgy is – This episode explores how to grow",
 "MÉG ÚGY IS – the podcast conversation",
 "Még úgy is – Beyoncé fiancé café",
 "Még úgy is – Ana María résumé",
 "Még úgy is – Ádám is successful",
 "Még úgy is – Szép szó és English",
 "Még úgy is – Ha Salánki István igehirdetése",
 "Még úgy is\nSalánki István igehirdetése",
 "Még úgy is – Salánki István igehirdetése " + "hosszú ".repeat(20),
 "Álmában is – amazing adventure",
 "Álmában is – 2026. 11. 08. podcast",
 "Álmában is – Ha 2026",
 "Van üzemanyag, még ha drágább is in Europe",
 "Van üzemanyag, még ha drágább is amazing",
 "Van üzemanyag, még ha drágább is és is",
 "In this episode, the host discusses the latest market news.",
 "The conversation explores how viewers can learn about investing.",
 "This episode features a conversation with expert listeners.",
 "Érdekes magyar podcast a gazdasági témákról.",
 "A beszélgetés arról szól, hogyan működik a műsor.",
 "Rövid cím", "", null
];
const all=[...actual.map(x=>x[0]),...controls];
const run=async(x)=>(await db.query("SELECT public.is_hungarianish_public_ai_text($1) ok",[x])).rows[0].ok;
const before=[];for(const x of all)before.push(await run(x));
assert.deepEqual(before.slice(0,7),Array(7).fill(false));
await db.exec(newSource);
const afterMeta=await inspect();assert.notEqual(afterMeta.source,meta.source);
for(const k of Object.keys(meta).filter(x=>x!=="source"))assert.equal(afterMeta[k],meta[k],k);
const after=[];for(const x of all)after.push(await run(x));
assert.deepEqual(after.slice(0,7),actual.map(x=>x[1]));
assert.deepEqual(after.slice(7),before.slice(7));
for(const [i,x] of all.entries()) console.log(before[i]+" -> "+after[i],x);
await assert.rejects(db.exec(newSource),/source changed/);
await db.exec(oldSource);
const restored=await inspect();assert.deepEqual(restored,meta);
for(const [i,x] of all.entries()) assert.equal(await run(x),before[i],x);
await db.close();
console.log("PASS exact live baseline/amended/restore and unchanged function ACL/config; "+all.length+" fixtures");
