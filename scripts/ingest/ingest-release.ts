/**
 * Ingest one official MP expenses release (ADR-009).
 *
 *   pnpm ingest -- --file ./data/2026Q3.pdf --url <source URL> --from 2026-07-01 --to 2026-09-30
 *
 * Steps: hash the source file, extract text with unpdf, parse rows, write a review CSV,
 * and (with --commit) insert a new release version plus its lines using the secret key.
 * Runs locally or from a manual GitHub Action, never inside the web app.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { extractText, getDocumentProxy } from "unpdf";
import { parseExpenseRows, type ExpenseRow } from "./parse";

const { values } = parseArgs({
  options: {
    file: { type: "string" },
    url: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    commit: { type: "boolean", default: false },
  },
});

async function main() {
  if (!values.file || !values.url || !values.from || !values.to) {
    throw new Error("Required: --file --url --from --to");
  }

  const bytes = await readFile(values.file);
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: false });
  const rows: ExpenseRow[] = text.flatMap((pageText, i) => parseExpenseRows(pageText, i + 1));

  const reviewPath = `${values.file}.review.csv`;
  await writeFile(
    reviewPath,
    [
      "page,mp,category,amount_cents",
      ...rows.map((r) => `${r.page},"${r.mp}","${r.category}",${r.amountCents}`),
    ].join("\n"),
  );

  console.log(`sha256 ${sha256}`);
  console.log(`${rows.length} rows parsed; review them in ${reviewPath}`);

  if (!values.commit) {
    console.log("Dry run. Re-run with --commit after checking the review file.");
    return;
  }

  // TODO: insert into releases + expense_lines with the secret key,
  // matching MP names to mps.slug and failing on any unmatched name.
  throw new Error("--commit is not implemented yet");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
