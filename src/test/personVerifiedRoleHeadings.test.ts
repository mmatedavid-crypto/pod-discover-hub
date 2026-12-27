import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatPersonPage, personEpisodeRoleLabel, personRelatedListHeading } from "../../supabase/functions/_shared/person-page-copy";
import { REVIEWED_PERSON_PROFILES } from "../../supabase/functions/_shared/reviewed-person-profiles";

const guest = { verified: true, role_type:"participant", mention_type:"guest" };
const subject = { verified: true, role_type:"subject", mention_type:"subject" };
const mention = { verified: true, role_type:"mention", mention_type:"mentioned" };
const author = { verified: true, role_type:"mention", mention_type:"author" };
describe("source-verified role-specific crawler copy", () => {
  it("does not imply that discussion and mention episodes all feature a person's voice", () => {
    const rows = [guest, subject, mention];
    expect(personRelatedListHeading("Csernus Imre",rows,"episodes")).toBe("Kapcsolódó epizódok – Csernus Imre");
    expect(personRelatedListHeading("Csernus Imre",rows,"shows")).toBe("Kapcsolódó műsorok – Csernus Imre");
    expect(rows.map(e=>personEpisodeRoleLabel(e))).toEqual(["Vendég","Róla szól","Említés"]);
  });
  it("never elevates unverified links, authorship or historical subjects to present-day guests", () => {
    expect(personEpisodeRoleLabel({...guest,verified:false})).toBe("Nem igazolt kapcsolat");
    expect(personRelatedListHeading("X",[guest,{...guest,verified:false}],"episodes")).toContain("Kapcsolódó");
    expect(personEpisodeRoleLabel(guest,true)).toBe("Kapcsolódó adás");
    expect(personRelatedListHeading("X",[guest],"episodes",true)).toContain("Kapcsolódó");
    expect(personEpisodeRoleLabel(author)).toBe("Szerző");
    expect(personRelatedListHeading("X",[author],"episodes")).toBe("Epizódok, amelyekben X művei hallhatók");
    expect(personRelatedListHeading("X",[guest],"episodes")).toBe("Epizódok, amelyekben X szerepel");
  });
  it("uses complete reviewed identity labels rather than arbitrary topics whenever possible", () => {
    for(const slug of ["dario-amodei","borsos-attila","koteles-leander"]) {
      const profile=REVIEWED_PERSON_PROFILES.find(p=>p.slug===slug)!;
      expect(profile).toBeTruthy();
      const copy=formatPersonPage({personId:profile.personId,name:profile.name,count:1,episodes:[guest],reviewedProfile:profile});
      expect(copy.title).toContain(profile.label.split(",")[0]);
      expect(copy.title.length).toBeLessThanOrEqual(60);
      expect(copy.description).toBe(profile.description);
    }
  });
  it("renders the role label and both headings from the same verified RPC projection", () => {
    const crawler=readFileSync("supabase/functions/prerender/index.ts","utf8");
    expect(crawler).toContain("verified: r.verified");
    expect(crawler).toContain("personRelatedListHeading(person.name, eps, \"episodes\", historical)");
    expect(crawler).toContain("personRelatedListHeading(person.name, eps, \"shows\", historical)");
    expect(crawler).toContain("personEpisodeRoleLabel(e, historical)");
    expect(crawler).not.toContain('eps.some((e) => e.mention_role === "participant")');
  });
});
