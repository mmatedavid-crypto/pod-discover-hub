import { parseFeed, type FeedItem } from "./rss.ts";

export const INFOSTART_NEWS_ID = "0ea2df6e-2c58-4b86-8125-26e03af56467";
export const INFOSTART_NEWS_FEED = "https://infostart.hu/24ora/rss";
export type PublisherMediaAdmission = {
  source: "infostart_news_item_v1";
  source_feed: typeof INFOSTART_NEWS_FEED;
  article_guid: string;
  evidence: "rss_enclosure" | "rss_media_content" | "rss_html_media" | "rss_html_youtube_embed";
  media_kind: "audio" | "video_file" | "youtube";
  media_url: string;
};
export type InfostartMediaItem = FeedItem & { publisherMediaAdmission: PublisherMediaAdmission; sourceYoutubeId?: string };

export function isInfostartNewsFeed(value: unknown): boolean {
  const key=String(value ?? "").trim().toLowerCase().replace(/\/+$/, "");
  return key===INFOSTART_NEWS_FEED || key==="http://infostart.hu/24ora/rss";
}

export function isInfostartNewsSource(podcastId: unknown,...urls: unknown[]): boolean {
  return podcastId===INFOSTART_NEWS_ID || urls.some(isInfostartNewsFeed);
}

function strictHttps(value: string): URL | null {
  if (!/^https:\/\//.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const u=new URL(value);
    return u.protocol==="https:" && !u.username && !u.password && !u.port ? u : null;
  } catch { return null; }
}

function articleIdentity(item: FeedItem): boolean {
  if (!item.guid || item.guid!==item.link || !/^https:\/\/infostart[.]hu\/[^#\s]+$/.test(item.link)) return false;
  const u=strictHttps(item.link);
  return !!u && u.hostname==="infostart.hu" && u.pathname!=="/" && !u.hash;
}

// Exact observed Podtrac redirect shape and publisher archive. Other publisher-owned
// assets must be real file URLs under /assets/ and explicit audio/video evidence;
// arbitrary external links, image enclosures, spoofed hosts and empty URLs fail.
function directMedia(value: string, type: string, implied?: "audio"|"video_file"): "audio"|"video_file"|null {
  const mime=type.toLowerCase().split(";")[0].trim();
  const u=strictHttps(value);
  if (!u || u.search || u.hash) return null;
  const a = /^https:\/\/dts[.]podtrac[.]com\/redirect[.]mp3\/audio[.]infostart[.]hu\/archive\/audio\/[A-Za-z0-9]+\/[A-Za-z0-9]+[.]mp3$/.test(value) ||
            /^https:\/\/audio[.]infostart[.]hu\/archive\/audio\/[A-Za-z0-9]+\/[A-Za-z0-9]+[.]mp3$/.test(value);
  const ownAssets = /^https:\/\/infostart[.]hu\/assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+[.](?:mp3|m4a|aac|ogg|opus|wav|mp4|webm|m4v)$/.test(value);
  if (!a && !ownAssets) return null;
  const kind=/\.(mp4|webm|m4v)$/.test(value) ? "video_file" : "audio";
  if (implied && implied!==kind) return null;
  if (mime) {
    if (mime==="application/octet-stream") return kind;
    if (kind==="audio" && !/^audio\/[a-z0-9.+-]+$/.test(mime)) return null;
    if (kind==="video_file" && !/^video\/[a-z0-9.+-]+$/.test(mime)) return null;
  } else if (!implied && !a) {
    // Unlabelled asset links are not enough, unlike the verified audio archive shape.
    return null;
  }
  return kind;
}

function attrs(raw: string): Record<string,string> {
  const out: Record<string,string>={};
  for (const m of raw.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g))
    if (!(m[1].toLowerCase() in out)) out[m[1].toLowerCase()]=m[3].replace(/&amp;/g,"&");
  return out;
}

function youtubeEmbed(value: string): string|null {
  const u=strictHttps(value);
  if (!u || !["www.youtube.com","youtube.com","www.youtube-nocookie.com","youtube-nocookie.com"].includes(u.hostname)) return null;
  return u.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})$/)?.[1] ?? null;
}

type Evidence = Pick<PublisherMediaAdmission,"evidence"|"media_kind"|"media_url"> & { youtubeId?: string };
function uniqueEvidence(candidates:Evidence[]):Evidence|null {
  const unique=new Map(candidates.map(x=>[x.media_kind+"|"+x.media_url,x]));
  return unique.size===1 ? [...unique.values()][0] : null;
}

