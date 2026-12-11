import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppLink } from "./AppLink";
import { ExternalLink, isExternal } from "./ExternalLink";

afterEach(cleanup);

describe("ExternalLink", () => {
  it("opens in a new tab and says so to screen readers", () => {
    render(<ExternalLink href="https://www.parliament.nz/">Parliament</ExternalLink>);
    const link = screen.getByRole("link", { name: /^Parliament\s+\(opens in a new tab\)$/ });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });
});

describe("AppLink", () => {
  it("sends links to other sites through ExternalLink", () => {
    render(<AppLink href="https://www.dia.govt.nz/">DIA</AppLink>);
    expect(screen.getByRole("link", { name: /DIA/ }).getAttribute("target")).toBe("_blank");
  });
  it("keeps links within the site in the same tab", () => {
    render(<AppLink href="/method">Method</AppLink>);
    expect(screen.getByRole("link", { name: "Method" }).getAttribute("target")).toBeNull();
  });
});

describe("isExternal", () => {
  it("is true only for http and https addresses", () => {
    expect(isExternal("https://example.org")).toBe(true);
    expect(isExternal("/mps")).toBe(false);
    expect(isExternal("mailto:a@b.nz")).toBe(false);
    expect(isExternal("#top")).toBe(false);
  });
});
