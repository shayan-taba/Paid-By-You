import { describe, expect, it } from "vitest";
import { buildRobots } from "./robots-model";

describe("buildRobots", () => {
  it("closes everything before launch, with no sitemap", () => {
    expect(buildRobots("https://paidbyyou.nz", false)).toEqual({
      rules: [{ userAgent: "*", disallow: "/" }],
    });
  });
  it("keeps crawlers out of private pages and points at the sitemap after launch", () => {
    const robots = buildRobots("https://paidbyyou.nz", true);
    const rule = (Array.isArray(robots.rules) ? robots.rules : [robots.rules])[0]!;
    expect(rule.disallow).toEqual(["/office/", "/respond/", "/api/", "/admin/"]);
    expect(rule.allow).toContain("/office/terms");
    expect(robots.sitemap).toBe("https://paidbyyou.nz/sitemap.xml");
  });
});