function mediaEvidence(raw: string): Evidence|null {
  for(const block of raw.matchAll(/<!\[CDATA\[([^]*?)\]\]>/g)) {
    if(block[1].includes("<![CDATA[")) return null;
  }
  // Enclosure evidence must be literal structural markup, not a quoted/escaped
  // example in CDATA, comments or the article description.
  const structural=raw.replace(/<!--[^]*?-->/g,"").replace(/<!\[CDATA\[[^]*?\]\]>/g,"")
    .replace(/<(description|content:encoded|summary|content|itunes:summary)\b[^>]*>[^]*?<\/\1\s*>/gi,"");
  // Malformed nested CDATA or an unterminated description can expose a fake
  // enclosure outside its intended text context. Abstain rather than recover it.
  if (/\]\]>|<!\[CDATA\[|<(description|content:encoded|summary|content|itunes:summary)\b/i.test(structural)) return null;
  const declared:Evidence[]=[];
  for(const tag of structural.matchAll(/<(enclosure|media:content|link)\b([^>]*)>/gi)){
    const a=attrs(tag[2]), k=tag[1].toLowerCase();
    if(k==="link"&&a.rel?.toLowerCase()!=="enclosure")continue;
    const url=a.url||a.href||"", kind=directMedia(url,a.type||"");
    if(kind)declared.push({evidence:k==="media:content"?"rss_media_content":"rss_enclosure",media_kind:kind,media_url:url});
  }
  if(declared.length)return uniqueEvidence(declared);

  // Only actual media elements in publisher supplied item markup, not ordinary
  // links, quoted examples, scripts, lazy/unresolved data-src or external URLs.
  const embedded:Evidence[]=[];
  for(const block of raw.matchAll(/<(description|content:encoded|summary|content|itunes:summary)\b[^>]*>([^]*?)<\/\1\s*>/gi)){
    const html=block[2].replace(/<!\[CDATA\[([^]*?)\]\]>/g,"$1")
      .replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,"&")
      .replace(/<!--[^]*?-->/g,"").replace(/<(script|style|pre|code)\b[^>]*>[^]*?<\/\1\s*>/gi,"");
    for(const frame of html.matchAll(/<iframe\b([^>]*)>/gi)){
      const id=youtubeEmbed(attrs(frame[1]).src||"");
      if(id)embedded.push({evidence:"rss_html_youtube_embed",media_kind:"youtube",media_url:"https://www.youtube.com/watch?v="+id,youtubeId:id});
    }
    for(const media of html.matchAll(/<(audio|video)\b([^>]*)>([^]*?)<\/\1\s*>/gi)){
      const implied=media[1].toLowerCase()==="audio"?"audio":"video_file";
      const all=[attrs(media[2]),...Array.from(media[3].matchAll(/<source\b([^>]*)>/gi),x=>attrs(x[1]))];
      for(const a of all){
        const url=a.src||"",kind=directMedia(url,a.type||"",implied);
        if(kind)embedded.push({evidence:"rss_html_media",media_kind:kind,media_url:url});
      }
    }
  }
  return uniqueEvidence(embedded);
}

/** Positive-only parsing for the exact official mixed news feed. No raw HTML or
 * rejected item content is returned or persisted. An absent/ambiguous signal is
 * an unknown skip, not a permanent language or content rejection. */
export function parseInfostartNewsMediaFeed(xml: string, fallbackImage?: string): {items:InfostartMediaItem[];unproved:number} {
  const blocks:string[]=[];
  let start=-1,depth=0;
  for(const token of xml.matchAll(/<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<item\b[^>]*>|<\/item\s*>/gi)){
    const tag=token[0];
    if(tag.startsWith('<!--')||tag.startsWith('<!['))continue;
    if(/^<item\b/i.test(tag)){if(depth++===0)start=token.index!;}
    else if(depth>0&&--depth===0&&start>=0){blocks.push(xml.slice(start,token.index!+tag.length));start=-1;}
  }
  const items:InfostartMediaItem[]=[];
  let unproved=0;
  for(const raw of blocks){
    const item=parseFeed(raw,fallbackImage)[0], evidence=mediaEvidence(raw);
    if(!item||!articleIdentity(item)||!evidence){unproved++;continue;}
    const {youtubeId,...proof}=evidence;
    items.push({...item,audio_url:evidence.media_kind==="youtube"?"":evidence.media_url,
      publisherMediaAdmission:{source:"infostart_news_item_v1",source_feed:INFOSTART_NEWS_FEED,article_guid:item.guid,...proof},
      ...(youtubeId?{sourceYoutubeId:youtubeId}:{})});
  }
  return {items,unproved};
}
