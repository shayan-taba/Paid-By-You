"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * Switch quarter on "Who answered", the same control as Compare's quarter picker. A native
 * select inside a plain GET form: choosing a quarter goes straight there once the page's
 * scripts are running, and until then (or if they never load) a Show button submits the form
 * and /responses?quarter=… redirects to the quarter's page.
 */
export function QuarterSelect({
  current,
  quarters,
}: {
  current: string;
  /** Newest first. The newest one lives at /responses. */
  quarters: { key: string; label: string }[];
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, start] = useTransition();
  return (
    <form action="/responses" method="get" className="flex items-center gap-2">
      <TextField
        select
        name="quarter"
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
        className="w-full sm:w-64"
        slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
      >
        {quarters.map((q, i) => (
          <option key={q.key} value={q.key}>
            {i === 0 ? `${q.label} (latest)` : q.label}
          </option>
        ))}
      </TextField>
      {!hydrated && (
        <Button type="submit" variant="outlined">
          Show
        </Button>
      )}
    </form>
  );
}
