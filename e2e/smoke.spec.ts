import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  "/",
  "/about",
  "/method",
  "/corrections",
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
