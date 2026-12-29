import test from "node:test";
import assert from "node:assert/strict";
import { hasPodcastMediaEvidence, canAutoRecoverFeed, filterGondolaNewsCandidates, GONDOLA_NEWS_PODCAST_ID } from "../supabase/functions/_shared/rss-recovery-media-evidence.ts";
const rss = (item) => '<rss><channel><title>Gondola.hu</title><item>'+item+'</item></channel></rss>';
test("news article, image enclosure and fake CDATA references do not permit auto replacement", () => {
  for (const xml of [rss('<guid>https://gondola.hu/hirek/322567</guid><link>https://gondola.hu/hirek/lottoszamok-322567</link>'), rss('<enclosure url="https://example.test/a.jpg" type="image/jpeg"/>'), rss('<description><![CDATA[<enclosure url="https://example.test/a.mp3" type="audio/mpeg"/>]]></description>'), rss('<!--<enclosure url="https://example.test/a.mp3" type="audio/mpeg"/>-->'), '<rss><item><enclosure url="https://example.test/a.mp3" type="audio/mpeg"/>', rss('<enclosure url="https://example.test/article" type="text/html"/>')]) {
    assert.equal(hasPodcastMediaEvidence(xml), false);
    assert.equal(canAutoRecoverFeed(.99,hasPodcastMediaEvidence(xml)),false);
  }
});
test("real RSS audio/video, generic audio enclosure and Atom enclosure accepted", () => {
  for (const xml of [rss('<enclosure url="https://example.test/media" type="audio/mpeg"/>'), rss('<enclosure url="https://example.test/video" type="video/mp4"/>'), rss('<enclosure url="https://example.test/file.mp3?source=rss" type="application/octet-stream"/>'), '<feed><entry><link rel="enclosure" href="https://example.test/media" type="audio/mpeg"/></entry></feed>',rss('<media:content url="https://example.test/video" type="video/webm"/>')]) {
    assert.equal(hasPodcastMediaEvidence(xml), true);
    assert.equal(canAutoRecoverFeed(.85,true),true);
  }
});
test("ordinary article / link-only / video-linked feeds stay eligible for manual review only", () => {
  assert.equal(hasPodcastMediaEvidence(rss('<link>https://www.youtube.com/watch?v=example</link>')),false);
  assert.equal(canAutoRecoverFeed(.90,false),false);
  assert.equal(canAutoRecoverFeed(.849,true),false);
  assert.equal(canAutoRecoverFeed(NaN,true),false);
});

test("Gondola exact source articles are omitted before chunk upsert, real media and unrelated feeds survive", () => {
  const article = {guid:"https://gondola.hu/hirek/322585",audio_url:null};
  const oldArticle = {guid:"http://gondola.hu/cikkek/1234",audio_url:" "};
  const audio = {guid:"https://gondola.hu/hirek/322586",audio_url:"https://gondola.hu/a.mp3"};
  const podcast = {guid:"https://gondola.hu/podcast/1234",audio_url:null};
  const youtube = {guid:"yt:video:abcdefghijk",audio_url:null};
  const source = [article, oldArticle, audio, podcast, youtube];
  assert.deepEqual(filterGondolaNewsCandidates(GONDOLA_NEWS_PODCAST_ID,source),[audio,podcast,youtube]);
  assert.equal(filterGondolaNewsCandidates("unrelated",source),source);
  assert.equal(source.length,5);
});
