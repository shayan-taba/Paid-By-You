/**
 * The review queue, in one place.
 *
 *   pnpm review                              what's waiting, grouped by batch
 *   pnpm review list --batch "parliament 55" [--kind loose_match]
 *   pnpm review show 12
 *   pnpm review accept 12 13 14              accept items
 *   pnpm review accept 15 --pick carmel-sepuloni
 *   pnpm review accept 16 --ended-on 2026-11-07 --reason Defeated
 *   pnpm review accept --batch "parliament 55" --kind loose_match --all
 *   pnpm review reject 17 --note "different person"
 *   pnpm review export --batch backfill      CSV to fill in, for big one-off batches
 *   pnpm review import data/review-backfill.csv
 *
 * Some decisions take effect straight away (ending a term, adding a name variant). Others
 * (links, loose matches, picks, release warnings) are applied by the next run of the
 * importer that raised them, which then marks them done.
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { INFO_KINDS, type ReviewKind } from "../../src/lib/data/review";
import { parseCsv } from "../ingest/members";
import { createScriptClient, describeError } from "../lib/db";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    batch: { type: "string" },
    kind: { type: "string" },
    all: { type: "boolean", default: false },
    pick: { type: "string" },
    "ended-on": { type: "string" },
    reason: { type: "string" },
    note: { type: "string" },
    out: { type: "string" },
    "include-closed": { type: "boolean", default: false },
  },
});

const db = createScriptClient();

type Item = {
  id: number;
  kind: ReviewKind;
  batch: string;
  source: string;
  status: string;
  title: string;
  detail: string | null;
  mp_id: string | null;
  candidate_mp_ids: string[];
  payload: Record<string, unknown>;
  created_at: string;
};

/** What accepting each kind does, shown in `show` and the export. */
const ACCEPT_MEANS: Record<ReviewKind, string> = {
  suggested_link: "link the provisional MP to this MemberID on the next import:members run",
  loose_match: "treat them as the same MP on the next mps:import-current run",
  ambiguous_match: "use the MP given with --pick on the next run",
  new_mp: "acknowledge",
  not_returned: "end the term now (needs --ended-on, optional --reason)",
  departure: "end the term now (needs --ended-on, optional --reason)",
  new_on_page: "acknowledge (import them with mps:import-current if they're new)",
  details_changed: "acknowledge (the next CSV import updates the record)",
  unmatched_release_name:
    "add this name to the MP given with --pick now, then re-run the release import",
  release_warning: "let the next --commit of this release go ahead despite the warning",
  check_failed: "acknowledge",
};
const REJECT_MEANS: Partial<Record<ReviewKind, string>> = {
  suggested_link: "they're different people: the CSV member gets their own record",
  loose_match: "different people: the page MP is created as new",
  ambiguous_match: "none of them: create a new MP",
  not_returned: "false alarm: the term goes back to sitting",
  departure: "false alarm: the term goes back to sitting",
  unmatched_release_name: "a genuinely new MP: the release import creates a provisional record",
  release_warning: "don't import this release version",
};

const SELECT =
  "id, kind, batch, source, status, title, detail, mp_id, candidate_mp_ids, payload, created_at";

async function slugsFor(ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const { data, error } = await db.from("mps").select("id, slug").in("id", ids);
  if (error) throw error;
  return new Map(data.map((m) => [m.id as string, m.slug as string]));
}

async function load(ids: number[]): Promise<Item[]> {
  const { data, error } = await db.from("review_items").select(SELECT).in("id", ids);
  if (error) throw error;
  const missing = ids.filter((id) => !data.some((d) => d.id === id));
  if (missing.length) throw new Error(`No review item ${missing.join(", ")}`);
  return data as Item[];
}

async function query(): Promise<Item[]> {
  let q = db.from("review_items").select(SELECT).order("batch").order("kind").order("id");
  if (!opts["include-closed"]) q = q.eq("status", "open");
  if (opts.batch) q = q.eq("batch", opts.batch);
  if (opts.kind) q = q.eq("kind", opts.kind);
  const { data, error } = await q.limit(2000);
  if (error) throw error;
  return data as Item[];
}

