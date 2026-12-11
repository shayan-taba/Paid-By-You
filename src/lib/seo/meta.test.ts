import { describe, expect, it } from "vitest";
import { pageMeta } from "./meta";

describe("pageMeta", () => {
  it("sets the canonical address and the share text", () => {
    const meta = pageMeta({ title: "MPs", description: "Every MP.", path: "/mps" });
    expect(meta.alternates).toEqual({ canonical: "/mps" });
    expect(meta.robots).toBeUndefined();
    expect(meta.openGraph).toMatchObject({
      siteName: "Paid By You",
      locale: "en_NZ",
      url: "/mps",
      title: "MPs",
      description: "Every MP.",
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: "MPs" });
    expect(meta.openGraph?.images).toEqual([
      expect.objectContaining({ url: "/opengraph-image", width: 1200, height: 630 }),
    ]);
  });

  it("hides a view from search with no canonical, but keeps its own share address", () => {
    const meta = pageMeta({
      title: "Compare Jane Smith",
      path: "/compare",
      noindex: true,
      shareUrl: "/compare?mp=jane-smith",
    });
    expect(meta.alternates).toBeUndefined();
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.openGraph).toMatchObject({ url: "/compare?mp=jane-smith" });
  });

  it("can use another page's share picture", () => {
    const meta = pageMeta({
      title: "Jane Smith, Jul–Sep 2026",
      path: "/mps/jane-smith/2026-q3",
      image: "/mps/jane-smith/opengraph-image",
    });
    expect(meta.openGraph?.images).toEqual([
      expect.objectContaining({
        url: "/mps/jane-smith/opengraph-image",
        alt: "Jane Smith, Jul–Sep 2026",
      }),
    ]);
  });

  it("can leave the site name off the title", () => {
    expect(pageMeta({ title: "Home", path: "/", absoluteTitle: true }).title).toEqual({
      absolute: "Home",
    });
  });
});
