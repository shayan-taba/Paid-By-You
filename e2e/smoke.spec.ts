import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  "/",
  "/about",
  "/method",
  "/corrections",
  "/data",
  "/compare",
  "/compare?mp=test-mp-1&mp=test-mp-31",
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

test("compare shows the peer median, a flag and the office's words beside the figure", async ({
  page,
}) => {
  await page.goto("/compare?mp=test-mp-1&mp=test-mp-31");
  await expect(page.getByText("Over 2× the peer median").first()).toBeVisible();
  await expect(page.getByText(/Median of 24 electorate MPs/).first()).toBeVisible();
  await expect(page.getByText(/The office described \$20,000 of \$20,000/)).toBeVisible();
  // A minister that quarter isn't asked about it.
  await expect(page.getByText(/Median of 6 ministers/).first()).toBeVisible();
});

test("the expenses download carries peer medians and flags", async ({ request }) => {
  const res = await request.get("/data/expenses.csv?mp=test-mp-1&quarter=2027-q1");
  expect(res.status()).toBe(200);
  const [header, row] = (await res.text()).replace("\uFEFF", "").split("\r\n");
  const cols = header!.split(",");
  const values = row!.split(",");
  expect(values[cols.indexOf("peer_group")]).toBe("electorate MPs");
  expect(values[cols.indexOf("travel_over_2x_peer_median")]).toBe("yes");
});