async function summary() {
  const items = await query();
  if (!items.length) return console.log("Nothing waiting for review.");
  const groups = new Map<string, Map<string, number>>();
  for (const i of items) {
    const g = groups.get(i.batch) ?? new Map<string, number>();
    g.set(i.kind, (g.get(i.kind) ?? 0) + 1);
    groups.set(i.batch, g);
  }
  console.log(`${items.length} open items\n`);
  for (const [batch, kinds] of groups) {
    const total = [...kinds.values()].reduce((a, b) => a + b, 0);
    console.log(`${batch}  (${total})`);
    for (const [kind, n] of kinds) console.log(`  ${String(n).padStart(4)}  ${kind}`);
  }
  console.log(
    '\nList a batch: pnpm review list --batch "<batch>"   Big batch: pnpm review export --batch "<batch>"',
  );
}

async function list() {
  const items = await query();
  const slugs = await slugsFor(
    items.flatMap((i) => [i.mp_id, ...i.candidate_mp_ids].filter(Boolean) as string[]),
  );
  for (const i of items) {
    const cands = i.candidate_mp_ids.map((c) => slugs.get(c) ?? c).join(", ");
    console.log(
      `#${i.id}  [${i.kind}]  ${i.title}` +
        (cands ? `\n        candidates: ${cands}` : "") +
        (i.status !== "open" ? `  (${i.status})` : ""),
    );
  }
  console.log(`\n${items.length} item${items.length === 1 ? "" : "s"}.`);
}

async function show(id: number) {
  const [i] = await load([id]);
  const slugs = await slugsFor([i!.mp_id, ...i!.candidate_mp_ids].filter(Boolean) as string[]);
  console.log(`#${i!.id}  ${i!.kind}  (${i!.status})  batch: ${i!.batch}  source: ${i!.source}`);
  console.log(i!.title);
  if (i!.detail) console.log(`\n${i!.detail}`);
  if (i!.mp_id) console.log(`\nMP: ${slugs.get(i!.mp_id)}`);
  if (i!.candidate_mp_ids.length) {
    console.log(`Candidates: ${i!.candidate_mp_ids.map((c) => slugs.get(c)).join(", ")}`);
  }
  console.log(`\nAccept: ${ACCEPT_MEANS[i!.kind]}`);
  if (REJECT_MEANS[i!.kind]) console.log(`Reject: ${REJECT_MEANS[i!.kind]}`);
}

type Choice = {
  action: "accept" | "reject";
  pick?: string;
  endedOn?: string;
  reason?: string;
  note?: string;
};

async function decide(item: Item, c: Choice) {
  if (item.status !== "open") throw new Error(`#${item.id} is already ${item.status}`);
  const now = new Date().toISOString();
  let decision: Record<string, unknown> | null = null;
  let appliedNow = INFO_KINDS.includes(item.kind);

  let pickId: string | undefined;
  if (c.pick) {
    const { data, error } = await db.from("mps").select("id").eq("slug", c.pick).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error(`#${item.id}: no MP with slug ${c.pick}`);
    pickId = data.id as string;
  }

  if (c.action === "accept") {
    switch (item.kind) {
      case "ambiguous_match":
        if (!pickId) throw new Error(`#${item.id}: accept needs --pick <slug>`);
        if (item.candidate_mp_ids.length && !item.candidate_mp_ids.includes(pickId)) {
          throw new Error(`#${item.id}: ${c.pick} isn't one of the candidates`);
        }
        decision = { pick: pickId };
        break;
      case "unmatched_release_name": {
        if (!pickId) throw new Error(`#${item.id}: accept needs --pick <slug>`);
        const { error } = await db
          .from("mp_identifiers")
          .insert({ mp_id: pickId, kind: "name", value: String(item.payload.name) });
        if (error) throw error;
        decision = { pick: pickId };
        appliedNow = true;
        break;
      }
      case "not_returned":
      case "departure": {
        if (!c.endedOn || !/^\d{4}-\d{2}-\d{2}$/.test(c.endedOn)) {
          throw new Error(`#${item.id}: accept needs --ended-on YYYY-MM-DD`);
        }
        const reason =
          c.reason ?? (item.kind === "not_returned" ? "Not re-elected" : "Left Parliament");
        const { error } = await db
          .from("mp_terms")
          .update({
            status: "ended",
            ended_on: c.endedOn,
            reason_for_leaving: reason,
            flagged_reason: null,
            flagged_at: null,
          })
          .eq("id", Number(item.payload.termId));
        if (error) throw error;
        decision = { ended_on: c.endedOn, reason };
        appliedNow = true;
        break;
      }
    }
  } else if (item.kind === "not_returned" || item.kind === "departure") {
    const { error } = await db
      .from("mp_terms")
      .update({ status: "sworn_in", flagged_reason: null, flagged_at: null })
      .eq("id", Number(item.payload.termId))
      .eq("status", "flagged");
    if (error) throw error;
    appliedNow = true;
  }

  const { error } = await db
    .from("review_items")
    .update({
      status: c.action === "accept" ? (appliedNow ? "done" : "accepted") : "rejected",
      decision,
      note: c.note ?? null,
      decided_at: now,
      applied_at: appliedNow ? now : null,
    })
    .eq("id", item.id)
    .eq("status", "open");
  if (error) throw error;
  console.log(`#${item.id} ${c.action}ed${appliedNow ? "" : " (applied on the next import run)"}`);
}

