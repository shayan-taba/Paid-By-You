/**
 * Import one quarterly "Members Expense Disclosure" release (ADR-009).
 *
 * Dry run (default): parse the xlsx, check totals, write a review CSV.
 *   pnpm ingest --xlsx data/2026Q3.xlsx --xlsx-url <url> --pdf data/2026Q3.pdf --pdf-url <url> \
 *     --from 2026-07-01 --to 2026-09-30
 *
 * After reviewing the CSV, add --commit to write a new release version (unpublished).
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.
 * Runs locally or from a manual GitHub Action, never inside the web app.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createScriptClient, describeError } from "../lib/db";
import { markApplied, pendingDecisions, raiseReviewItems } from "../../src/lib/data/review";
import readXlsxFile from "read-excel-file/node";
import {
  CATEGORIES,
  checkPeriod,
  findTitle,
  matchRows,
  normaliseName,
  parseDisclosure,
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
    commit: { type: "boolean", default: false },
    "accept-warnings": { type: "boolean", default: false },
    "add-missing-mps": { type: "boolean", default: false },
  },
});

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const csv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const firstLast = (row: ExpenseRow) =>
  row.displayName ?? row.reportedName.split(", ").reverse().join(" ");

async function readRelease(path: string): Promise<ParseResult & { title: string | null }> {
  const sheets = (await readXlsxFile(path)) as unknown as { sheet: string; data: Cell[][] }[];
  const errors: string[] = [];
  for (const { sheet, data } of sheets) {
    try {
      return { ...parseDisclosure(data), title: findTitle(data) };
    } catch (err) {
      errors.push(`${sheet}: ${(err as Error).message}`);
    }
  }
  throw new Error(`No sheet could be parsed:\n  ${errors.join("\n  ")}`);
}

async function main() {
  const { xlsx, "xlsx-url": xlsxUrl, pdf, "pdf-url": pdfUrl, from, to } = args;
  if (!xlsx || !xlsxUrl || !from || !to) throw new Error("Required: --xlsx --xlsx-url --from --to");

  const xlsxBytes = await readFile(xlsx);
  const pdfBytes = pdf ? await readFile(pdf) : null;
  const parsed = await readRelease(xlsx);

  // Catch mixed-up files, links and dates before anything is saved.
  const sources: [string, string | undefined][] = [
    ["sheet title", parsed.title ?? undefined],
    ["--xlsx-url", xlsxUrl],
    ["--pdf-url", pdfUrl],
  ];
  for (const [label, text] of sources) {
    const problem = text ? checkPeriod(text, from, to) : null;
    if (problem)
      parsed.warnings.push(`${label} doesn't match --from ${from} --to ${to}: ${problem}`);
  }
  if (!parsed.title) parsed.warnings.push("No title row found to confirm the period");

  const reviewPath = `${xlsx}.review.csv`;
  await writeFile(
    reviewPath,
    [
      ["row", "party", "name", "cost_centre", "footnotes", ...CATEGORIES, "grand_total"].join(","),
      ...parsed.rows.map((r) =>
        [
          r.rowNumber,
          csv(r.party),
          csv(r.reportedName),
          csv(r.costCentre),
          csv(r.footnotes.join(" ")),
          ...CATEGORIES.map((c) => r.amountsCents[c] / 100),
          r.grandTotalCents / 100,
        ].join(","),
      ),
    ].join("\n") + "\n",
  );

  console.log(`xlsx sha256 ${sha256(xlsxBytes)}`);
  if (pdfBytes) console.log(`pdf  sha256 ${sha256(pdfBytes)}`);
  else console.log("No --pdf given: archive the PDF with the release if one was published.");
  console.log(`${parsed.rows.length} MPs parsed; review ${reviewPath}`);
  for (const w of parsed.warnings) console.warn(`warning: ${w}`);

  if (!args.commit) {
    console.log("Dry run. Re-run with --commit after checking the review file.");
    return;
  }
  const db = createScriptClient();
  const batch = `release ${from}`;
  const decided: number[] = []; // review decisions this run acts on

  // Warnings go to the review queue; accepting them there (or --accept-warnings) lets this
  // exact file through.
  if (parsed.warnings.length) {
    const key = `release_warning:${from}:${to}:${sha256(xlsxBytes)}`;
    const d = (await pendingDecisions(db, ["release_warning"])).get(key);
    if (d?.status === "rejected") throw new Error("This file's warnings were rejected in review.");
    if (!args["accept-warnings"] && d?.status !== "accepted") {
      await raiseReviewItems(db, [
        {
          kind: "release_warning",
          source: "release",
          batch,
          dedupeKey: key,
          title: `${from} to ${to} release: ${parsed.warnings.length} warning(s)`,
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

  const { data: ids, error: idErr } = await db.from("mp_identifiers").select("mp_id, kind, value");
  if (idErr) throw idErr;
  const identities: MpIdentity[] = ids.map((i) => ({
    mpId: i.mp_id,
    kind: i.kind,
    value: i.value,
  }));
  const { matched, unmatched, conflicts } = matchRows(parsed.rows, identities);

  if (conflicts.length) throw new Error(`Resolve these first:\n  ${conflicts.join("\n  ")}`);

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
          title: `Release name "${r.reportedName}" (${r.party ?? "no party"}) matches no MP`,
          detail:
            `Row ${r.rowNumber}, cost centre ${r.costCentre ?? "none"}. Accept with --pick <slug> if it's ` +
            "an MP printed a new way; reject if it's a new MP (a provisional record is created on re-run).",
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
      matched.push({ row, mpId: mp.id });
    }
  }

  // Expenses belong to MP + quarter. Flag MPs with no term overlapping the period
  // (for example costs processed after they left); the site labels these.
  const { data: terms, error: termErr } = await db
    .from("mp_terms")
    .select("mp_id")
    .lte("started_on", to)
    .or(`ended_on.is.null,ended_on.gte.${from}`);
  if (termErr) throw termErr;
  const sitting = new Set(terms.map((t) => t.mp_id));
  for (const { row, mpId } of matched) {
    if (!sitting.has(mpId))
      console.log(`note: ${row.reportedName} has no term overlapping ${from} to ${to}`);
  }

  // New version for this period; corrections supersede the previous version.
  const { data: previous } = await db
    .from("releases")
    .select("id, version")
    .eq("period_start", from)
    .eq("period_end", to)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: release, error: relErr } = await db
    .from("releases")
    .insert({
      period_start: from,
      period_end: to,
      version: (previous?.version ?? 0) + 1,
      supersedes: previous?.id ?? null,
      xlsx_url: xlsxUrl,
      xlsx_sha256: sha256(xlsxBytes),
      pdf_url: pdfUrl ?? null,
      pdf_sha256: pdfBytes ? sha256(pdfBytes) : null,
      footnotes: parsed.footnotes,
    })
    .select("id")
    .single();
  if (relErr) throw relErr;

  const lines = matched.flatMap(({ row, mpId }) =>
    CATEGORIES.map((category) => ({
      release_id: release.id,
      mp_id: mpId,
      category,
      amount_cents: row.amountsCents[category],
      reported_party: row.party,
      reported_name: row.reportedName,
      footnotes: row.footnotes,
      source_row: row.rowNumber,
    })),
  );
  const { error: lineErr } = await db.from("expense_lines").insert(lines);
  if (lineErr) throw lineErr;

  // Remember every name variant and cost centre seen, so the next quarter matches without help.
  const known = new Set(
    identities.map((i) => `${i.kind}:${i.kind === "name" ? normaliseName(i.value) : i.value}`),
  );
  const learned = matched.flatMap(({ row, mpId }) =>
    [
      { kind: "name", value: normaliseName(row.reportedName) },
      ...(row.displayName ? [{ kind: "name", value: normaliseName(row.displayName) }] : []),
      ...(row.costCentre ? [{ kind: "cost_centre", value: row.costCentre }] : []),
    ]
      .filter((i) => !known.has(`${i.kind}:${i.value}`) && known.add(`${i.kind}:${i.value}`))
      .map((i) => ({ ...i, mp_id: mpId, first_seen_release: release.id })),
  );
  if (learned.length) {
    const { error } = await db.from("mp_identifiers").insert(learned);
    if (error) throw error;
  }

  await markApplied(db, decided);

  console.log(
    `Release ${release.id} saved unpublished: ${lines.length} lines, ${learned.length} new identifiers.`,
  );
  console.log("Check it in the admin area, then publish it.");
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
