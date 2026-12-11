/**
 * Import one quarterly expense release: Parliament's "Members Expense Disclosure"
 * (ADR-009) or DIA's "Members of the Executive Expenses" (ADR-016). Which one is worked
 * out from the header; the quarter comes from the sheet title.
 *
 * Dry run (default): parse the xlsx, check totals, list the columns found, write a review CSV.
 *   pnpm ingest --xlsx data/parliamentary-disclosure/<file>.xlsx
 *   pnpm ingest --dir data/parliamentary-disclosure        every xlsx in the folder, oldest first
 *
 * Then add --commit. File names don't matter: the quarter comes from the sheet title, and a
 * file already imported (same SHA-256) is skipped. Source links are optional: pass
 * --xlsx-url, or list them in a sources.csv in the folder (file,xlsx_url,pdf_url) and re-run
 * --dir --commit at any time to fill in links on releases already imported.
 *
 * Anything it can't decide alone (an unknown column, a name it can't match, totals that
 * don't add up) goes to the review queue and the commit stops. Decide with `pnpm review`,
 * then run the same command again.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local for --commit.
 * Runs locally, never inside the web app.
 */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { createScriptClient, describeError } from "../lib/db";
import { parseCsv } from "./members";
import { markApplied, pendingDecisions, raiseReviewItems } from "../../src/lib/data/review";
import {
  EXPENSE_SOURCES,
  GROUP_NAMES,
  isAmount,
  type ExpenseSource,
  type MappingIndex,
} from "../../src/lib/data/expense-columns";
import { listedName, slugify, surnameCandidates, toFirstLast } from "../../src/lib/data/names";
import readXlsxFile from "read-excel-file/node";
import { loadMappings } from "./columns";
import { hiddenSheets } from "./xlsx-sheets";
import {
  checkPeriod,
  columnLetter,
  findTitle,
  matchRows,
  normaliseName,
  parseDisclosure,
  periodFromTitle,
  type Cell,
  type ExpenseRow,
  type MpIdentity,
  type ParseResult,
} from "./parse";

