/**
 * Data for the public pages. Cached: the figures change when a release is published, a few
 * times a quarter, and MP records change weekly at most.
 */
import { dbError } from "@/lib/data/db-error";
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
  type TermRow,
} from "@/lib/data/public-model";

const MP_COLUMNS = "id, slug, full_name, party, electorate, profile_url, photo_url";
const TERM_COLUMNS =
  "mp_id, parliament_no, party, electorate, started_on, ended_on, effective_end, reason_for_leaving, status";

/** Supabase returns at most 1,000 rows per request; read every page. */
async function all<T>(
  query: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error) throw dbError(error);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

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
      db
        .from("expense_lines")
        .select("id, release_id, column_id, amount_cents, footnotes, reported_name")
        .eq("mp_id", mp.id)
        .order("id")
        .range(a, b),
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
      db
        .from("expense_columns")
        .select("id, source, key, comparison_group, name, in_total")
        .order("id")
        .range(a, b),
    ),
  ]);
  const releaseIds = [...new Set(lines.map((l) => l.release_id))];
  // Row level security only returns published releases.
  const releases = releaseIds.length
    ? await all<ReleaseRow>((a, b) =>
        db
          .from("releases")
          .select(
            "id, source, period_start, period_end, version, title, footnotes, xlsx_url, pdf_url, published_at",
          )
          .in("id", releaseIds)
          .order("id")
          .range(a, b),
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
