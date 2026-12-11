"use client";

import { useState } from "react";
import { LineChart } from "@mui/x-charts/LineChart";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import type { ComparedGroup, HistoryPoint } from "@/lib/data/compare-model";
import { formatDollars } from "@/lib/format";

const dollars = (v: number | null) =>
  v === null ? "" : `$${Math.round(v).toLocaleString("en-NZ")}`;

/**
 * One MP's figure each quarter beside the median for MPs like them, so a one-off spike is
 * easy to tell from a pattern. Ink for the MP, dashed grey for the median: plum stays the
 * office's own words. The table underneath has the same numbers.
 */
export function CompareHistory({
  name,
  groups,
}: {
  name: string;
  groups: { group: ComparedGroup; label: string; points: HistoryPoint[] }[];
}) {
  const [group, setGroup] = useState<ComparedGroup>(
    groups.find((g) => g.group === "total")?.group ?? groups[0]!.group,
  );
  const current = groups.find((g) => g.group === group) ?? groups[0]!;
  const pts = current.points;
  if (!pts.length) return null;

  return (
    <figure className="m-0 rounded border border-[#D5D9DE] p-4">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">{name}</span>
        <TextField
          select
          size="small"
          label="Category"
          value={group}
          onChange={(e) => setGroup(e.target.value as ComparedGroup)}
          className="w-56"
        >
          {groups.map((g) => (
            <MenuItem key={g.group} value={g.group}>
              {g.label}
            </MenuItem>
          ))}
        </TextField>
      </figcaption>
      <div
        role="img"
        aria-label={`${name}: ${current.label.toLowerCase()} each quarter beside the peer median. The table below has the figures.`}
      >
        <LineChart
          height={220}
          xAxis={[{ scaleType: "point", data: pts.map((p) => p.label) }]}
          yAxis={[
            { min: 0, valueFormatter: (v: number) => `$${Math.round(v / 1000)}k`, width: 52 },
          ]}
          series={[
            {
              id: "mp",
              label: name,
              data: pts.map((p) => p.amountCents / 100),
              color: "#1B1F24",
              curve: "linear",
              valueFormatter: dollars,
            },
            {
              id: "median",
              label: "Peer median",
              data: pts.map((p) => (p.medianCents == null ? null : p.medianCents / 100)),
              color: "#8A929C",
              valueFormatter: dollars,
              showMark: false,
              curve: "linear",
            },
          ]}
          sx={{ "& .MuiLineElement-series-median": { strokeDasharray: "6 4" } }}
          margin={{ left: 8, right: 16, top: 8, bottom: 8 }}
          slotProps={{ legend: { position: { vertical: "top", horizontal: "start" } } }}
        />
      </div>
      <details className="mt-2 text-[0.9375rem]">
        <summary className="cursor-pointer">The figures as a table</summary>
        <table className="mt-2 w-full max-w-md border-collapse text-left tabular-nums">
          <caption className="sr-only">
            {name}: {current.label} each quarter, and the peer median
          </caption>
          <thead>
            <tr>
              <th scope="col" className="py-1 font-medium">
                Quarter
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                {name}
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Peer median
              </th>
            </tr>
          </thead>
          <tbody>
            {[...pts].reverse().map((p) => (
              <tr key={p.key} className="border-t border-[#E3E6EA]">
                <th scope="row" className="py-1 font-normal">
                  {p.label}
                  {p.spansElection && " (spans an election)"}
                </th>
                <td className="py-1 text-right">{formatDollars(p.amountCents)}</td>
                <td className="py-1 text-right">
                  {p.medianCents == null ? "None" : formatDollars(p.medianCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