const { values: args } = parseArgs({
  options: {
    xlsx: { type: "string" },
    "xlsx-url": { type: "string" },
    pdf: { type: "string" },
    "pdf-url": { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    source: { type: "string" },
    dir: { type: "string" },
    commit: { type: "boolean", default: false },
    "accept-warnings": { type: "boolean", default: false },
    "add-missing-mps": { type: "boolean", default: false },
  },
});

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const csv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const firstLast = (row: ExpenseRow) => row.displayName ?? toFirstLast(listedName(row.reportedName));

type Release = ParseResult & { title: string | null; sheet: string };

async function readRelease(
  path: string,
  mappings: MappingIndex,
  only?: ExpenseSource,
): Promise<Release> {
  const sheets = (await readXlsxFile(path)) as unknown as { sheet: string; data: Cell[][] }[];
  const errors: string[] = [];
  const parsed: Release[] = [];
  for (const { sheet, data } of sheets) {
    try {
      parsed.push({ ...parseDisclosure(data, mappings, only), title: findTitle(data), sheet });
    } catch (err) {
      errors.push(`${sheet}: ${(err as Error).message}`);
    }
  }
  if (!parsed.length) throw new Error(`No sheet could be parsed:\n  ${errors.join("\n  ")}`);
  // A hidden sheet is a draft or leftover; use it only if no visible sheet has a table.
  const hidden = await hiddenSheets(path);
  const visible = parsed.filter((p) => !hidden.has(p.sheet));
  if (visible.length && visible.length < parsed.length) {
    parsed.splice(0, parsed.length, ...visible);
  }
  // DIA's files sometimes carry a second copy of the table; use the fullest one.
  parsed.sort((a, b) => b.rows.length - a.rows.length);
  const best = parsed[0]!;
  const fingerprint = (p: Release) =>
    JSON.stringify(p.rows.map((r) => [r.reportedName, r.party, r.amountsCents]));
  if (parsed.length > 1 && parsed.some((p) => fingerprint(p) !== fingerprint(best))) {
    best.warnings.push(
      `More than one sheet has a table and they differ (${parsed.map((p) => `${p.sheet}: ${p.rows.length} rows`).join(", ")}); used ${best.sheet}`,
    );
  }
  return best;
}

type Options = {
  xlsxUrl?: string;
  pdf?: string;
  pdfUrl?: string;
  from?: string;
  to?: string;
  brief?: boolean; // folder mode: shorter output per file
};

async function importOne(xlsx: string, o: Options): Promise<string> {
  const { xlsxUrl, pdf, pdfUrl } = o;
  const mappings = await loadMappings();
  const xlsxBytes = await readFile(xlsx);
  const pdfBytes = pdf ? await readFile(pdf) : null;
  const parsed = await readRelease(xlsx, mappings, args.source as ExpenseSource | undefined);
  const { source } = parsed;

  // The quarter: from --from/--to if given, otherwise from the sheet title.
  const fromTitle = parsed.title ? periodFromTitle(parsed.title) : null;
  const from = o.from ?? fromTitle?.from;
  const to = o.to ?? fromTitle?.to;
  // A misspelt month is read, but goes to review so the date gets a second look.
  if (!o.from && fromTitle?.typos.length) {
    parsed.warnings.push(`Title has a misspelt month: ${fromTitle.typos.join(", ")}`);
  }
  if (!from || !to) {
    throw new Error(
      `Couldn't read the quarter from the title (${JSON.stringify(parsed.title)}). Give --from and ` +
        "--to, or in folder mode add from and to columns for this file in sources.csv.",
    );
  }

  // Catch mixed-up files, links and dates before anything is saved.
  const sources: [string, string | undefined][] = [
    ["sheet title", parsed.title ?? undefined],
    ["--xlsx-url", xlsxUrl],
    ["--pdf-url", pdfUrl],
  ];
  for (const [label, text] of sources) {
    const problem = text ? checkPeriod(text, from, to) : null;
    if (problem) parsed.warnings.push(`${label} doesn't match ${from} to ${to}: ${problem}`);
  }
  if (!parsed.title) parsed.warnings.push("No title row found to confirm the period");

  const amountCols = parsed.columns.filter((c) => c.mapping && isAmount(c.mapping));
  const reviewPath = `${xlsx}.review.csv`;
  await writeFile(
    reviewPath,
    [
      [
        "row",
        "party",
        "name",
        "cost_centre",
        "footnotes",
        ...amountCols.map((c) => csv(c.label)),
      ].join(","),
      ...parsed.rows.map((r) =>
        [
          r.rowNumber,
          csv(r.party),
          csv(r.reportedName),
          csv(r.costCentre),
          csv(r.footnotes.join(" ")),
          ...amountCols.map((c) => (r.amountsCents[c.label] ?? 0) / 100),
        ].join(","),
      ),
    ].join("\n") + "\n",
  );

  console.log(
    `${source} release, ${from} to ${to} (sheet ${parsed.sheet}), ${parsed.rows.length} MPs`,
  );
  if (!o.brief) console.log(`title: ${parsed.title ?? "none"}`);
  if (!o.brief || parsed.unknown.length) console.log("columns:");
  for (const c of !o.brief || parsed.unknown.length ? parsed.columns : []) {
    const m = c.mapping;
    const what = !m
      ? "NOT MAPPED"
      : isAmount(m)
        ? `${m.name} -> ${GROUP_NAMES[m.group]}${m.inTotal ? ", in total" : ""}`
        : m.role;
    console.log(`  ${columnLetter(c.index).padEnd(3)} ${c.label.padEnd(48)} ${what}`);
  }
  if (!o.brief) {
    console.log(`xlsx sha256 ${sha256(xlsxBytes)}`);
    if (pdfBytes) console.log(`pdf  sha256 ${sha256(pdfBytes)}`);
    console.log(`review file: ${reviewPath}`);
  }
  for (const w of parsed.warnings) console.warn(`warning: ${w}`);
  for (const u of parsed.unknown) {
    console.warn(
      `unknown column ${columnLetter(u.column)} "${u.label}" (e.g. ${u.samples.join(", ") || "empty"}): ` +
        "add it to config/expense-columns.json, or commit to raise a review item for it",
    );
  }

  if (!args.commit) {
    const issues = parsed.warnings.length + parsed.unknown.length;
    return issues ? `dry run, ${issues} issue(s) to review` : "dry run, OK";
  }

  const db = createScriptClient();
  const batch = `${source} ${from}`;

  // Already imported (same file)? Then only fill in links that were missing.
  const { data: existing, error: exErr } = await db
    .from("releases")
    .select("id, version, xlsx_url, pdf_url")
    .eq("xlsx_sha256", sha256(xlsxBytes))
    .maybeSingle();
  if (exErr) throw exErr;
  // A release saved without its figures (an earlier run stopped between saving the release
  // and saving its lines) is filled in now, keeping its id, rather than skipped for good.
  let refill: { id: string; version: number } | null = null;
  if (existing) {
    const { count, error: cErr } = await db
      .from("expense_lines")
      .select("id", { count: "exact", head: true })
      .eq("release_id", existing.id);
    if (cErr) throw cErr;
    if (!count) {
      refill = { id: existing.id as string, version: existing.version as number };
      console.log(`version ${existing.version} was saved without its figures; saving them now`);
    }
  }
  if (existing && !refill) {
    const fill = {
      ...(!existing.xlsx_url && xlsxUrl ? { xlsx_url: xlsxUrl } : {}),
      ...(!existing.pdf_url && pdfUrl ? { pdf_url: pdfUrl } : {}),
    };
    if (Object.keys(fill).length) {
      const { error } = await db.from("releases").update(fill).eq("id", existing.id);
      if (error) throw error;
      return `already imported (version ${existing.version}); link added`;
    }
    return `already imported (version ${existing.version})`;
  }
  const decided: number[] = []; // review decisions this run acts on

  // Unknown-column items that the mappings now cover are done, however they were mapped.
  const { data: openColumns, error: ocErr } = await db
    .from("review_items")
    .select("id, payload")
    .eq("kind", "unknown_column")
    .eq("status", "open");
  if (ocErr) throw ocErr;
  const nowMapped = openColumns
    .filter((i) => {
      const p = i.payload as { source?: ExpenseSource; label?: string };
      return p.source && p.label && mappings.lookup(p.source, p.label);
    })
    .map((i) => i.id as number);
  if (nowMapped.length) {
    const now = new Date().toISOString();
    const { error } = await db
      .from("review_items")
      .update({
        status: "done",
        decided_at: now,
        applied_at: now,
        note: "mapped in config/expense-columns.json",
      })
      .in("id", nowMapped)
      .eq("status", "open");
    if (error) throw error;
  }

  if (parsed.unknown.length) {
    await raiseReviewItems(
      db,
      parsed.unknown.map((u) => ({
        kind: "unknown_column" as const,
        source: "release",
        batch,
        dedupeKey: `unknown_column:${source}:${u.label}`,
        title: `Unknown ${source} column "${u.label}"`,
        detail:
          `Column ${columnLetter(u.column)} of ${xlsx}. Values: ${u.samples.join(", ") || "none"}.\n` +
          "Accept with --map-to <group or role> (and optionally --key, --name, --not-in-total).",
        payload: { source, label: u.label, column: u.column, samples: u.samples },
      })),
    );
    throw new Error(
      `${parsed.unknown.length} column(s) aren't mapped. They're in the review queue: ` +
        `pnpm review list --batch "${batch}". Map them, then re-run.`,
    );
  }

  // Warnings go to the review queue; accepting them there (or --accept-warnings) lets this
  // exact file through.
  const warningKey = `release_warning:${source}:${from}:${to}:${sha256(xlsxBytes)}`;
  if (!parsed.warnings.length) {
    // Warnings raised by an earlier run that no longer apply (the parser got better).
    const now = new Date().toISOString();
    const { error } = await db
      .from("review_items")
      .update({ status: "done", decided_at: now, applied_at: now, note: "no longer applies" })
      .eq("status", "open")
      .eq("dedupe_key", warningKey);
    if (error) throw error;
  }
  if (parsed.warnings.length) {
    const key = warningKey;
    const d = (await pendingDecisions(db, ["release_warning"])).get(key);
    if (d?.status === "rejected") throw new Error("This file's warnings were rejected in review.");
    if (!args["accept-warnings"] && d?.status !== "accepted") {
      await raiseReviewItems(db, [
        {
          kind: "release_warning",
          source: "release",
          batch,
          dedupeKey: key,
          title: `${source} ${from} to ${to}: ${parsed.warnings.length} warning(s)`,
          detail: parsed.warnings.join("\n"),
          payload: { xlsxSha256: sha256(xlsxBytes) },
        },
      ]);
      throw new Error(
        `Warnings above are in the review queue (pnpm review list --batch "${batch}"). ` +
          "Accept them there or fix the source, then re-run.",
      );
    }
    if (d) decided.push(d.id);
  }

  // Column definitions: the mappings file is the source of truth; copy it to the database.
  const definitions = mappings.all.filter(isAmount).map((m) => ({
    source: m.source,
    label: m.label,
    key: m.key,
    comparison_group: m.group,
    name: m.name,
    in_total: m.inTotal,
    updated_at: new Date().toISOString(),
  }));
  const { data: columnRows, error: colErr } = await db
    .from("expense_columns")
    .upsert(definitions, { onConflict: "source,label" })
    .select("id, source, label");
  if (colErr) throw colErr;
  const columnId = new Map(columnRows.map((c) => [`${c.source}|${c.label}`, c.id as number]));

  const { data: ids, error: idErr } = await db.from("mp_identifiers").select("mp_id, kind, value");
  if (idErr) throw idErr;
  const identities: MpIdentity[] = ids.map((i) => ({
    mpId: i.mp_id,
    kind: i.kind,
    value: i.value,
  }));
  const { matched, unmatched, conflicts } = matchRows(parsed.rows, identities);

  // Cost centre and name disagree: matched by name, held for review, cost centre not learned.
  if (conflicts.length) {
    const key = `release_cc_conflict:${source}:${from}:${to}:${sha256(xlsxBytes)}`;
    const d = (await pendingDecisions(db, ["release_warning"])).get(key);
    if (d?.status === "rejected")
      throw new Error("The cost centre conflicts were rejected in review.");
    if (d?.status !== "accepted") {
      await raiseReviewItems(db, [
        {
          kind: "release_warning",
          source: "release",
          batch,
          dedupeKey: key,
          title: `${source} ${from} to ${to}: ${conflicts.length} cost centre(s) point to a different MP than the name`,
          detail:
            conflicts.map((c) => c.message).join("\n") +
            "\n\nAccept to match these rows by name (the cost centres aren't learned). Reject if the " +
            "names are wrong instead.",
        },
      ]);
      throw new Error(
        `${conflicts.length} cost centre(s) disagree with the name. They're in the review queue: ` +
          `pnpm review list --batch "${batch}".`,
      );
    }
    decided.push(d.id);
    for (const c of conflicts) matched.push({ row: c.row, mpId: c.mpId, via: "name" });
  }
  const noLearnCc = new Set(conflicts.map((c) => c.row));

  if (unmatched.length) {
    // Each unmatched name is a review item: accept with --pick <slug> (adds the name to that
    // MP, so the re-run matches) or reject (a genuinely new MP: created here as provisional).
    const nameKey = (r: (typeof unmatched)[number]) =>
      `release_name:${normaliseName(r.reportedName)}`;
    const decisions = await pendingDecisions(db, ["unmatched_release_name"]);
    const toCreate = unmatched.filter(
      (r) => args["add-missing-mps"] || decisions.get(nameKey(r))?.status === "rejected",
    );
    const waiting = unmatched.filter((r) => !toCreate.includes(r));
    if (waiting.length) {
      await raiseReviewItems(
        db,
        waiting.map((r) => ({
          kind: "unmatched_release_name" as const,
          source: "release",
          batch,
          dedupeKey: nameKey(r),
          title: `${source} release name "${r.reportedName}" (${r.party || "no party"}) matches no MP`,
          detail:
            `Row ${r.rowNumber}, cost centre ${r.costCentre ?? "none"}. Accept with --pick <slug> if it's ` +
            "an MP printed a new way; reject if it's a new MP (a provisional record is created on re-run).",
          candidateMpIds: surnameCandidates(
            r.reportedName,
            identities.filter((i) => i.kind === "name"),
          ),
          payload: { name: normaliseName(r.reportedName), costCentre: r.costCentre },
        })),
      );
      throw new Error(
        `${waiting.length} names not matched to an MP. They're in the review queue: ` +
          `pnpm review list --batch "${batch}". Decide them, then re-run.`,
      );
    }
    for (const row of toCreate) {
      const d = decisions.get(nameKey(row));
      if (d) decided.push(d.id);
      const { data: mp, error } = await db
        .from("mps")
        .insert({
          slug: slugify(firstLast(row)),
          full_name: firstLast(row),
          party: row.party,
          source: "release",
        })
        .select("id")
        .single();
      if (error) throw error;
      console.log(`created MP ${firstLast(row)} (check slug and details)`);
      matched.push({ row, mpId: mp.id, via: "name" });
    }
  }

  // Two rows of one file matched to the same MP: a name or cost centre attached to the wrong
  // MP, or one person printed twice. Held for review with the rows named, never saved as is.
  const byMp = new Map<string, typeof matched>();
  for (const m of matched) byMp.set(m.mpId, [...(byMp.get(m.mpId) ?? []), m]);
  const doubled = [...byMp].filter(([, ms]) => ms.length > 1);
  if (doubled.length) {
    const { data: who, error: wErr } = await db
      .from("mps")
      .select("id, slug")
      .in(
        "id",
        doubled.map(([id]) => id),
      );
    if (wErr) throw wErr;
    const slug = new Map((who ?? []).map((m) => [m.id as string, m.slug as string]));
    const lines = doubled.map(
      ([id, ms]) =>
        `${slug.get(id) ?? id}: ` +
        ms.map((m) => `row ${m.row.rowNumber} "${m.row.reportedName}" (by ${m.via})`).join(", "),
    );
    const key = `release_duplicate_mp:${source}:${from}:${to}:${sha256(xlsxBytes)}`;
    const d = (await pendingDecisions(db, ["release_warning"])).get(key);
    if (d?.status === "rejected")
      throw new Error("The rows matched to one MP were rejected in review.");
    if (d?.status !== "accepted") {
      for (const l of lines) console.warn(`two rows, one MP: ${l}`);
      await raiseReviewItems(db, [
        {
          kind: "release_warning",
          source: "release",
          batch,
          dedupeKey: key,
          title: `${source} ${from} to ${to}: ${doubled.length} MP(s) matched by more than one row`,
          detail:
            lines.join("\n") +
            "\n\nIf the rows are different people, a name or cost centre is attached to the wrong " +
            "MP: tell me rather than accepting. Accept only if they're the same person printed " +
            "twice; their figures are then added together.",
        },
      ]);
      throw new Error(
        `${doubled.length} MP(s) matched by more than one row. They're in the review queue: ` +
          `pnpm review list --batch "${batch}".`,
      );
    }
    decided.push(d.id);
  }

  // Expenses belong to an MP and a quarter; which Parliament(s) a figure relates to comes
  // from the MP's terms that overlap the quarter (expense_line_parliaments). Uses the same
  // effective end dates as that view, so an open 53rd Parliament term counts only up to the
  // day before the 54th began. A figure for an MP with no overlapping term (costs processed
  // after they left, or a missing term) is held for review instead of being saved unlabelled.
  const { data: terms, error: termErr } = await db
    .from("mp_terms_effective")
    .select("mp_id, parliament_no")
    .lte("started_on", to)
    .or(`effective_end.is.null,effective_end.gte.${from}`);
  if (termErr) throw termErr;
  const parliamentsOf = new Map<string, Set<number>>();
  for (const t of terms) {
    parliamentsOf.set(t.mp_id, (parliamentsOf.get(t.mp_id) ?? new Set()).add(t.parliament_no));
  }
  const spanning = [...new Set(terms.map((t) => t.parliament_no as number))].sort();
  if (spanning.length > 1) {
    console.log(
      `This quarter spans Parliaments ${spanning.join(" and ")}: each figure is linked to the ` +
        "Parliament(s) its MP sat in during the quarter.",
    );
  }
  // A row of zeros for someone who has left isn't spending: saved, but not raised.
  const noTerm = matched.filter(
    ({ row, mpId }) =>
      !parliamentsOf.has(mpId) && Object.values(row.amountsCents).some((v) => v !== 0),
  );
  // A no-term item from an earlier run that lists different MPs is out of date: close it.
  {
    const prefix = `release_no_term:${source}:${from}:${to}:`;
    const current = noTerm.length
      ? `${prefix}${noTerm
          .map((m) => m.mpId)
          .sort()
          .join(",")}`
      : "";
    const now = new Date().toISOString();
    const { error } = await db
      .from("review_items")
      .update({
        status: "done",
        decided_at: now,
        applied_at: now,
        note: "superseded by a later run",
      })
      .eq("status", "open")
      .like("dedupe_key", `${prefix}%`)
      .neq("dedupe_key", current);
    if (error) throw error;
  }
  if (noTerm.length) {
    const key = `release_no_term:${source}:${from}:${to}:${noTerm
      .map((m) => m.mpId)
      .sort()
      .join(",")}`;
    const d = (await pendingDecisions(db, ["release_warning"])).get(key);
    if (d?.status === "rejected")
      throw new Error("Figures for MPs with no term were rejected in review.");
    if (d?.status !== "accepted") {
      await raiseReviewItems(db, [
        {
          kind: "release_warning",
          source: "release",
          batch,
          dedupeKey: key,
          title: `${source} ${from} to ${to}: no term in this quarter for ${noTerm.map((m) => m.row.reportedName).join("; ")}`,
          detail:
            noTerm.map(({ row }) => `Row ${row.rowNumber} ${row.reportedName}`).join("\n") +
            "\n\nUsually costs processed after an MP left, or their term isn't imported yet " +
            "(for a 53rd Parliament MP, import the Member Terms file with --since 53). Accept to " +
            "save these figures with no Parliament; the site shows them as after the MP left.",
        },
      ]);
      throw new Error(
        `${noTerm.length} MP(s) have no term overlapping ${from} to ${to}. They're in the review ` +
          `queue: pnpm review list --batch "${batch}".`,
      );
    }
    decided.push(d.id);
  }

  // New version for this period; corrections supersede the previous version.
  const { data: previous } = refill
    ? { data: null }
    : await db
        .from("releases")
        .select("id, version")
        .eq("source", source)
        .eq("period_start", from)
        .eq("period_end", to)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();

  const { data: release, error: relErr } = refill
    ? { data: { id: refill.id }, error: null }
    : await db
        .from("releases")
        .insert({
          source,
          title: parsed.title,
          columns: parsed.columns.map((c) => c.label),
          period_start: from,
          period_end: to,
          version: (previous?.version ?? 0) + 1,
          supersedes: previous?.id ?? null,
          xlsx_url: xlsxUrl ?? null,
          xlsx_sha256: sha256(xlsxBytes),
          pdf_url: pdfUrl ?? null,
          pdf_sha256: pdfBytes ? sha256(pdfBytes) : null,
          footnotes: parsed.footnotes,
        })
        .select("id")
        .single();
  if (relErr) throw relErr;

  // One line per MP and column; rows accepted in review as one person printed twice are added.
  const byKey = new Map<
    string,
    {
      release_id: string;
      mp_id: string;
      column_id: number;
      amount_cents: number;
      reported_party: string;
      reported_name: string;
      footnotes: string[];
      source_row: number;
    }
  >();
  for (const { row, mpId } of matched) {
    for (const c of amountCols) {
      const columnIdFor = columnId.get(`${source}|${c.label}`)!;
      const key = `${mpId}|${columnIdFor}`;
      const amount = row.amountsCents[c.label] ?? 0;
      const had = byKey.get(key);
      if (had) {
        had.amount_cents += amount;
        had.footnotes = [...new Set([...had.footnotes, ...row.footnotes])];
        continue;
      }
      byKey.set(key, {
        release_id: release.id as string,
        mp_id: mpId,
        column_id: columnIdFor,
        amount_cents: amount,
        reported_party: row.party,
        reported_name: row.reportedName,
        footnotes: row.footnotes,
        source_row: row.rowNumber,
      });
    }
  }
  const lines = [...byKey.values()];
  if (!lines.length) throw new Error("No figures to save: no rows matched an MP.");
  const { error: lineErr } = await db.from("expense_lines").insert(lines);
  if (lineErr) {
    // Don't leave a release with no figures behind: a re-run would skip it as already imported.
    if (!refill) {
      const { error: delErr } = await db.from("releases").delete().eq("id", release.id);
      if (delErr) console.warn(`couldn't remove the empty release: ${describeError(delErr)}`);
    }
    throw new Error(`Saving the figures failed, so nothing was saved: ${describeError(lineErr)}`);
  }

  // Remember every name variant and cost centre seen, so the next quarter matches without help.
  const known = new Set(
    identities.map((i) => `${i.kind}:${i.kind === "name" ? normaliseName(i.value) : i.value}`),
  );
  const learned = matched.flatMap(({ row, mpId }) =>
    [
      { kind: "name", value: normaliseName(row.reportedName) },
      ...(row.displayName ? [{ kind: "name", value: normaliseName(row.displayName) }] : []),
      ...(row.costCentre && !noLearnCc.has(row)
        ? [{ kind: "cost_centre", value: row.costCentre }]
        : []),
    ]
      .filter((i) => !known.has(`${i.kind}:${i.value}`) && known.add(`${i.kind}:${i.value}`))
      .map((i) => ({ ...i, mp_id: mpId, first_seen_release: release.id })),
  );
  if (learned.length) {
    const { error } = await db.from("mp_identifiers").insert(learned);
    if (error) throw error;
  }

  await markApplied(db, decided);

  return (
    (refill
      ? `filled in version ${refill.version}: ${lines.length} figures, `
      : `saved unpublished as version ${(previous?.version ?? 0) + 1}: ${lines.length} figures, `) +
    `${learned.length} new name variants${xlsxUrl ? "" : ", no source link yet"}`
  );
}

/**
 * sources.csv in a folder, optional: file,xlsx_url,pdf_url,from,to. Every column but file
 * is optional; from and to (YYYY-MM-DD) override the dates read from the title.
 */
async function readSources(dir: string) {
  const map = new Map<string, { xlsxUrl?: string; pdfUrl?: string; from?: string; to?: string }>();
  let text: string;
  try {
    text = await readFile(join(dir, "sources.csv"), "utf8");
  } catch {
    return map;
  }
  const [header, ...rows] = parseCsv(text);
  const col = (n: string) => header!.findIndex((h) => h.trim().toLowerCase() === n);
  for (const r of rows) {
    const file = r[col("file")]?.trim();
    if (!file) continue;
    const cell = (n: string) => (col(n) >= 0 ? r[col(n)]?.trim() || undefined : undefined);
    const from = cell("from");
    const to = cell("to");
    for (const d of [from, to]) {
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d))
        throw new Error(`sources.csv, ${file}: dates must be YYYY-MM-DD`);
    }
    map.set(file, { xlsxUrl: cell("xlsx_url"), pdfUrl: cell("pdf_url"), from, to });
  }
  return map;
}

