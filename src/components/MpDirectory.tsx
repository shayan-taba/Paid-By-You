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
import { formatDate, ordinal } from "@/lib/format";
import { partyName } from "@/lib/parties";
import type { DirectoryEntry } from "@/lib/data/public-model";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Table of MPs with a filter box. Former MPs show when and why they left. */
export function MpDirectory({ mps, former }: { mps: DirectoryEntry[]; former?: boolean }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return mps;
    return mps.filter((m) =>
      fold(
        `${m.full_name} ${partyName(m.party)} ${m.party ?? ""} ${m.electorate ?? "list"}`,
      ).includes(q),
    );
  }, [mps, query]);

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
            <TableCell>Name</TableCell>
            <TableCell className="hidden sm:table-cell">Party</TableCell>
            <TableCell className="hidden md:table-cell">
              {former ? "Last Parliament" : "Electorate"}
            </TableCell>
            {former && <TableCell className="hidden md:table-cell">Left</TableCell>}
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
