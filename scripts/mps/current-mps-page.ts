/**
 * Loads the parliament.nz current MPs page and reads its rows.
 *
 * Runs on my own machines with a real Chromium. If it's still blocked, save the page from a
 * normal browser (File > Save Page As, "HTML only") and pass --html instead.
 */
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import {
  assertPlausible,
  CURRENT_MPS_URL,
  extractCurrentMps,
  type CurrentMp,
} from "../../src/lib/data/parliament-nz";
import { getHtml, withBrowser } from "../jobs/browser";

export async function loadCurrentMps(opts: {
  html?: string;
  headed?: boolean;
}): Promise<CurrentMp[]> {
  const html = opts.html
    ? await readFile(opts.html, "utf8")
    : await withBrowser(Boolean(opts.headed), (page) => getHtml(page, CURRENT_MPS_URL));
  const mps = extractCurrentMps(new JSDOM(html).window.document, CURRENT_MPS_URL);
  assertPlausible(mps);
  return mps;
}