async function importDir(dir: string) {
  const mappings = await loadMappings();
  const files = (await readdir(dir)).filter((f) => /\.xlsx$/i.test(f) && !f.startsWith("~$"));
  const sources = await readSources(dir);

  // Work out each file's source and quarter first, so they run oldest first and two
  // different files for the same quarter are caught before anything is saved.
  const plan: { file: string; key: string; hash: string }[] = [];
  const failed: [string, string][] = [];
  for (const file of files) {
    try {
      const path = join(dir, file);
      const parsed = await readRelease(path, mappings, args.source as ExpenseSource | undefined);
      const override = sources.get(file);
      const period =
        override?.from && override.to
          ? { from: override.from, to: override.to }
          : parsed.title
            ? periodFromTitle(parsed.title)
            : null;
      if (!period) {
        throw new Error(
          `can't read the quarter from the title ${JSON.stringify(parsed.title)}. ` +
            `Add a line to ${join(dir, "sources.csv")}: ${file},,,YYYY-MM-DD,YYYY-MM-DD`,
        );
      }
      plan.push({
        file,
        key: `${period.from} ${parsed.source}`,
        hash: sha256(await readFile(path)),
      });
    } catch (err) {
      failed.push([file, describeError(err)]);
    }
  }
  plan.sort((a, b) => a.key.localeCompare(b.key) || a.file.localeCompare(b.file));
  const byKey = new Map<string, typeof plan>();
  for (const p of plan) byKey.set(p.key, [...(byKey.get(p.key) ?? []), p]);

  const results: [string, string][] = [];
  for (const p of plan) {
    const same = byKey.get(p.key)!.filter((q) => q.hash !== p.hash);
    if (same.length) {
      results.push([
        p.file,
        `skipped: ${same.map((q) => q.file).join(", ")} is a different file for the same quarter. ` +
          "Keep one in the folder; import a correction on its own with --xlsx.",
      ]);
      continue;
    }
    if (byKey.get(p.key)![0]!.file !== p.file) {
      results.push([p.file, `skipped: same file as ${byKey.get(p.key)![0]!.file}`]);
      continue;
    }
    console.log(`\n== ${p.file}`);
    try {
      results.push([
        p.file,
        await importOne(join(dir, p.file), { ...sources.get(p.file), brief: true }),
      ]);
    } catch (err) {
      results.push([p.file, `stopped: ${describeError(err)}`]);
    }
  }

  console.log(`\n${dir}: ${files.length} files`);
  for (const [file, status] of [...results, ...failed.map(([f, e]) => [f, `not read: ${e}`])]) {
    console.log(`  ${file}\n    ${status}`);
  }
  if (!args.commit)
    console.log("\nDry run. Add --commit to save; files already imported are skipped.");
  else if (results.some(([, s]) => s.startsWith("stopped")) || failed.length) {
    console.log("\nDecide the items with `pnpm review`, then run the same command again.");
  }
}

async function main() {
  if (args.source && !(EXPENSE_SOURCES as readonly string[]).includes(args.source)) {
    throw new Error(`--source must be one of ${EXPENSE_SOURCES.join(", ")}`);
  }
  if (args.dir) return importDir(args.dir);
  if (!args.xlsx) throw new Error("Required: --xlsx <file> or --dir <folder>");
  const status = await importOne(args.xlsx, {
    xlsxUrl: args["xlsx-url"],
    pdf: args.pdf,
    pdfUrl: args["pdf-url"],
    from: args.from,
    to: args.to,
  });
  console.log(`${basename(args.xlsx)}: ${status}`);
  if (status.startsWith("dry run")) {
    console.log("Re-run with --commit after checking the above and the review file.");
  }
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
