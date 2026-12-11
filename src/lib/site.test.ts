import { describe, expect, it } from "vitest";
import { absoluteUrl, indexable, siteUrl } from "./site";

describe("siteUrl", () => {
  it("prefers NEXT_PUBLIC_SITE_URL and drops a trailing slash", () => {
    expect(
      siteUrl({ NEXT_PUBLIC_SITE_URL: "https://paidbyyou.nz/", SITE_URL: "https://x.nz" }),
    ).toBe("https://paidbyyou.nz");
  });
  it("falls back to SITE_URL, then the dev server", () => {
    expect(siteUrl({ SITE_URL: "https://x.nz" })).toBe("https://x.nz");
    expect(siteUrl({})).toBe("http://localhost:3000");
  });
  it("builds absolute addresses", () => {
    expect(absoluteUrl("/mps", { NEXT_PUBLIC_SITE_URL: "https://paidbyyou.nz" })).toBe(
      "https://paidbyyou.nz/mps",
    );
  });
});

describe("indexable", () => {
  it("is off until SITE_INDEXABLE=true", () => {
    expect(indexable({})).toBe(false);
    expect(indexable({ VERCEL_ENV: "production" })).toBe(false);
    expect(indexable({ SITE_INDEXABLE: "1", VERCEL_ENV: "production" })).toBe(false);
  });
  it("is on for production, and off for previews even when switched on", () => {
    expect(indexable({ SITE_INDEXABLE: "true", VERCEL_ENV: "production" })).toBe(true);
    expect(indexable({ SITE_INDEXABLE: "true" })).toBe(true);
    expect(indexable({ SITE_INDEXABLE: "true", VERCEL_ENV: "preview" })).toBe(false);
  });
});
