/**
 * What the office gets back when a block can't be published (ADR-020): each problem in one
 * sentence with its line, then the office's own block with "# <<< fix this" under each problem
 * line, ready to correct and send. Never a blank block, so nothing they typed is lost.
 */
import type { Problem } from "./parse";

/** "Line 14: ..." for each problem, in line order; problems without a line come first. */
export function problemList(problems: Problem[]): string[] {
  return [...problems]
    .sort((a, b) => (a.line ?? 0) - (b.line ?? 0))
    .map((p) => (p.line ? `Line ${p.line}: ${p.message}` : p.message));
}

/** The office's block with each problem marked under its line. */
export function markedBlock(lines: string[], problems: Problem[]): string {
  const byLine = new Map<number, string[]>();
  const general: string[] = [];
  for (const p of problems) {
    if (p.line && p.line >= 1 && p.line <= lines.length) {
      byLine.set(p.line, [...(byLine.get(p.line) ?? []), p.message]);
    } else general.push(p.message);
  }
  const out: string[] = [];
  lines.forEach((l, i) => {
    // Earlier marks are dropped, so a block sent back twice doesn't collect old ones.
    if (/^\s*#\s*<<</.test(l)) return;
    out.push(l);
    if (i === 0) for (const g of general) out.push(`# <<< ${g}`);
    for (const m of byLine.get(i + 1) ?? []) out.push(`# <<< fix this: ${m}`);
  });
  return out.join("\n");
}

/** The body of the "not published yet" reply. */
export function refusalText(
  lines: string[] | undefined,
  problems: Problem[],
  hello: string,
): string {
  const parts = [
    "Thanks for your answer. It hasn't been published yet, because:",
    "",
    ...problemList(problems).map((p) => `- ${p}`),
    "",
  ];
  if (lines?.length) {
    parts.push(
      "Your answer is below with each problem marked. Fix those lines, then send the whole answer form to this address again. Lines starting with # are ignored.",
      "",
      markedBlock(lines, problems),
      "",
    );
  }
  parts.push(
    `Or write to ${hello} in your own words, and we'll put it into this format for you to check and send.`,
  );
  return parts.join("\n");
}
