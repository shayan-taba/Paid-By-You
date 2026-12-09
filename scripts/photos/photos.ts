/**
 * MP photos from parliament.nz. They're excluded from Parliament's CC BY licence, so a photo
 * only appears when the global switch is on and the MP's photo_permission says how reuse was
 * cleared. Get the Parliamentary Service's permission before turning this on in production.
 *
 *   pnpm photos                                        status
 *   pnpm photos on                                     turn the global switch on
 *   pnpm photos off                                    turn it off
 *   pnpm photos allow --all --permission "<how>"       every MP with a photo URL
 *   pnpm photos allow <slug> --permission "<how>"      one MP
 *   pnpm photos revoke <slug>                          one MP
 *   pnpm photos revoke --all                           everyone
 *
 * Photo URLs are recorded by `pnpm mps:import-current` for MPs on the current MPs page.
 */
import { parseArgs } from "node:util";
import { createScriptClient, describeError } from "../lib/db";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    all: { type: "boolean", default: false },
    permission: { type: "string" },
  },
});

const db = createScriptClient();

async function status() {
  const [{ data: settings, error: sErr }, { data: mps, error: mErr }] = await Promise.all([
    db.from("site_settings").select("show_mp_photos").single(),
    db.from("mps").select("slug, photo_source_url, photo_permission"),
  ]);
  if (sErr) throw sErr;
  if (mErr) throw mErr;
  const withUrl = mps.filter((m) => m.photo_source_url);
  const allowed = withUrl.filter((m) => m.photo_permission);
  const permissions = [...new Set(allowed.map((m) => m.photo_permission as string))];
  console.log(`Global switch: ${settings.show_mp_photos ? "on" : "off"}`);
  console.log(`MPs with a photo URL: ${withUrl.length}`);
  console.log(`  with permission: ${allowed.length}`);
  for (const p of permissions) console.log(`    "${p}"`);
  const missing = mps.filter((m) => m.photo_permission && !m.photo_source_url);
  if (missing.length) {
    console.log(`Permission but no photo URL: ${missing.map((m) => m.slug).join(", ")}`);
  }
  if (!withUrl.length) console.log("No photo URLs yet. Run pnpm mps:import-current first.");
}

async function setSwitch(on: boolean) {
  const { error } = await db.from("site_settings").update({ show_mp_photos: on }).eq("id", true);
  if (error) throw error;
  console.log(`Global switch ${on ? "on" : "off"}. Restart pnpm dev to see it.`);
}

function targets() {
  const slugs = positionals.slice(1);
  if (opts.all === slugs.length > 0) throw new Error("Give MP slugs or --all (not both).");
  return slugs;
}

async function allow() {
  const permission = opts.permission?.trim();
  if (!permission) {
    throw new Error('allow needs --permission "<how reuse was cleared, by whom, when>"');
  }
  const slugs = targets();
  let query = db
    .from("mps")
    .update({ photo_permission: permission })
    .not("photo_source_url", "is", null);
  query = opts.all ? query : query.in("slug", slugs);
  const { data, error } = await query.select("slug");
  if (error) throw error;
  console.log(`${data.length} MPs allowed.`);
  const missed = slugs.filter((s) => !data.some((d) => d.slug === s));
  if (missed.length) console.log(`No photo URL (or no such MP): ${missed.join(", ")}`);
}

async function revoke() {
  const slugs = targets();
  let query = db.from("mps").update({ photo_permission: null }).not("photo_permission", "is", null);
  query = opts.all ? query : query.in("slug", slugs);
  const { data, error } = await query.select("slug");
  if (error) throw error;
  console.log(`${data.length} MPs revoked.`);
}

async function main() {
  const [command = "status"] = positionals;
  if (command === "status") return status();
  if (command === "on") return setSwitch(true);
  if (command === "off") return setSwitch(false);
  if (command === "allow") return allow();
  if (command === "revoke") return revoke();
  throw new Error(`Unknown command ${command}. See the top of scripts/photos/photos.ts.`);
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
