// Publisher-only evidence for pre-judge candidate scheduling. A derived summary
// or SEO title cannot become evidence supporting its own classification.
export const TOPIC_CANDIDATE_EVIDENCE_POLICY = 'topic-publisher-candidate-v3';

export function topicPublisherText(e: {title?:string|null;description?:string|null;[key:string]:unknown}): string {
  const clean=(x:unknown)=>String(x??'').replace(/<[^>]+>/g,' ').replace(/\s+/gu,' ').trim();
  return [clean(e.title),clean(e.description)].filter(Boolean).join('\n');
}
export function topicCandidateDisposition(source:string,text:string,positive:boolean,negative:boolean) {
  // Both positive and negative hints are merely retrieval signals. Absence of a
  // positive term is not proof of irrelevance (inflections/aliases/semantic topics).
  if(!text.trim())return null;
  if(positive||negative||source==='current_map'){
    return {status:'needs_review',confidence:positive?0.5:0.3,
      reason_hu:negative&&!positive?'Negatív kulcsszó jelzés; önmagában nem kizárás.':null};
  }
  return null;
}
export function topicCandidateFingerprintInput(episodeId:string,topicId:string,text:string):string {
  // Hash all publisher text, not only the first 500 characters.
  return JSON.stringify([TOPIC_CANDIDATE_EVIDENCE_POLICY,episodeId,topicId,text]);
}
