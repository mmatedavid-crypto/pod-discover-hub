import { strict as assert } from "node:assert";
import {checkEpisodeSummary as guard, checkEpisodeMetadata as meta} from "../supabase/functions/_shared/episode-summary-guard.ts";
const seed=(description,title="Tél",transcript="",show="Hírek")=>({title,description,transcript,show});
const x=seed("Kik a külső támogatók? Mi várható Gázában?","Kovács Tamás, a Nemzeti Közszolgálati Egyetem docense","","Aréna");
const ild=seed("T. Fiser Ildikó - Apróföld meséi: A mikulásmanók karácsonya","T. Fiser Ildikó - Apróföld meséi: A mikulásmanók karácsonya","","Aludj el szépen!");
const sun=seed("Mikor térül meg a napelem? Mennyi áramot termel télen?");
const person=seed("Kovács Tamás az Aréna vendége. Az új izraeli kormányról beszélget Exterde Tiborral.");
const fish=seed("Mikor ívik a ponty? Az ikrák fejlődéséről is szó lesz.","Dunai halak");
const examples=[
 ["reject",seed("T. Fiser Ildikó meséje az elszökött süteményről szól."),"T. Fiser Ildikó olvassa fel a meséjét az elszökött süteményről."],
 ["reject",seed("T. Fiser Ildikó meséje az elszökött süteményről szól."),"T. Fiser Ildikó mesél a süteményről."],
 ["reject",seed("Kis László meséje az elszökött süteményről szól."),"Kis László mesél az elszökött süteményről."],
 ["reject",seed("Az erdő sötét."),"Az erdő sötét.", ["erdő söt"]],
 ["pass",seed("Mi várható Gázában? Ki támogatja a kormányt?"),"Mi várható Gázában?",["Mi várható Gázában?"]],
 ["review",seed("A jövedelem öt év után csökkent."),"A jövedelem öt év után emelkedett."],
 ["review",seed("A kormány szerint a gazdaság növekedik."),"A gazdaság növekedik."],
 ["reject",seed("Az energia ára emelkedett."),"Az energia ára „csökkent”."],
 ["reject",seed("A házi kenyér elkészítése."),"A műsor házi kenyérkészítéssel foglalkozik, a házi kenyér ára Londonban változik."],
 ["reject",seed("Az öntözés jelentősége."),"Az öntözés jelentősége valószínűleg nő."],
 ["pass",seed("Az energia ára 20 százalékkal nőtt."),"Az energia ára 20 százalékkal nőtt."],
 ["pass",seed("Öntözés a szárazságban."),"Öntözés a szárazságban.",["Öntözés a szárazságban.".normalize("NFD")]],
 ["pass",seed("Kovács Tamás az Aréna vendége. Az új izraeli kormányról beszélget Exterde Tiborral."),"Az új izraeli kormányról beszélget Exterde Tiborral."],

 ["reject",ild,"T. Fiser Ildikó az alkotói folyamatáról beszél a műsorban."],
 ["reject",seed("","Kovács Tamás az egyetem docense"),"A műsor az oktatói munkát mutatja be."],
 ["reject",x,"Az adás egyetemi oktatói kérdéseket jár körül."],
 ["reject",x,"Kovács Tamás, a Nemzeti Közszolgálati Egyetem docense."],
 ["pass",x,"Mi várható Gázában?",["Mi várható Gázában?"]],
 ["pass",fish,"Mikor ívik a ponty?",["Mikor ívik a ponty?"]],
 ["pass",seed("Fagy várható."),"Fagy várható."],
 ["pass",seed("","Dunai halak","Kiderül, mikor ívik a ponty."),"Mikor ívik a ponty?",["mikor ívik a ponty."]],
 ["reject",sun,"Mennyi áramot termel télen 2027-ben a napelem?"],
 ["reject",sun,"Mennyi áramot termel télen a napelem Bécsben?"],
 ["reject",sun,"Mennyi áramot termel télen a napelem? Hallgasd meg!"],
 ["reject",sun,"Mikor térül meg a napelem?",[]],
 ["reject",sun,"Mikor térül meg a napelem?",["Napelem a műsorban"]],
 ["reject",sun,"Mikor térül meg a napelem?",["Mikor térül meg a napelem?",{}]],
 ["review",sun,"A napelem télen megtérül."],
 ["review",seed("A beruházás nem térül meg."),"A beruházás megtérül."],
 ["review",seed("Télen nem lesz fagy."),"Lesz fagy.",["lesz fagy."]],
 ["reject",seed("Télen lesz fagy."),"Télen nem lesz fagy."],
 ["reject",x,"Kovács Tamás az Aréna vendége. Mi várható Gázában?"],
 ["reject",seed("T. Fiser Ildikó meséje az elszökött süteményről szól."),"T. Fiser Ildikó felolvassa a meséjét az elszökött süteményről."],
 ["reject",seed("A vendég Kis Ágnes, aki a nyári szünetről mesél."),"A vendég Kiss Ágnes, aki a nyári szünetről mesél."],
 ["pass",person,"Kovács Tamás az Aréna vendége."],
 ["reject",person,"Kovács Tamás a műsorvezető. Mi várható az új izraeli kormánytól?"],
 ["review",person,"Exterde Tibor az Aréna vendége."],
 ["pass",seed("A családok energiafelhasználásáról és a téli áramszámla csökkentéséről lesz szó."),"A családok energiafelhasználása és a téli áramszámla csökkentése."],
 ["reject",seed("A gázár 20%-kal emelkedik."),"A gázár 30%-kal emelkedik."],
 ["reject",seed("Az új kormányról beszélgetnek."),"A kormányról beszélgetnek. A tél szükségességéről és az oktatói munka szépségéről is szó lesz."],
 ["reject",seed("Az új kormányról beszélgetnek."),"A kormányról beszélgetnek. A beszélgetés számos érdekes kérdést érint."],
 ["pass",seed("A készítők bemutatják Gáza helyzetét."),"Gáza helyzete."],
 ["pass",seed("Dr. Kiss János orvos a tavaszi allergiáról beszél."),"A tavaszi allergia."],
];
let fail=0;
for(const [want,f,t,e] of examples) {
 const got=guard(f,t,e??[f.description]);
 if(got.decision!==want) {console.log({want,got,t});fail++}
}
console.log("Pass",examples.length-fail,"/",examples.length)
assert.equal(meta(x, "Aréna | Kovács Tamás, a Nemzeti Közszolgálati Egyetem docense"),true);
assert.equal(meta(x, "Kovács Tamás, a Nemzeti Közszolgálati Egyetem docense"),true);
assert.equal(meta(x, "Kovács Tamás az egyetemi oktatást elemzi."),false);
assert.equal(meta(x, "Kovács Tamás 2030-ban tér vissza."),false);
assert.equal(meta(ild, "T. Fiser Ildikó az Aludj el szépen! ünnepi vendége"),false);
assert.equal(fail,0);

