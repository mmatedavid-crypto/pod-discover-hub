// RSS publishers use both individual lines and a single run of timestamp–title pairs.
import { parseFilmbaratokLabelFirst } from "../_shared/filmbaratok-rss-chapters.ts";

export function parseRssChapters(description?: string | null) {
  const labelFirst = parseFilmbaratokLabelFirst(description);
  if (labelFirst !== null) return labelFirst.slice(0, 20);
  const lines = (description ?? "")
    .replace(/<\/?(?:br|p|div|li)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .split(/\r\n?|\n/);
  const chapters: Array<{ ts: string; label: string; sec: number }> = [];
  const seen = new Set<number>();
  const timestamp = /(?<!\S)[(\[]?(\d{1,2}(?::[0-5]\d){1,2})[)\]]?(?:[ \t]*(?:[-–—]|:(?!\d))|(?=\s|$))/g;
  const isDelimited = (match: RegExpMatchArray) => match[0] !== match[1];
  let pendingMarker = "";
  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;
    if (pendingMarker && line.search(timestamp) !== 0) line = pendingMarker + line;
    pendingMarker = "";
    const matches = Array.from(line.matchAll(timestamp));
    // In a delimited list, a bare clock time inside a title is ordinary text.
    const bareList = matches[0]?.index === 0 && !matches.some(isDelimited);
    const markers = matches.filter(m => m.index === 0 || isDelimited(m) || bareList);

    for (const [i, marker] of markers.entries()) {
      const ts = marker[1];
      const label = line.slice(marker.index! + marker[0].length, markers[i + 1]?.index)
        .trim().replace(/\s+/g, " ");
      if (!label && i === markers.length - 1) pendingMarker = marker[0] + " ";
      const sec = ts.split(":").reduce((total, part) => total * 60 + Number(part), 0);
      if (!label || /^https?:\/\//i.test(label) || seen.has(sec)) continue;
      seen.add(sec);
      chapters.push({ ts, label: label.slice(0, 120), sec });
      if (chapters.length === 20) return chapters;
    }
  }
  return chapters;
}
