"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import { compareHref, MAX_MPS } from "@/lib/data/compare-model";
import { useHydrated } from "@/lib/use-hydrated";

export type PickerOption = {
  slug: string;
  name: string;
  detail: string;
  former: boolean;
};

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Choose up to 4 MPs and a quarter. The choice lives in the address, so a view can be shared
 * or cited, and the server builds the page from it.
 */
export function ComparePicker({
  options,
  chosen,
  quarter,
  quarters,
}: {
  options: PickerOption[];
  chosen: string[];
  quarter: string | null;
  quarters: { key: string; label: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const hydrated = useHydrated();
  const bySlug = new Map(options.map((o) => [o.slug, o]));
  const value = chosen.map((s) => bySlug.get(s)).filter((o): o is PickerOption => !!o);
  const go = (slugs: string[], q: string | null) =>
    start(() => router.push(compareHref(slugs, q), { scroll: false }));
  const full = value.length >= MAX_MPS;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start" aria-busy={pending}>
      <Autocomplete
        multiple
        className="min-w-0 flex-1"
        options={options}
        value={value}
        onChange={(_, v) =>
          go(
            v.map((o) => o.slug),
            quarter,
          )
        }
        getOptionLabel={(o) => o.name}
        isOptionEqualToValue={(a, b) => a.slug === b.slug}
        getOptionDisabled={() => full}
        filterOptions={(opts, { inputValue }) => {
          const q = fold(inputValue.trim());
          return q ? opts.filter((o) => fold(`${o.name} ${o.detail}`).includes(q)) : opts;
        }}
        groupBy={(o) => (o.former ? "Former MPs" : "Current MPs")}
        renderOption={(props, o) => {
          const { key, ...rest } = props as typeof props & { key: string };
          return (
            <li key={key} {...rest}>
              <span>
                <span className="block">{o.name}</span>
                <span className="block text-[0.8125rem] text-[#4A525C]">{o.detail}</span>
              </span>
            </li>
          );
        }}
        noOptionsText="No MP by that name"
        renderInput={(params) => (
          <TextField
            {...params}
            label={full ? `MPs (up to ${MAX_MPS})` : `Add an MP (up to ${MAX_MPS})`}
            placeholder={value.length ? undefined : "Type a name, party or electorate"}
          />
        )}
      />
      {quarters.length > 0 && (
        // A plain GET form, so the quarter can be changed before the page's scripts run.
        <form action="/compare" method="get" className="flex items-center gap-2">
          {chosen.map((slug) => (
            <input key={slug} type="hidden" name="mp" value={slug} />
          ))}
          <TextField
            select
            name="quarter"
            label="Quarter"
            value={quarter ?? quarters[0]!.key}
            onChange={(e) =>
              go(chosen, e.target.value === quarters[0]!.key ? null : e.target.value)
            }
            className="w-full sm:w-56"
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
      )}
    </div>
  );
}
