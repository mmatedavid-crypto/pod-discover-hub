import {EDITORIAL_VERSION, protectedEpisode, noEditorialSource} from '../../supabase/functions/_shared/episode-editorial.ts';
import {episodeSources,inputHash} from '../../supabase/functions/_shared/seo-prompt.ts';
import {literaryFallbackFields,literaryPlain} from '../../supabase/functions/_shared/literary-author-title.ts';
import {checkEpisodeSummary} from '../../supabase/functions/_shared/episode-summary-guard.ts';
// Node CLI only. The existing deterministic cleaner imports Deno helpers. Never expose gateway keys.
globalThis.Deno={env:{get:()=>undefined}};
const {decideCleanText,validateCleanOutput}=await import('../../supabase/functions/_shared/clean-text-validation.ts');
delete globalThis.Deno;
const version = 'legacy-openai-1';
const years = s => s.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g) || [];
const norm = s => literaryPlain(s).toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
// Offline only. This function never calls an enrichment runner.
export async function inspect(e) {
  if (!e.id || typeof e.title!=='string' || typeof e.ai_summary!=='string' ||
      !['ai_summary_source','is_prefetch_placeholder','cleaner_method','quality_status','tid','protection'].every(k=>Object.hasOwn(e,k))) {
    throw Error('Hiányos export');
  }
  const a=e.ai_summary, show=e.show||'', raw=literaryPlain(e.description);
  const shield=protectedEpisode({...e,entity_extraction_evidence:{source:e.protection}},false);
  const key=await inputHash(JSON.stringify([version,EDITORIAL_VERSION,e.id,a,e.title,e.display_title,show,e.description,e.published_at,e.has_row??(e.cleaner_method!=null||e.clean_hash!=null),e.clean_hash,e.quality_status,e.cleaner_method,e.cleaned_text,e.tid,e.transcript_hash,e.transcript,e.ai_summary_source,e.protection,e.is_prefetch_placeholder,e.podcast_id]));
  const item={id:e.id,key,version,policy:EDITORIAL_VERSION,transcriptId:e.tid??null};
  if(shield!=='existing_summary'||literaryFallbackFields(e,show)) {
    return {...item,stage:'protected',reason:shield==='existing_summary'?'literary':shield};
  }
  // A readEditorialInput feltételei. A nyers RSS külön diagnosztikai ágban marad.
  const approved=e.clean_hash && String(e.cleaner_method).startsWith('deterministic_v4') && ['valid','valid_short'].includes(e.quality_status);
  const clean=approved?(e.cleaned_text||'').trim():'';
  const hasRow=e.has_row??(e.cleaner_method!=null||e.clean_hash!=null);
  const f=episodeSources({...e,display_title:null,clean_text:clean,description:clean||(hasRow?'':raw)},show,e.transcript);
  const missing=noEditorialSource(f);
  const local=missing && hasRow && e.quality_status==null ? decideCleanText({raw:e.description||''}) : null;
  const draft=local?.action==='write' && ['valid','valid_short'].includes(validateCleanOutput(e.description||'',local.text).status)?local.text:'';
  const diag=missing?episodeSources({...e,display_title:null,description:draft,clean_text:draft},show,e.transcript):f;
  const mode=missing?(noEditorialSource(diag)?'no_source':'offline_rss'):'policy_window';
  const spans=[diag.description,diag.transcript].filter(Boolean);
  // Teljes ablak mint lehetséges bizonyíték. Nem állítunk elő utólagos írói önellenőrzést.
  const guard=noEditorialSource(diag)?{decision:'unknown',reason:'no_episode_source'}:checkEpisodeSummary(diag,a,spans);
  const flags=[];
  const src=[e.title,raw,clean,e.transcript||''].join('\n');
  const sy=years(src.replace(/(?<!\d)((?:19|20)\d\d)([01]\d[0-3]\d)(?!\d)/g,'$1 $2'));
  const titleDate=e.title.match(/(20\d\d)\.(\d{1,2})\.(\d{1,2})/u);
  if(titleDate && e.published_at && titleDate.slice(1).map(x=>x.padStart(2,'0')).join('-')!==String(e.published_at).slice(0,10))flags.push('date_conflict');
  if (years(a).some(y=>!sy.includes(y))) flags.push('year_missing');
  if (/(?:19|20)\d{2}\.\s+\p{L}+ \d{1,2}-(?:i|ei|ai) adás/iu.test(a) && !/ismétl|archív/iu.test(a+' '+raw) && years(e.title).length && years(a)[0]!==years(e.title)[0]) flags.push('broadcast_year');
  if (/korábbi|egykori|volt /iu.test(raw) && !/korábbi|egykori|volt /iu.test(a) && /miniszter|elnök|igazgató/iu.test(a)) flags.push('former_role');
  if (/(?:^|[^\p{L}])(?:felolvas(?:ó|sa|ta|ás)|mesélő\s*:)/iu.test(src) && /vendég|interjú/iu.test(a)) flags.push('reader_guest');
  if (/előző év|tavaly|óévből/iu.test(raw) && years(a).includes(String(e.published_at||'').slice(0,4))) flags.push('relative_year');
  if (/próbált|igyekezt/iu.test(raw) && /mentesen|biztosan|garantált/iu.test(a)) flags.push('certainty');
  if (/(?:előző|korábbi) adás/iu.test(diag.transcript)) flags.push('other_episode');
  for(const m of a.matchAll(/:\s+([^,:;.?!]{4,70}?)\s+című/giu)){
    const short=norm(m[1]);
    if(short && clean.split('\n').some(x=>norm(x).includes(short+' ')&&/^\s*\d+:\d+/.test(x))) flags.push('title_cut');
  }
  if(norm(a)===norm(e.title)||norm(a)===norm(raw))flags.push('duplicate');
  const stage=mode==='no_source'?'recheck_source':flags.length?'priority':guard.decision==='pass'?'control':'review';
  return {...item,stage,diagnostic:mode,guard:guard.reason,flags:[...new Set(flags)],
    // Full raw descriptions are not sent. Use selected source windows only.
    payload:mode==='no_source'?null:{
      show, title:e.title, published:e.published_at?.slice(0,10)??'',
      description:diag.description, transcript:diag.transcript, summary:a
    }};
}
