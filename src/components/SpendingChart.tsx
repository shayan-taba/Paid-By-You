"use client";

import { BarChart } from "@mui/x-charts/BarChart";

export type ChartQuarter = {
  label: string;
  accommodationWellington: number;
  accommodationOther: number;
  travel: number;
  reportedSeparately: number;
};

const dollars = (v: number | null) =>
  v === null ? "" : `$${Math.round(v).toLocaleString("en-NZ")}`;

/**
 * Quarterly spending by comparison group, oldest on the left. Stacked groups add up to the
 * file's own total; "reported separately" sits beside them, not in the stack. Values in
 * dollars. The table under the chart has the same figures.
 */
export function SpendingChart({
  quarters,
  separateLabel,
}: {
  quarters: ChartQuarter[];
  separateLabel: string | null;
}) {
  const series = [
    {
      id: "wellington",
      label: "Wellington accommodation",
      data: quarters.map((q) => q.accommodationWellington),
      stack: "total",
      color: "#1D4F73",
      valueFormatter: dollars,
    },
    {
      id: "other",
      label: "Other accommodation",
      data: quarters.map((q) => q.accommodationOther),
      stack: "total",
      color: "#7A9CBB",
      valueFormatter: dollars,
    },
    {
      id: "travel",
      label: "Travel",
      data: quarters.map((q) => q.travel),
      stack: "total",
      color: "#B8792E",
      valueFormatter: dollars,
    },
  ];
  if (separateLabel && quarters.some((q) => q.reportedSeparately !== 0)) {
    series.push({
      id: "separate",
      label: separateLabel,
      data: quarters.map((q) => q.reportedSeparately),
      stack: "separate",
      color: "#9AA1AA",
      valueFormatter: dollars,
    });
  }
  return (
    <BarChart
      height={280}
      xAxis={[{ scaleType: "band", data: quarters.map((q) => q.label) }]}
      yAxis={[{ valueFormatter: (v: number) => `$${Math.round(v / 1000)}k`, width: 56 }]}
      series={series}
      margin={{ left: 8, right: 8, top: 8, bottom: 8 }}
      slotProps={{ legend: { position: { vertical: "top", horizontal: "start" } } }}
    />
  );
}
