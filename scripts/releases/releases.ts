/**
 * Releases: what's imported, what's published, and publishing.
 *
 *   pnpm releases                       every release, newest first
 *   pnpm releases publish 3f2a9c1d      publish by id (the first 8 characters are enough)
 *   pnpm releases publish --all         publish every unpublished release that has its link
 *
 * Only published releases appear on the site. A release needs its xlsx link before it can be
 * published: add it to sources.csv in the release's folder and re-run `pnpm ingest --dir ... --commit`.
 * Publishing is meant to be permanent; a mistake is fixed by importing a corrected version.
 */
import { parseArgs } from "node:util";
import { createScriptClient, describeError } from "../lib/db";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: { all: { type: "boolean", default: false } },
});

type Release = {
  id: string;
  source: string;
  period_start: string;
  period_end: string;
  version: number;
  xlsx_url: string | null;
  published_at: string | null;
};

const db = createScriptClient();

async function load(): Promise<Release[]> {
  const { data, error } = await db
    .from("releases")
    .select("id, source, period_start, period_end, version, xlsx_url, published_at")
    .order("period_start", { ascending: false })
    .order("source");
  if (error) throw error;
  return data as Release[];
}

async function list() {
  const releases = await load();
  if (!releases.length) return console.log("No releases imported yet.");
  for (const r of releases) {
    const state = r.published_at
      ? `published ${r.published_at.slice(0, 10)}`
      : r.xlsx_url
        ? "unpublished"
        : "unpublished, needs its link";
    console.log(
      `${r.id.slice(0, 8)}  ${r.source.padEnd(10)}  ${r.period_start} to ${r.period_end}  v${r.version}  ${state}`,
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
  const ready = wanted.filter((r) => r.xlsx_url && !r.published_at);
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
  if (noLink.length) {
    console.log(`${noLink.length} not published because they have no source link yet:`);
    for (const r of noLink) console.log(`  ${r.source} ${r.period_start} to ${r.period_end}`);
  }
  if (ready.length)
    console.log("Restart pnpm dev (or wait an hour in production) to see them on the site.");
}

async function main() {
  const [command = "list"] = positionals;
  if (command === "list") return list();
  if (command === "publish") return publish();
  throw new Error(`Unknown command ${command}. See the top of scripts/releases/releases.ts.`);
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
