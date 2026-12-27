import { describe, expect, it } from "vitest";
import { allowTopicAlias } from "../../supabase/functions/_shared/topic-alias-context";
const norm=(s:string)=>s.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
const check=(alias:string,slug:string,title:string,source:"title_match"|"ai_topic"="title_match")=>allowTopicAlias(norm(alias),slug,norm(title),source);
describe("narrow source-context guards for topic aliases",()=>{
 it("does not mistake covenants, Testaments, sports or business associations for NATO",()=>{
   for(const t of ["Az Ószövetség lényege","Isten szövetsége Ábrámmal","Nemzetközi Vívó Szövetség","Szövetségi kapitány","Mit jelent a Haas és a Toyota szövetsége?"]){
    expect(check("szövetség","nato",t)).toBe(false);expect(check("szövetség","nato",t,"ai_topic")).toBe(false);
   }
   expect(check("NATO","nato","Anatómia és egészség")).toBe(false);
 });
 it("keeps explicit military alliance and independent explicit tags",()=>{
   expect(check("szövetség","nato","A NATO új szövetségi stratégiája")).toBe(true);
   expect(check("szövetség","nato","Észak-atlanti szövetség")).toBe(true);
   expect(check("NATO","nato","NATO-tagállamok")).toBe(true);
   expect(check("NATO","nato","Külpolitikai helyzet","ai_topic")).toBe(true);
 });
 it("bishop is not a denomination; explicit Protestant evidence still works",()=>{
   expect(check("püspök","protestans-egyhazak","Fábry Kornél püspök atyával")).toBe(false);
   expect(check("püspök","protestans-egyhazak","Beer Miklós püspök atya","ai_topic")).toBe(false);
   expect(check("püspök","protestans-egyhazak","Református püspök az egyház küldetéséről")).toBe(true);
   expect(check("püspök","protestans-egyhazak","Evangélikus püspök")).toBe(true);
   expect(check("protestáns egyházak","protestans-egyhazak","Vallási beszélgetés","ai_topic")).toBe(true);
 });
 it("guards explicitly spiritual healing, not genuine or mixed clinical healing",()=>{
   expect(check("gyógyulás","egeszseg","A mi harcunk nem test és vér ellen van – Mijo Barada a Zarándok podcastben","ai_topic")).toBe(false);
   expect(check("gyógyulás","egeszseg","Lelki gyógyulás és megtérés")).toBe(false);
   expect(check("gyógyulás","egeszseg","Lelki gyógyulás és pszichológiai terápia")).toBe(true);
   expect(check("gyógyulás","egeszseg","Remény a gyógyulásban")).toBe(true);
 });
 it("does not turn a task into data, but preserves Hungarian data compounds",()=>{
   expect(check("adat","adat","Az őrálló feladata")).toBe(false);
   expect(check("adat","adat","Adatvédelem és mesterséges intelligencia")).toBe(true);
   expect(check("adat","adat","Adatok a gazdaságról")).toBe(true);
 });
 it("does not restrict unrelated topic aliases or manufacture negative decisions",()=>{
   expect(check("szövetség","sport","Magyar Vívó Szövetség")).toBe(true);
   expect(check("püspök","katolikus-egyhaz","Fábry Kornél püspök atyával")).toBe(true);
   expect(check("gyógyulás","hit-es-megteres","Lelki gyógyulás")).toBe(true);
   expect(check("film","film","Filmes ajánlók")).toBe(true);
 });
});
