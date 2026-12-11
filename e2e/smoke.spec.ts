import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  "/",
  "/about",
  "/method",
  "/corrections",
  "/data",
  "/compare",
  "/office/terms",
  "/responses",
  "/office/sign-in",
];

for (const path of pages) {
  test(`${path} loads and has no WCAG A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test("office portal redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/office");
  await expect(page).toHaveURL(/\/office\/sign-in/);
});

test("the full expenses download is a CSV with its header", async ({ request }) => {
  const res = await request.get("/data/expenses.csv");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  expect(res.headers()["content-disposition"]).toContain("paid-by-you-expenses.csv");
  expect((await res.text()).split("\r\n")[0]).toContain("mp,party,quarter");
});

test("a download with a bad quarter explains what's wrong", async ({ request }) => {
  const res = await request.get("/data/expenses.csv?quarter=Q3");
  expect(res.status()).toBe(400);
  expect(await res.text()).toContain("like 2026-q3");
});