async function decideMany(action: Choice["action"]) {
  let items: Item[];
  if (opts.all) {
    if (!opts.batch || !opts.kind)
      throw new Error("--all needs --batch and --kind, to keep bulk decisions deliberate");
    items = await query();
  } else {
    const ids = positionals.slice(1).map(Number);
    if (!ids.length || ids.some((n) => !Number.isInteger(n)))
      throw new Error("Give item numbers, e.g. 12 13");
    items = await load(ids);
  }
  for (const item of items) {
    await decide(item, {
      action,
      pick: opts.pick,
      endedOn: opts["ended-on"],
      reason: opts.reason,
      note: opts.note,
    });
  }
}

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const EXPORT_HEADER = [
  "id",
  "kind",
  "title",
  "candidates",
  "decision",
  "pick",
  "ended_on",
  "reason",
  "note",
  "accept_means",
];

async function exportCsv() {
  const items = await query();
  const slugs = await slugsFor(
    items.flatMap((i) => [i.mp_id, ...i.candidate_mp_ids].filter(Boolean) as string[]),
  );
  const out = opts.out ?? `data/review-${(opts.batch ?? "all").replace(/[^a-z0-9]+/gi, "-")}.csv`;
  await writeFile(
    out,
    [EXPORT_HEADER.join(",")]
      .concat(
        items.map((i) =>
          [
            i.id,
            i.kind,
            csvCell(i.title),
            csvCell(i.candidate_mp_ids.map((c) => slugs.get(c)).join(" ")),
            "",
            "",
            "",
            "",
            "",
            csvCell(ACCEPT_MEANS[i.kind]),
          ].join(","),
        ),
      )
      .join("\n") + "\n",
  );
  console.log(
    `${items.length} items written to ${out}. Fill in "decision" (accept or reject) and, where needed, ` +
      `pick / ended_on / reason, then: pnpm review import ${out}. Blank rows are skipped.`,
  );
}

async function importCsv(file: string) {
  const [header, ...rows] = parseCsv(await readFile(file, "utf8"));
  const col = (name: string) => header!.indexOf(name);
  let done = 0;
  const failed: string[] = [];
  for (const r of rows) {
    const action = (r[col("decision")] ?? "").trim().toLowerCase();
    if (!action) continue;
    if (action !== "accept" && action !== "reject") {
      failed.push(`#${r[col("id")]}: decision must be accept or reject`);
      continue;
    }
    try {
      const [item] = await load([Number(r[col("id")])]);
      const cell = (n: string) => (r[col(n)] ?? "").trim() || undefined;
      await decide(item!, {
        action,
        pick: cell("pick"),
        endedOn: cell("ended_on"),
        reason: cell("reason"),
        note: cell("note"),
      });
      done++;
    } catch (err) {
      failed.push(describeError(err));
    }
  }
  console.log(`${done} decisions recorded.`);
  if (failed.length) console.log(`Not recorded:\n  ${failed.join("\n  ")}`);
}

async function main() {
  const [command = "summary"] = positionals;
  switch (command) {
    case "summary":
      return summary();
    case "list":
      return list();
    case "show":
      return show(Number(positionals[1]));
    case "accept":
    case "reject":
      return decideMany(command);
    case "export":
      return exportCsv();
    case "import":
      if (!positionals[1]) throw new Error("Give the CSV file");
      return importCsv(positionals[1]);
    default:
      throw new Error(`Unknown command ${command}. See the top of scripts/review/review.ts.`);
  }
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
