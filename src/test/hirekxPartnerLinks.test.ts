import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");

describe("HIREKX partner links", () => {
  const renderer = read("supabase/functions/prerender/index.ts");
  it("uses visible direct anchors on the home and about pages and the corresponding prerender HTML", () => {
    const href = 'href="https://hirekx.hu/"';
    expect(read("src/pages/Index.tsx")).toContain(href);
    expect(read("src/pages/AboutPage.tsx")).toContain(href);
    expect(read("src/pages/AboutPage.tsx")).toContain('id="partnerek"');
    expect(read("src/components/SiteFooter.tsx")).toContain('href="/rolunk#partnerek"');
    expect(renderer.split(href).length - 1).toBe(2);
    expect(renderer).toContain('id="partnerek"');
  });
  it("limits pilot deep links to the verified topic and person, in both renderers", () => {
    const topic = 'topic.slug === "mesterseges-intelligencia"';
    const person = 'person.id === "67e078d8-a704-4236-bfac-201923b15ae8"';
    for (const [source, condition, href] of [
      [read("src/pages/TopicDetailPage.tsx"), topic, 'href="https://hirekx.hu/tag/mesterseges-intelligencia"'],
      [read("src/pages/PersonDetailPage.tsx"), person, 'href="https://hirekx.hu/tag/ruff-balint"'],
    ]) {
      expect(source).toContain(condition);
      expect(source).toContain(href);
      expect(renderer).toContain(condition);
      expect(renderer).toContain(href);
    }
  });
});
