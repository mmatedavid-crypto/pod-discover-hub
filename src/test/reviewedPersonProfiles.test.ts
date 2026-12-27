import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { REVIEWED_PERSON_PROFILES, getReviewedPersonProfile } from "../../supabase/functions/_shared/reviewed-person-profiles";
import { formatPersonPage } from "../../supabase/functions/_shared/person-page-copy";

const example = REVIEWED_PERSON_PROFILES[0];
const person = { id: example.personId, slug: example.slug, name: example.name, is_public: true, is_indexable: true, identity_ambiguous: false, identity_status: "normal", activation_status: "active", ai_review_status: "reviewed" };
const anchor = { id: example.anchorEpisodeId, verified: true, role_type: example.anchorRole, mention_type: example.anchorMentionType };

describe("source-reviewed person page editorial context", () => {
  it("uses only the exact identity and a current verified relationship", () => {
    expect(getReviewedPersonProfile(person, [anchor])).toBe(example);
    for (const patch of [{id:"other"}, {slug:"other"}, {name:"other"}, {identity_ambiguous:true}, {is_public:false}, {is_indexable:false}, {identity_status:"merged_into"}, {identity_status:"split_resolved"}, {activation_status:"inactive"}, {activation_status:"public_noindex"}, {ai_review_status:"needs_human_review"}, {ai_review_status:"duplicate_candidate"}, {ai_recommended_action:"hide"}, {needs_human_review_identity:true}]) {
      expect(getReviewedPersonProfile({...person,...patch}, [anchor])).toBeNull();
    }
    for (const patch of [{id:"other"}, {verified:false}, {role_type:"participant"}, {mention_type:"guest"}]) {
      expect(getReviewedPersonProfile(person, [{...anchor,...patch}])).toBeNull();
    }
    expect(getReviewedPersonProfile(person, [])).toBeNull();
    expect(getReviewedPersonProfile(person, [...Array.from({length:40},()=>({id:"unrelated"})),anchor])).toBeNull();
  });
  it("keeps claims and standalone search description dated/source-linked, unique IDs and safe HTTPS URLs", () => {
    expect(new Set(REVIEWED_PERSON_PROFILES.map(p=>p.personId)).size).toBe(REVIEWED_PERSON_PROFILES.length);
    for(const p of REVIEWED_PERSON_PROFILES) {
      expect(p.description.length).toBeLessThanOrEqual(160);
      expect(p.claims.length).toBeGreaterThan(0);
      expect(p.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for(const c of p.claims) {
        const url=new URL(c.sourceUrl);
        expect(url.protocol).toBe("https:");
        expect(url.hostname).not.toContain("podiverzum");
        expect(c.text.length).toBeGreaterThan(40);
        expect(c.sourceDate).toMatch(/^\d{4}-\d{2}(-\d{2})?$/);
        expect(c.sourceDate <= p.reviewedAt).toBe(true);
      }
    }
  });
  it("preserves the existing Csernus profile through exact verified-anchor transfer only", () => {
    const source = REVIEWED_PERSON_PROFILES.find(p => p.personId === "4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4")!;
    expect(source.slug).toBe("dr-csernus-imre");
    const canonical = { ...person, id: "d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be", slug: "csernus-imre", name: "Csernus Imre" };
    const exactAnchor = { id: source.anchorEpisodeId, verified: true, role_type: source.anchorRole, mention_type: source.anchorMentionType };
    expect(getReviewedPersonProfile(canonical, [])).toBeNull();
    expect(getReviewedPersonProfile(canonical, [{...exactAnchor, verified:false}])).toBeNull();
    expect(getReviewedPersonProfile(canonical, [{...exactAnchor, role_type:"subject"}])).toBeNull();
    expect(getReviewedPersonProfile({...canonical,id:"unrelated"}, [exactAnchor])).toBeNull();
    const transferred = getReviewedPersonProfile(canonical, [exactAnchor]);
    expect(transferred).toEqual({...source,personId:canonical.id,slug:canonical.slug,name:canonical.name});
    expect(transferred?.claims).toBe(source.claims);
    expect(getReviewedPersonProfile({...person,id:source.personId,slug:source.slug,name:source.name},[exactAnchor])).toBe(source);
    expect(getReviewedPersonProfile({...person,id:source.personId,slug:source.slug,name:source.name,identity_status:"merged_into",is_public:false},[exactAnchor])).toBeNull();
    expect(getReviewedPersonProfile(canonical, [])).toBeNull();
  });
  it("shares description between visitor and prerender and does not invent a participant role", () => {
    const active = getReviewedPersonProfile(person,[anchor]);
    const input = { personId:person.id,name:person.name,count:1,episodes:[{...anchor,title:"HangAdó"}] };
    const copy = formatPersonPage({...input,reviewedProfile:active});
    expect(copy.description).toBe(example.description);
    expect(copy.title).toContain(example.label);
    expect(copy.relation).toBe("subject");
    expect(copy.intro).not.toContain("vendégként");
    expect(formatPersonPage({...input, personId:"other",reviewedProfile:active}).reviewedProfile).toBeNull();
    expect(formatPersonPage(input).reviewedProfile).toBeNull();
  });
  it("both public consumers use exact same helper and render claim-local sources", () => {
    const visitor = readFileSync("src/pages/PersonDetailPage.tsx","utf8");
    const crawler = readFileSync("supabase/functions/prerender/index.ts","utf8");
    expect(visitor).toContain("reviewedProfile: getReviewedPersonProfile(p, rows)");
    expect(crawler).toContain("reviewedProfile: getReviewedPersonProfile(person, pageRows)");
    for (const code of [visitor,crawler]) {
      expect(code).toContain("claim.sourceUrl");
      expect(code).toContain("claim.sourceLabel");
      expect(code).toContain("claim.sourceDate");
      expect(code).toContain("claim.text");
      expect(code).toContain("needs_human_review_identity");
    }
  });
});
