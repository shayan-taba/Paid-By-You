import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteFooter } from "./SiteFooter";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("SiteFooter", () => {
  it("groups its links under labelled headings", () => {
    vi.stubEnv("DONATE_URL", "");
    vi.stubEnv("SOURCE_CODE_URL", "");
    render(<SiteFooter />);
    for (const heading of ["About", "Data", "For MP offices", "Support"]) {
      expect(screen.getByRole("list", { name: heading })).toBeTruthy();
    }
    const data = screen.getByRole("list", { name: "Data" });
    expect(within(data).getByRole("link", { name: "Download the data" }).getAttribute("href")).toBe(
      "/data",
    );
  });

  it("keeps the CC BY attribution and a link to the full credits", () => {
    render(<SiteFooter />);
    expect(screen.getByText(/Member records use Parliamentary Service data/)).toBeTruthy();
    const licence = screen.getByRole("link", { name: /CC BY 4\.0/ });
    expect(licence.getAttribute("href")).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(
      screen.getByRole("link", { name: "All sources and licences" }).getAttribute("href"),
    ).toBe("/method#sources");
  });

  it("shows the contact email as a mailto link in the first column", () => {
    vi.stubEnv("DISCLOSURE_CONTACT", "hello@example.nz");
    render(<SiteFooter />);
    const email = screen.getByRole("link", { name: "hello@example.nz" });
    expect(email.getAttribute("href")).toBe("mailto:hello@example.nz");
  });

  it("hides the contact email when DISCLOSURE_CONTACT is blank", () => {
    vi.stubEnv("DISCLOSURE_CONTACT", "");
    render(<SiteFooter />);
    expect(screen.queryByRole("link", { name: /@/ })).toBeNull();
  });

  it("hides the donation link when DONATE_URL is blank", () => {
    vi.stubEnv("DONATE_URL", "");
    render(<SiteFooter />);
    expect(screen.queryByRole("link", { name: /Buy me a coffee/ })).toBeNull();
    expect(screen.getByRole("link", { name: "How it's funded" })).toBeTruthy();
  });

  it("shows the donation link as an external link when DONATE_URL is set", () => {
    vi.stubEnv("DONATE_URL", "https://buymeacoffee.com/paidbyyounz");
    render(<SiteFooter />);
    const support = screen.getByRole("list", { name: "Support" });
    const link = within(support).getByRole("link", { name: /Buy me a coffee/ });
    expect(link.getAttribute("href")).toBe("https://buymeacoffee.com/paidbyyounz");
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
