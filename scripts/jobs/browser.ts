/**
 * A real Chromium for reading parliament.nz and data.govt.nz from my own machines. Both
 * sites sit behind bot protection that challenges data-centre and script traffic; a normal
 * browser on a home connection usually gets straight through.
 */
import { chromium, type Page } from "@playwright/test";

export async function withBrowser<T>(headed: boolean, fn: (page: Page) => Promise<T>): Promise<T> {
  const browser = await chromium.launch({ headless: !headed });
  try {
    const page = await browser.newPage({ locale: "en-NZ", timezoneId: "Pacific/Auckland" });
    return await fn(page);
  } finally {
    await browser.close();
  }
}

/** Loads a URL and returns the final HTML, retrying once in case a challenge page ran first. */
export async function getHtml(page: Page, url: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const res = await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
    if (res?.ok() && !(await isChallenge(page))) return page.content();
    if (attempt === 2)
      throw new Error(`${new URL(url).host} answered ${res?.status() ?? "nothing"}`);
    await page.waitForTimeout(5_000);
  }
}

/** Loads a JSON URL in the browser and parses it. */
export async function getJson(page: Page, url: string): Promise<unknown> {
  await getHtml(page, url);
  const text = await page.evaluate("document.body.innerText");
  try {
    return JSON.parse(String(text));
  } catch {
    throw new Error(`${new URL(url).host} did not return JSON (blocked?)`);
  }
}

async function isChallenge(page: Page): Promise<boolean> {
  const html = await page.content();
  return /_Incapsula_Resource|Request unsuccessful/i.test(html) && html.length < 20_000;
}
