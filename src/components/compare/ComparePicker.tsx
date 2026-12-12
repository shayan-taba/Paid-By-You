"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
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

type Choice = { slugs: string[]; quarter: string | null };

/**
 * Choose up to 4 MPs and a quarter. The choice lives in the address, so a view can be shared
 * or cited, and the server builds the page from it.
 *
 * The server takes a moment to build the new view, so the choice is shown straight away
 * (useOptimistic) while it loads: the MP's name appears in the box at once, a status line
 * says what's loading, and the figures below are dimmed until the new ones arrive.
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
  const [shown, show] = useOptimistic<Choice>({ slugs: chosen, quarter });
  const hydrated = useHydrated();
  const bySlug = new Map(options.map((o) => [o.slug, o]));
  const value = shown.slugs.map((s) => bySlug.get(s)).filter((o): o is PickerOption => !!o);
  const go = (slugs: string[], q: string | null) =>
    start(() => {
      show({ slugs, quarter: q });
      router.push(compareHref(slugs, q), { scroll: false });
    });
  const full = value.length >= MAX_MPS;
  const added = value.filter((o) => !chosen.includes(o.slug)).map((o) => o.name);

  return (
    <div data-pending={pending || undefined}>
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
            {shown.slugs.map((slug) => (
              <input key={slug} type="hidden" name="mp" value={slug} />
            ))}
            <TextField
              select
              name="quarter"
              label="Quarter"
              value={shown.quarter ?? quarters[0]!.key}
              onChange={(e) =>
                go(shown.slugs, e.target.value === quarters[0]!.key ? null : e.target.value)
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
      {/* Always rendered, with its height kept, so the page doesn't jump when it appears. */}
      <p
        role="status"
        className="m-0 flex h-6 items-center gap-2 pt-2 text-[0.875rem] text-[#4A525C]"
      >
        {pending && (
          <>
            <CircularProgress size={14} thickness={5} color="inherit" aria-hidden="true" />
            {added.length ? `Loading figures for ${listNames(added)}…` : "Updating the comparison…"}
          </>
        )}
      </p>
    </div>
  );
}

function listNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
