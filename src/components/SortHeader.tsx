import NextLink from "next/link";
import TableCell from "@mui/material/TableCell";

export type SortDir = "asc" | "desc";

/**
 * A column header that sorts the table. A link, so the order is in the address and works
 * without JavaScript; aria-sort tells screen readers which column is sorted and how. The
 * default order (first key, ascending) is the plain address, which is also the canonical one.
 */
export function SortHeader<K extends string>({
  label,
  column,
  sort,
  base,
  defaultKey,
  className,
}: {
  label: string;
  column: K;
  sort: { key: K; dir: SortDir };
  base: string;
  defaultKey: K;
  className?: string;
}) {
  const active = sort.key === column;
  const next: SortDir = active && sort.dir === "asc" ? "desc" : "asc";
  const href =
    column === defaultKey && next === "asc"
      ? base
      : `${base}?sort=${column}${next === "desc" ? "&dir=desc" : ""}`;
  return (
    <TableCell
      className={className}
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
    >
      <NextLink
        href={href}
        scroll={false}
        className="inline-flex items-center gap-1 font-semibold text-inherit no-underline hover:underline"
      >
        {label}
        <span aria-hidden="true" className={active ? "text-[#1F2328]" : "text-[#A0A7AF]"}>
          {active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
        </span>
        <span className="sr-only">
          {active
            ? `, sorted ${sort.dir === "asc" ? "ascending" : "descending"}. Select to reverse.`
            : ", select to sort"}
        </span>
      </NextLink>
    </TableCell>
  );
}
