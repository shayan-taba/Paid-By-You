/**
 * Reading more rows than one request returns. Supabase returns at most 1,000 rows per
 * request, and a long `in (...)` list makes a URL the API gateway refuses, so bulk reads
 * page through results and split id lists into chunks. Every query passed in must be
 * ordered by a unique key, or pages can overlap.
 */
import { dbError } from "@/lib/data/db-error";

export const PAGE = 1000;
export const ID_CHUNK = 100;

type Page = PromiseLike<{ data: unknown; error: unknown }>;

/** Every row of a query, page by page. */
export async function all<T>(query: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw dbError(error as never);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/** Every row matching a list of ids, however long the list: chunked, then paged. */
export async function allIn<T>(
  ids: readonly string[] | readonly number[],
  query: (chunk: (string | number)[], from: number, to: number) => Page,
): Promise<T[]> {
  const chunks: (string | number)[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
  const results = await Promise.all(chunks.map((c) => all<T>((a, b) => query(c, a, b))));
  return results.flat();
}