// Award regressions: a fact appearing elsewhere in the episode is not proof
// that it applies to the particular person, date or event in a proposed claim.
const rolesFixture = seed(
  "Kovács Tamás a vendég, Exterde Tibor a műsorvezető. Az új kormányról beszélgetnek.",
  "Kovács Tamás és Exterde Tibor", "", "Aréna"
);
for (const bad of [
  "Exterde Tibor a vendég.",
  "Kovács Tamás a műsorvezető.",
  "Kovács Tamás és Kovács Tamás beszélgetnek az új kormányról.",
]) {
  assert.equal(meta(rolesFixture, bad), false, bad);
  assert.notEqual(guard(rolesFixture, bad, [rolesFixture.description]).decision, "pass");
}
assert.equal(meta(rolesFixture, "Az új kormányról beszélgetnek."), true);
const oct = seed("2024 a korábbi támadások éve. 2026 októberében megjelent a Mistral Large 4.",
  "Fekete október", "", "Sinoa Podcast");
const wrongYear = "2024 októberében megjelent a Mistral Large 4.";
const rightYear = "2026 októberében megjelent a Mistral Large 4.";
assert.notEqual(guard(oct, wrongYear, [oct.description]).decision, "pass");
assert.equal(meta(oct, wrongYear), false);
assert.equal(guard(oct, rightYear, [oct.description]).decision, "pass");
assert.equal(meta(oct, rightYear), true);
// Historical dates that the publisher actually gives remain allowed.
assert.equal(meta(oct, "2024 a korábbi támadások éve."), true);
const compound = seed("A NemesIISSAEnguine rendszerről van szó.", "HnL464 Pulykadás", "", "Hack és Lángos");
assert.equal(guard(compound, "A NemesIISSA és Enguine rendszerekről van szó.", [compound.description]).decision, "reject");
assert.equal(meta(compound, "A NemesIISSA és Enguine rendszerekről van szó."), false);
