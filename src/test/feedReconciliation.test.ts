import { describe, expect, it } from "vitest";
import { releasedFeedItems, titlePublishedKey, feedReconciliationStatus, verifiedNativePlaylistFeed } from "../../supabase/functions/_shared/feed-reconciliation";
import { parseFeed } from "../../supabase/functions/_shared/rss";

describe("registered publisher feed reconciliation", () => {
  it("accepts only registered HTTPS native playlist feeds, not arbitrary visitor URLs", () => {
    const feed = "https://www.youtube.com/feeds/videos.xml?playlist_id=PL3vWFUHgGQ9NNC5xVyzeyYJTCpVX1TPYc";
    expect(verifiedNativePlaylistFeed(feed)).toBe(feed);
    expect(verifiedNativePlaylistFeed("http://127.0.0.1/feed")).toBeNull();
    expect(verifiedNativePlaylistFeed(`${feed}&redirect=https://example.org`)).toBeNull();
  });
  it("keeps native publisher descriptions without inventing an audio enclosure", () => {
    const [item] = parseFeed('<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>yt:video:Nkya3PEnza0</id><title>JUHI x FAM FLEX #27</title><published>2026-11-22T17:00:35Z</published><link rel="alternate" href="https://www.youtube.com/watch?v=Nkya3PEnza0"/><media:description>Mai vendégem Farkas Attila Márton.</media:description></entry></feed>');
    expect(item.description).toBe("Mai vendégem Farkas Attila Márton.");
    expect(item.audio_url).toBe("");
    expect(item.published).toBe("2026-11-22T17:00:35.000Z");
  });
  it("never treats an unavailable lookup as proof of a current catalogue", () => {
    expect(feedReconciliationStatus(0, true)).toBe("unverified");
    expect(feedReconciliationStatus(2, false)).toBe("missing_items");
    expect(feedReconciliationStatus(0, false)).toBe("in_sync");
  });
  it("filters future and permanently excluded episodes before selecting newest", () => {
    const podcastId = "2ebf836e-eaa3-40b2-8feb-0323295dba3b";
    const guid = "02e72bdf-103f-5c74-8611-ec5c4a4d1228";
    const items = [
      { title: "removed", guid, published: "2026-11-30T00:00:00Z" },
      { title: "future", guid: "future", published: "2026-12-02T00:00:00Z" },
      { title: "released", guid: "released", published: "2026-12-01T00:00:00Z" },
    ];
    expect(releasedFeedItems(items, [{ podcast_id: podcastId, guid, asset_id: null, old_slug: null }], podcastId, Date.parse("2026-12-01T11:51:00Z")).map(item => item.guid)).toEqual(["released"]);
  });
  it("recognizes the same timestamp and title across RSS and database representations", () => {
    expect(titlePublishedKey(" Gyárat nyitunk | Saját Tőke ", "2026-11-24T16:31:17Z")).toBe(titlePublishedKey("gyárat nyitunk | saját tőke", "2026-11-24T16:31:17+00:00"));
    expect(titlePublishedKey("JUHI X VÁLYI 😎 Csípőből reagálunk  🔥 FLEX #01", "2026-05-12T12:20:23Z")).toBe(titlePublishedKey("JUHI x VÁLYI 😎 Csípőből reagálunk 🔥 FLEX #01", "2026-05-12T12:20:23+00:00"));
  });
});