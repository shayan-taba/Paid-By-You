/**
 * Releases: what's imported, what's published, and publishing.
 *
 *   pnpm releases                       every release, newest first
 *   pnpm releases publish 3f2a9c1d      publish by id (the first 8 characters are enough)
 *   pnpm releases publish --all         publish every unpublished release that has its link
 *   pnpm releases publish 3f2a9c1d --reason "Parliament reissued the file with ..."
 *                                       a corrected version needs the reason, for /corrections
 *   pnpm releases correct --reason "..." [--mp <slug>]
 *                                       log a mistake the site made (not in the figures)
 *
 * Only published releases appear on the site. A release needs its xlsx link before it can be
 * published: add it to sources.csv in the release's folder and re-run `pnpm ingest --dir ... --commit`.
 * Publishing is meant to be permanent; a mistake is fixed by importing a corrected version.
 */
import { parseArgs } from "node:util";
import { createScriptClient, runScript } from "../lib/db";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    all: { type: "boolean", default: false },
    reason: { type: "string" },
    mp: { type: "string" },
  },
});

type Release = {
  id: string;
  source: string;
  period_start: string;
  period_end: string;
  version: number;
  xlsx_url: string | null;
  published_at: string | null;
  supersedes: string | null;
};

const db = createScriptClient();

async function load(): Promise<Release[]> {
  const { data, error } = await db
    .from("releases")
    .select("id, source, period_start, period_end, version, xlsx_url, published_at, supersedes")
    .order("period_start", { ascending: false })
    .order("source");
  if (error) throw error;
  return data as Release[];
}

async function list() {
  const releases = await load();
  if (!releases.length) return console.log("No releases imported yet.");
  const counts = await Promise.all(
    releases.map((r) =>
      db
        .from("expense_lines")
        .select("id", { count: "exact", head: true })
        .eq("release_id", r.id)
        .then(({ count }) => [r.id, count ?? 0] as const),
    ),
  );
  const figures = new Map(counts);
  for (const r of releases) {
    const state = r.published_at
      ? `published ${r.published_at.slice(0, 10)}`
      : r.xlsx_url
        ? "unpublished"
        : "unpublished, needs its link";
    console.log(
      `${r.id.slice(0, 8)}  ${r.source.padEnd(10)}  ${r.period_start} to ${r.period_end}  v${r.version}  ${state}` +
        (figures.get(r.id) ? "" : "  NO FIGURES: re-run its ingest"),
    );
  }
  const waiting = releases.filter((r) => !r.published_at);
  console.log(
    `\n${releases.length} releases, ${waiting.length} unpublished` +
      (waiting.some((r) => !r.xlsx_url)
        ? ". Add missing links in sources.csv, then pnpm ingest --dir <folder> --commit."
        : "."),
  );
}

async function publish() {
  const releases = await load();
  const wanted = opts.all
    ? releases.filter((r) => !r.published_at)
    : positionals.slice(1).map((p) => {
        const hits = releases.filter((r) => r.id.startsWith(p));
        if (hits.length !== 1) throw new Error(`${p} matches ${hits.length} releases`);
        return hits[0]!;
      });
  if (!wanted.length) {
    throw new Error("Give release ids (see pnpm releases) or --all");
  }
  const noLink = wanted.filter((r) => !r.xlsx_url && !r.published_at);
  // A release with no figures is never published (the database refuses it too). Counted per
  // release: a plain select of lines stops at the API's row cap (1,000 on hosted Supabase),
  // which once made releases with figures look empty.
  const hasLines = new Set<string>();
  for (const r of wanted) {
    const { count, error } = await db
      .from("expense_lines")
      .select("id", { count: "exact", head: true })
      .eq("release_id", r.id);
    if (error) throw error;
    if (count) hasLines.add(r.id);
  }
  const empty = wanted.filter((r) => !hasLines.has(r.id) && !r.published_at);
  let ready = wanted.filter((r) => r.xlsx_url && !r.published_at && hasLines.has(r.id));
  // A corrected version needs its reason logged first (the database checks this too).
  const corrections = ready.filter((r) => r.supersedes);
  const reason = opts.reason?.trim();
  if (corrections.length === 1 && reason) {
    const { error } = await db
      .from("corrections")
      .insert({ kind: "figures", release_id: corrections[0]!.id, reason });
    if (error) throw error;
  } else if (corrections.length) {
    ready = ready.filter((r) => !r.supersedes);
    console.log(
      `${corrections.length} not published because they correct an earlier version. Publish each on its own with --reason "what changed and why":`,
    );
    for (const r of corrections)
      console.log(`  ${r.id.slice(0, 8)}  ${r.source} ${r.period_start} v${r.version}`);
  }
  if (ready.length) {
    const { error } = await db
      .from("releases")
      .update({ published_at: new Date().toISOString() })
      .in(
        "id",
        ready.map((r) => r.id),
      )
      .is("published_at", null);
    if (error) throw error;
  }
  console.log(`${ready.length} published.`);
  if (empty.length) {
    console.log(`${empty.length} not published because they have no figures saved:`);
    for (const r of empty) console.log(`  ${r.source} ${r.period_start} to ${r.period_end}`);
    console.log("  Re-run pnpm ingest --dir <folder> --commit to save them, then publish.");
  }
  if (noLink.length) {
    console.log(`${noLink.length} not published because they have no source link yet:`);
    for (const r of noLink) console.log(`  ${r.source} ${r.period_start} to ${r.period_end}`);
  }
  if (ready.length)
    console.log("Restart pnpm dev (or wait an hour in production) to see them on the site.");
}

/** Logs a mistake the site made, such as a figure shown under the wrong MP. */
async function correct() {
  const reason = opts.reason?.trim();
  if (!reason) throw new Error('Give --reason "what was wrong and what changed"');
  let mpId: string | null = null;
  if (opts.mp) {
    const { data, error } = await db.from("mps").select("id").eq("slug", opts.mp).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error(`No MP with slug ${opts.mp}`);
    mpId = data.id as string;
  }
  const { error } = await db.from("corrections").insert({ kind: "site", mp_id: mpId, reason });
  if (error) throw error;
  console.log("Logged. It shows on /corrections within the hour (restart pnpm dev locally).");
}

async function main() {
  const [command = "list"] = positionals;
  if (command === "list") return list();
  if (command === "publish") return publish();
  if (command === "correct") return correct();
  throw new Error(`Unknown command ${command}. See the top of scripts/releases/releases.ts.`);
}

runScript(main);
