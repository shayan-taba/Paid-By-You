/**
 * Weekly checks, run on the spare PC by the OS scheduler (see docs/setup.md):
 * 1. Has data.govt.nz published a new Member Terms CSV?
 * 2. Does the parliament.nz current MPs page still match the database?
 * Results are posted to the site, which records them, flags possible departures and
 * emails me. This machine never holds the Supabase secret key.
 *
 *   pnpm job:weekly            # headless Chromium
 *   pnpm job:weekly --headed   # if headless gets blocked
 *
 * Needs SITE_URL, CRON_SECRET and MEMBER_TERMS_DATASET_ID in .env.local.
 */
import { parseArgs } from "node:util";
import { packageUrl, parsePackage } from "../../src/lib/data/member-terms-watch";
import type { CurrentMp } from "../../src/lib/data/parliament-nz";
import { loadCurrentMps } from "../mps/current-mps-page";
import { getJson, withBrowser } from "./browser";

const { values: args } = parseArgs({
  options: {
    headed: { type: "boolean", default: false },
    html: { type: "string" }, // saved current MPs page, for testing
  },
});

const message = (err: unknown) =>
  (err instanceof Error ? err.message : String(err)).split("\n")[0]!.slice(0, 500);

async function post(path: string, body: unknown) {
  const res = await fetch(new URL(path, process.env.SITE_URL), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.CRON_SECRET}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  console.log(`${path}: ${res.status} ${await res.text()}`);
  return res.ok;
}

async function main() {
  const { SITE_URL, CRON_SECRET, MEMBER_TERMS_DATASET_ID } = process.env;
  if (!SITE_URL || !CRON_SECRET || !MEMBER_TERMS_DATASET_ID) {
    throw new Error("Set SITE_URL, CRON_SECRET and MEMBER_TERMS_DATASET_ID");
  }

  let terms;
  try {
    const version = parsePackage(
      await withBrowser(args.headed, (page) => getJson(page, packageUrl(MEMBER_TERMS_DATASET_ID))),
    );
    terms = { ok: true, version };
  } catch (err) {
    terms = { ok: false, error: message(err) };
  }

  let mps: CurrentMp[];
  try {
    mps = await loadCurrentMps({ html: args.html, headed: args.headed });
  } catch (err) {
    console.error(message(err));
    mps = []; // the site records this as a failed check and emails me once
  }

  const results = [
    await post("/api/cron/member-terms", terms),
    await post("/api/cron/current-mps", { mps }),
  ];
  if (results.includes(false)) process.exit(1);
}

main().catch((err) => {
  console.error(message(err));
  process.exit(1);
});
