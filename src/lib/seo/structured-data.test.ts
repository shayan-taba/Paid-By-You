import { describe, expect, it } from "vitest";
import { breadcrumbs, dataset, jsonLdString } from "./structured-data";

describe("structured data", () => {
  it("can't close its script tag", () => {
    const out = jsonLdString({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script>" });
  });

  it("numbers breadcrumbs from 1 with absolute addresses", () => {
    const list = breadcrumbs([
      { name: "Home", path: "/" },
      { name: "MPs", path: "/mps" },
    ]);
    expect(list.itemListElement[1]).toMatchObject({ position: 2, name: "MPs" });
    expect(list.itemListElement[1]!.item).toMatch(/\/mps$/);
  });

  it("lists each CSV as a download", () => {
    const d = dataset([{ title: "Expenses", summary: "One row per MP.", file: "expenses.csv" }]);
    expect(d.distribution).toEqual([
      expect.objectContaining({
        encodingFormat: "text/csv",
        contentUrl: expect.stringMatching(/\/data\/expenses\.csv$/),
      }),
    ]);
  });
});
