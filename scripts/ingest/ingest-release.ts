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
import { createClient } from "@supabase/supabase-js";
import readXlsxFile from "read-excel-file/node";
import {
  CATEGORIES,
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

async function readRelease(path: string): Promise<ParseResult> {
  const sheets = (await readXlsxFile(path)) as unknown as { sheet: string; data: Cell[][] }[];
  const errors: string[] = [];
  for (const { sheet, data } of sheets) {
    try {
      return parseDisclosure(data);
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
  if (parsed.warnings.length && !args["accept-warnings"]) {
    throw new Error(
      "Warnings above. Fix the source or re-run with --accept-warnings after checking them.",
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");
  const db = createClient(url, key, { auth: { persistSession: false } });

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
    if (!args["add-missing-mps"]) {
      throw new Error(
        `${unmatched.length} names not matched to an MP:\n  ` +
          unmatched
            .map(
              (r) => `row ${r.rowNumber}: ${r.reportedName} (${r.costCentre ?? "no cost centre"})`,
            )
            .join("\n  ") +
          "\nAdd a name variant to mp_identifiers for an existing MP, or re-run with --add-missing-mps for new MPs.",
      );
    }
    for (const row of unmatched) {
      const { data: mp, error } = await db
        .from("mps")
        .insert({ slug: slugify(firstLast(row)), full_name: firstLast(row), party: row.party })
        .select("id")
        .single();
      if (error) throw error;
      console.log(`created MP ${firstLast(row)} (check slug and details)`);
      matched.push({ row, mpId: mp.id });
    }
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

  console.log(
    `Release ${release.id} saved unpublished: ${lines.length} lines, ${learned.length} new identifiers.`,
  );
  console.log("Check it in the admin area, then publish it.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
