/**
 * Data for the public pages. Cached: the figures change when a release is published, a few
 * times a quarter, and MP records change weekly at most.
 */
import { dbError } from "@/lib/data/db-error";
import { all } from "@/lib/data/paged";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import {
  buildDirectory,
  buildSpending,
  type ColumnRow,
  type LineParliamentRow,
  type LineRow,
  type MpRow,
  type ReleaseRow,
  type QuarterFigures,
  type TermRow,
} from "@/lib/data/public-model";

const MP_COLUMNS = "id, slug, full_name, party, electorate, profile_url, photo_url";
const LINE_COLUMNS =
  "id, release_id, column_id, amount_cents, footnotes, reported_name, reported_party";
const COLUMN_COLUMNS = "id, source, key, comparison_group, name, in_total";
const RELEASE_COLUMNS =
  "id, source, period_start, period_end, version, title, footnotes, xlsx_url, pdf_url, published_at";
const TERM_COLUMNS =
  "mp_id, parliament_no, party, electorate, started_on, ended_on, effective_end, reason_for_leaving, status";

export async function getDirectory() {
  "use cache";
  cacheLife("hours");
  cacheTag("mps");
  const db = createPublicClient();
  const [mps, terms] = await Promise.all([
    all<MpRow>((a, b) => db.from("mps_public").select(MP_COLUMNS).order("id").range(a, b)),
    all<TermRow>((a, b) =>
      db.from("mp_terms_effective").select(TERM_COLUMNS).order("mp_id").range(a, b),
    ),
  ]);
  return buildDirectory(mps, terms);
}

export async function getProfile(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("mps", "expenses", `mp:${slug}`);
  const db = createPublicClient();
  const { data: mp, error } = await db
    .from("mps_public")
    .select(MP_COLUMNS)
    .eq("slug", slug)
    .maybeSingle<MpRow>();
  if (error) throw dbError(error);
  if (!mp) return null;

  const [terms, allTerms, firstTerm, lines, lineParliaments, columns] = await Promise.all([
    all<TermRow>((a, b) =>
      db
        .from("mp_terms_effective")
        .select(TERM_COLUMNS)
        .eq("mp_id", mp.id)
        .order("started_on")
        .range(a, b),
    ),
    // Only to know which Parliament is current.
    db
      .from("mp_terms")
      .select("parliament_no")
      .order("parliament_no", { ascending: false })
      .limit(1),
    // The earliest Parliament imported, so the page can say where the records start.
    db.from("mp_terms").select("parliament_no").order("parliament_no").limit(1),
    all<LineRow>((a, b) =>
      db.from("expense_lines").select(LINE_COLUMNS).eq("mp_id", mp.id).order("id").range(a, b),
    ),
    all<LineParliamentRow>((a, b) =>
      db
        .from("expense_line_parliaments")
        .select("expense_line_id, parliaments, spans_election")
        .eq("mp_id", mp.id)
        .order("expense_line_id")
        .range(a, b),
    ),
    all<ColumnRow>((a, b) =>
      db.from("expense_columns").select(COLUMN_COLUMNS).order("id").range(a, b),
    ),
  ]);
  const releaseIds = [...new Set(lines.map((l) => l.release_id))];
  // Row level security only returns published releases.
  const releases = releaseIds.length
    ? await all<ReleaseRow>((a, b) =>
        db.from("releases").select(RELEASE_COLUMNS).in("id", releaseIds).order("id").range(a, b),
      )
    : [];

  const latest = (allTerms.data?.[0]?.parliament_no as number | undefined) ?? null;
  const current = terms.some(
    (t) => t.parliament_no === latest && t.ended_on === null && t.status !== "ended",
  );
  return {
    mp,
    terms,
    current,
    currentParliament: latest,
    firstParliament: (firstTerm.data?.[0]?.parliament_no as number | undefined) ?? null,
    spending: buildSpending(releases, columns, lines, lineParliaments),
  };
}

export type Profile = NonNullable<Awaited<ReturnType<typeof getProfile>>>;

/** The earliest Parliament imported, so pages can say where the records start. */
export async function getFirstParliament() {
  "use cache";
  cacheLife("hours");
  cacheTag("mps");
  const { data, error } = await createPublicClient()
    .from("mp_terms")
    .select("parliament_no")
    .order("parliament_no")
    .limit(1);
  if (error) throw dbError(error);
  return (data?.[0]?.parliament_no as number | undefined) ?? null;
}

export type MpSpending = { mp: MpRow; spending: QuarterFigures[] };

/**
 * Every MP's published figures, for the data downloads (charter J1). Built per MP by the same
 * buildSpending as the MP's own page, so a download always matches what the page shows.
 */
export async function getAllSpending(): Promise<MpSpending[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("mps", "expenses");
  const db = createPublicClient();
  const [mps, releases, columns, lines, lineParliaments] = await Promise.all([
    all<MpRow>((a, b) => db.from("mps_public").select(MP_COLUMNS).order("id").range(a, b)),
    // Row level security only returns published releases.
    all<ReleaseRow>((a, b) => db.from("releases").select(RELEASE_COLUMNS).order("id").range(a, b)),
    all<ColumnRow>((a, b) =>
      db.from("expense_columns").select(COLUMN_COLUMNS).order("id").range(a, b),
    ),
    all<LineRow & { mp_id: string }>((a, b) =>
      db.from("expense_lines").select(`${LINE_COLUMNS}, mp_id`).order("id").range(a, b),
    ),
    all<LineParliamentRow & { mp_id: string }>((a, b) =>
      db
        .from("expense_line_parliaments")
        .select("expense_line_id, mp_id, parliaments, spans_election")
        .order("expense_line_id")
        .range(a, b),
    ),
  ]);
  const linesByMp = Map.groupBy(lines, (l) => l.mp_id);
  const parlByMp = Map.groupBy(lineParliaments, (p) => p.mp_id);
  return mps
    .filter((mp) => linesByMp.has(mp.id))
    .map((mp) => ({
      mp,
      spending: buildSpending(releases, columns, linesByMp.get(mp.id)!, parlByMp.get(mp.id) ?? []),
    }))
    .filter((m) => m.spending.length > 0);
}
