import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { OWN_WORDS_CLASSES } from "@/components/disclosure/identity";
import { NotDescribed } from "@/components/disclosure/NotDescribed";
import { StatusBadge } from "@/components/disclosure/StatusBadge";
import {
  FLAG_LABEL,
  FLAG_NOTE,
  flagWords,
  medianWords,
  stripMax,
  type Cell,
  type CompareColumn,
  type ComparedGroup,
  type Said,
} from "@/lib/data/compare-model";
import type { ExpenseSource } from "@/lib/data/expense-columns";
import { formatDollars } from "@/lib/format";

/**
 * One category for one quarter: each chosen MP's figure as a bar, with dashed marks at the
 * median for MPs like them and at twice it, as on the method page. Each MP is measured
 * against their own peer group, so the marks are per row.
 */
export function CompareCategory({
  label,
  group,
  source,
  columns,
}: {
  label: string;
  group: ComparedGroup;
  source: ExpenseSource;
  columns: CompareColumn[];
}) {
  const id = `${source}-${group}`;
  const max = stripMax(columns.map((c) => c.bySource[source]?.cells[group]));
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="rounded-lg border border-[#D5D9DE] bg-white p-4 sm:p-5"
    >
      <Typography variant="h3" component="h4" id={`${id}-heading`} className="mb-1 text-lg">
        {label}
      </Typography>
      <ul className="m-0 list-none p-0">
        {columns
          .filter((c) => source === "parliament" || c.bySource[source])
          .map((c) => {
            const mq = c.bySource[source];
            const cell = mq?.cells[group];
            return (
              <li key={c.mp.id} className="border-t border-[#E3E6EA] py-4 first:border-t-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <AppLink href={`/mps/${c.mp.slug}`} color="text.primary" className="font-medium">
                    {c.mp.full_name}
                  </AppLink>
                  <span className="font-semibold tabular-nums">
                    {cell ? formatDollars(cell.amountCents) : "No figure"}
                  </span>
                </div>
                {cell && (
                  <>
                    <Strip cell={cell} max={max} />
                    <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.875rem] text-[#4A525C]">
                      <span>{medianWords(cell, formatDollars)}</span>
                      {cell.small && cell.peerCount > 0 && <span>(a small group, so no flag)</span>}
                      {cell.flagged && <FlagChip />}
                    </p>
                    {cell.flagged && (
                      <p className="mt-1 mb-0 text-[0.875rem]">
                        {flagWords(cell, formatDollars)} {FLAG_NOTE}{" "}
                        <AppLink href="/method#flags">How we flag figures</AppLink>
                      </p>
                    )}
                  </>
                )}
                {mq && <SaidLine said={mq.said[group]} href={mq.answerHref} />}
              </li>
            );
          })}
      </ul>
    </section>
  );
}

/** Decorative: the words beside it carry the same numbers. */
function Strip({ cell, max }: { cell: Cell; max: number }) {
  const at = (c: number) => `${max > 0 ? Math.min(100, (Math.max(c, 0) / max) * 100) : 0}%`;
  const median = cell.medianCents;
  return (
    <div aria-hidden="true" className="relative my-2 h-7">
      <div className="absolute inset-y-1.5 left-0 w-full rounded bg-[#F4F5F7]" />
      <div
        className="absolute inset-y-1.5 left-0 rounded bg-[#4A525C]"
        style={{ width: at(cell.amountCents) }}
      />
      {median != null && median > 0 && (
        <>
          <div
            className="absolute inset-y-0 border-l-2 border-dashed border-[#1B1F24]"
            style={{ left: at(median) }}
            title="Median"
          />
          <div
            className="absolute inset-y-0 border-l-2 border-dotted border-[#8A929C]"
            style={{ left: at(median * 2) }}
            title="Twice the median"
          />
        </>
      )}
    </div>
  );
}

/** A fact about the arithmetic, in neutral grey: never red, never a warning sign (ADR-010). */
export function FlagChip() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#4A525C] bg-white px-2 py-px text-[0.8125rem] leading-5 font-medium whitespace-nowrap text-[#1B1F24]">
      <svg width={12} height={12} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 20V5m0 0h12l-2 4 2 4H4" fill="none" stroke="currentColor" strokeWidth={2.4} />
      </svg>
      {FLAG_LABEL}
    </span>
  );
}

/** What the office said about this figure, in the disclosure's colour and icon. */
function SaidLine({ said, href }: { said: Said | undefined; href: string | null }) {
  if (!said || said.kind === "none") return null;
  if (said.kind === "answered" && said.describedCents === 0 && said.lines.length === 0) {
    return (
      <p className="mt-2 mb-0 text-[0.875rem]">
        <NotDescribed cents={said.officialCents} />.
        {href && (
          <>
            {" "}
            <AppLink href={href}>Read the office&apos;s answer</AppLink>
          </>
        )}
      </p>
    );
  }
  if (said.kind === "status") {
    return (
      <p className="mt-2 mb-0">
        <StatusBadge state={said.state} label={said.label} />
      </p>
    );
  }
  return (
    <div className={`mt-3 rounded-r px-3 py-2 text-[0.9375rem] ${OWN_WORDS_CLASSES}`}>
      <div className="flex items-start gap-2 text-[#5B3A84]">
        <DisclosureIcon size={18} className="mt-0.5 shrink-0" />
        <div>
          <p className="m-0 font-semibold">
            The office described {formatDollars(said.describedCents)} of{" "}
            {formatDollars(said.officialCents)}
          </p>
          {said.lines.length > 0 && (
            <ul className="mt-1 mb-0 pl-4 text-[#1B1F24]">
              {said.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
          {href && (
            <p className="mt-1 mb-0">
              <AppLink href={href}>Read the office&apos;s answer</AppLink>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
