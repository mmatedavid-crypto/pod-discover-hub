// Filmbarátok publisher descriptions use a flattened label-before-time list.
// Do not try to infer this orientation for other publishers: a timestamp-first
// description may legitimately contain a clock inside a chapter title.
export type FilmbaratokChapter = { ts: string; label: string; sec: number };

// null = not this format; [] = recognized but malformed, so legacy parsing
// must not guess a shifted mapping. Validate the whole list before truncating.
export function parseFilmbaratokLabelFirst(description?: string | null): FilmbaratokChapter[] | null {
  const text = (description ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/^Filmbarátok Podcast\s+#\d+\b/i.test(text)) return null;
  const header = /\bTéma:\s*(?=[-–—]\s*Felvezető\s*\()/i.exec(text);
  if (!header) return null;
  const tail = text.slice(header.index + header[0].length)
    .split(/\s+(?:Csatolmány(?:ok)?|Patreonunk):\s*/i, 1)[0].trim();
  // Only a complete dash-labelled pair is a chapter. The first timestamp is
  // the one belonging to the preceding label, including labels with a dash
  // or a colon in the middle (e.g. Dűne - Harmadik rész).
  const out: FilmbaratokChapter[] = [];
  let offset = 0;
  while (offset < tail.length) {
    const pair = /^[-–—]\s*((?:[^()]|\([^():]{1,60}\)){2,120}?)\s*\((\d{1,2}:[0-5]\d:[0-5]\d)\)\s*/.exec(tail.slice(offset));
    if (!pair) return [];
    const label = pair[1].trim();
    const ts = pair[2];
    const sec = ts.split(":").reduce((total, part) => total * 60 + Number(part), 0);
    if (!label || label.length > 120 || /^https?:\/\//i.test(label) || (out.length ? sec <= out[out.length - 1].sec : sec !== 0)) return [];
    out.push({ ts, label, sec });
    offset += pair[0].length;
  }
  return out.length >= 2 ? out : [];
}
