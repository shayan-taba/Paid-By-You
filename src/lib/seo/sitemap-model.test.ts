import { describe, expect, it } from "vitest";
import { buildSitemap, STATIC_PATHS } from "./sitemap-model";

const origin = "https://paidbyyou.nz";

describe("buildSitemap", () => {
  it("lists the fixed pages with absolute addresses, the home page without a slash", () => {
    const urls = buildSitemap(origin, [], []).map((e) => e.url);
    expect(urls).toHaveLength(STATIC_PATHS.length);
    expect(urls[0]).toBe(origin);
    expect(urls).toContain(`${origin}/office/terms`);
    expect(urls.some((u) => u.includes("/office/sign-in"))).toBe(false);
  });

  it("lists each MP and each quarter once, dated by the newest publication", () => {
    const map = buildSitemap(
      origin,
      [
        {
          slug: "jane-smith",
          spending: [
            // Parliament and DIA figures for the same quarter share one page.
            { periodEnd: "2026-09-30", publishedAt: "2026-11-02T00:00:00Z" },
            { periodEnd: "2026-09-30", publishedAt: "2026-11-20T00:00:00Z" },
            { periodEnd: "2026-06-30", publishedAt: "2026-08-01T00:00:00Z" },
          ],
        },
      ],
      [{ key: "2027-q1" }],
    );
    const own = map.filter((e) => e.url.includes("/mps/jane-smith"));
    expect(own.map((e) => e.url)).toEqual([
      `${origin}/mps/jane-smith`,
      `${origin}/mps/jane-smith/2026-q3`,
      `${origin}/mps/jane-smith/2026-q2`,
    ]);
    expect(own[0]!.lastModified).toEqual(new Date("2026-11-20T00:00:00Z"));
    expect(own[1]!.lastModified).toEqual(new Date("2026-11-20T00:00:00Z"));
    expect(own[2]!.lastModified).toEqual(new Date("2026-08-01T00:00:00Z"));
    expect(map.at(-1)).toEqual({ url: `${origin}/responses/2027-q1` });
  });

  it("gives an MP with no figures yet a page but no date", () => {
    const map = buildSitemap(origin, [{ slug: "new-mp", spending: [] }], []);
    expect(map.at(-1)).toEqual({ url: `${origin}/mps/new-mp`, lastModified: undefined });
  });
});
