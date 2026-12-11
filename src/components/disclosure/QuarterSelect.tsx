"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";

/** Switch quarter on "Who answered", the same control as Compare's quarter picker. */
export function QuarterSelect({
  current,
  quarters,
}: {
  current: string;
  /** Newest first. The newest one lives at /responses. */
  quarters: { key: string; label: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <TextField
      select
      label="Quarter"
      value={current}
      aria-busy={pending}
      onChange={(e) =>
        start(() =>
          router.push(
            e.target.value === quarters[0]!.key ? "/responses" : `/responses/${e.target.value}`,
          ),
        )
      }
      className="w-full sm:w-56"
    >
      {quarters.map((q, i) => (
        <MenuItem key={q.key} value={q.key}>
          {q.label}
          {i === 0 ? " (latest)" : ""}
        </MenuItem>
      ))}
    </TextField>
  );
}
