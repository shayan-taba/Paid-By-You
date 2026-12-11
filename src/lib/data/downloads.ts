/**
 * Serving the data downloads (charter J1, ADR-018). The rows come from the same cached
 * reads and the same model functions as the pages; this file only fetches and responds.
 */
import { toCsv, type CsvColumn } from "@/lib/csv";
import { getComparisons } from "@/lib/data/compare";
import { getAllInvitations } from "@/lib/data/disclosure";
import {
  COLUMN_COLUMNS,
  columnRows,
  DATASETS,
  EXPENSE_COLUMNS,
  expenseRows,
  EXPLANATION_COLUMNS,
  explanationRows,
  fileName,
  parseFilter,
  type DatasetKey,
  type Filter,
  type MpData,
} from "@/lib/data/downloads-model";
import { getAllSpending } from "@/lib/data/public-data";

/** Every MP with published figures, with the invitations they've been sent. */
export async function getDownloadData(): Promise<MpData[]> {
  const [spending, invitations, comparisons] = await Promise.all([
    getAllSpending(),
    getAllInvitations(),
    getComparisons(),
  ]);
  const byMp = Map.groupBy(invitations, (i) => i.mpId);
  const cmpByMp = Map.groupBy(comparisons, (c) => c.mp_id);
  return spending.map((s) => ({
    ...s,
    invitations: byMp.get(s.mp.id) ?? [],
    comparisons: cmpByMp.get(s.mp.id) ?? [],
  }));
}

const BUILDERS: {
  [K in DatasetKey]: {
    columns: CsvColumn<never>[];
    rows: (data: MpData[], f: Filter, origin: string) => unknown[];
  };
} = {
  expenses: { columns: EXPENSE_COLUMNS as CsvColumn<never>[], rows: expenseRows },
  columns: { columns: COLUMN_COLUMNS as CsvColumn<never>[], rows: columnRows },
  explanations: { columns: EXPLANATION_COLUMNS as CsvColumn<never>[], rows: explanationRows },
};

const plain = (status: number, text: string) =>
  new Response(`${text}\n`, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });

/** GET /data/<file>.csv?mp=…&quarter=…&from=…&to=…&source=… */
export async function serveDownload(request: Request, dataset: DatasetKey): Promise<Response> {
  const url = new URL(request.url);
  const parsed = parseFilter(url.searchParams);
  if (!parsed.ok) {
    const sentence = /[.!?]$/.test(parsed.error) ? parsed.error : `${parsed.error}.`;
    return plain(400, `${sentence} See ${url.origin}/data for how to choose.`);
  }
  const filter = parsed.filter;

  const data = await getDownloadData();
  const missing = (filter.mps ?? []).filter((slug) => !data.some((d) => d.mp.slug === slug));
  if (missing.length) {
    return plain(
      404,
      `No published figures for ${missing.join(", ")}. An MP is named by the last part of their page's address, like /mps/jane-smith.`,
    );
  }

  const { columns, rows } = BUILDERS[dataset];
  const body = toCsv(columns, rows(data, filter, url.origin) as never[]);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8; header=present",
      "Content-Disposition": `attachment; filename="${fileName(DATASETS[dataset].name, filter)}"`,
      "X-Content-Type-Options": "nosniff",
      // The whole files can be found in search; a filtered slice of one shouldn't be.
      ...(url.search ? { "X-Robots-Tag": "noindex" } : {}),
    },
  });
}
