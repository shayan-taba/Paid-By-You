/**
 * The corrections log (story J3): rows from the corrections_log view, ready to show.
 */
import { formatPeriod } from "@/lib/format";

export type CorrectionKind = "figures" | "site" | "answer_withdrawn";

export type CorrectionRow = {
  made_at: string;
  kind: CorrectionKind;
  reason: string;
  mp_id: string | null;
  source: string | null;
  period_start: string | null;
  period_end: string | null;
  version: number | null;
  xlsx_url: string | null;
  previous_version: number | null;
  previous_xlsx_url: string | null;
};

export type Correction = {
  madeAt: string;
  kind: CorrectionKind;
  title: string;
  reason: string;
  mp: { slug: string; name: string } | null;
  links: { label: string; href: string }[];
};

export const KIND_LABELS: Record<CorrectionKind, string> = {
  figures: "Figures corrected",
  answer_withdrawn: "Answer withdrawn",
  site: "Site correction",
};

const SOURCE_NAMES: Record<string, string> = {
  parliament: "Parliamentary Service",
  dia: "Department of Internal Affairs",
};

/** Newest first, each with a one-line title and links to the files involved. */
export function buildCorrections(
  rows: CorrectionRow[],
  mps: Map<string, { slug: string; name: string }>,
): Correction[] {
  return [...rows]
    .sort((a, b) => b.made_at.localeCompare(a.made_at))
    .map((r) => {
      const period =
        r.period_start && r.period_end ? formatPeriod(r.period_start, r.period_end) : null;
      const source = r.source ? (SOURCE_NAMES[r.source] ?? r.source) : null;
      let title = "Something the site showed was wrong";
      if (r.kind === "figures" && period) {
        title = `${source} figures for ${period}: version ${r.version} replaces version ${r.previous_version}`;
      } else if (r.kind === "answer_withdrawn" && period) {
        title = `Answer for ${period} (version ${r.version}) withdrawn by the office`;
      }
      const links = [
        ...(r.xlsx_url ? [{ label: `Version ${r.version} file`, href: r.xlsx_url }] : []),
        ...(r.previous_xlsx_url
          ? [{ label: `Version ${r.previous_version} file`, href: r.previous_xlsx_url }]
          : []),
      ];
      return {
        madeAt: r.made_at,
        kind: r.kind,
        title,
        reason: r.reason,
        mp: r.mp_id ? (mps.get(r.mp_id) ?? null) : null,
        links,
      };
    });
}
