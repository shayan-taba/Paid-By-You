"use client";

import { useMemo, useState } from "react";
import TextField from "@mui/material/TextField";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import { AppLink } from "@/components/AppLink";
import { MpPhoto } from "@/components/MpPhoto";
import { PartyTag } from "@/components/PartyTag";
import { SortHeader } from "@/components/SortHeader";
import { formatDate, ordinal } from "@/lib/format";
import { partyName } from "@/lib/parties";
import type { DirectoryEntry } from "@/lib/data/public-model";
import { sortDirectory, type DirectorySort } from "@/lib/data/directory-sort";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Table of MPs with a filter box and sortable columns, surname A to Z by default. The sort is
 * in the address (?sort=&dir=), like "Who answered". Former MPs show when and why they left.
 */
export function MpDirectory({
  mps,
  former,
  sort = { key: "mp", dir: "asc" },
}: {
  mps: DirectoryEntry[];
  former?: boolean;
  sort?: DirectorySort;
}) {
  const [query, setQuery] = useState("");
  const sorted = useMemo(() => sortDirectory(mps, sort, partyName), [mps, sort]);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return sorted;
    return sorted.filter((m) =>
      fold(
        `${m.full_name} ${partyName(m.party)} ${m.party ?? ""} ${m.electorate ?? "list"}`,
      ).includes(q),
    );
  }, [sorted, query]);

  const h = { sort, base: former ? "/mps/former" : "/mps", defaultKey: "mp" as const };

  return (
    <div>
      <TextField
        label="Filter by name, party or electorate"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        size="small"
        fullWidth
        className="mb-2 max-w-md"
      />
      <p className="mb-4 text-sm text-[#4A525C]" aria-live="polite">
        Showing {shown.length} of {mps.length}
      </p>
      <Table size="small" aria-label={former ? "Former MPs" : "Current MPs"}>
        <TableHead>
          <TableRow>
            <SortHeader {...h} label="Name" column="mp" />
            <SortHeader {...h} label="Party" column="party" className="hidden sm:table-cell" />
            {former ? (
              <SortHeader
                {...h}
                label="Last Parliament"
                column="parliament"
                className="hidden md:table-cell"
              />
            ) : (
              <SortHeader
                {...h}
                label="Electorate"
                column="electorate"
                className="hidden md:table-cell"
              />
            )}
            {former && (
              <SortHeader {...h} label="Left" column="left" className="hidden md:table-cell" />
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {shown.map((m) => (
            <TableRow key={m.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <MpPhoto name={m.full_name} url={m.photo_url} size={32} />
                  <div>
                    <AppLink href={`/mps/${m.slug}`} className="font-medium">
                      {m.full_name}
                    </AppLink>
                    <div className="text-sm text-[#4A525C] sm:hidden">
                      {partyName(m.party)}
                      {!former && ` · ${m.electorate ?? "List"}`}
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                <PartyTag party={m.party} />
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {former ? m.lastParliament && ordinal(m.lastParliament) : (m.electorate ?? "List")}
              </TableCell>
              {former && (
                <TableCell className="hidden md:table-cell">
                  {m.leftOn ? formatDate(m.leftOn) : "Not recorded"}
                  {m.leftReason && (
                    <span className="block text-sm text-[#4A525C]">{m.leftReason}</span>
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
