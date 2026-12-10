import type { ReactNode } from "react";
import { ExplainedBar } from "@/components/disclosure/ExplainedBar";
import { NOT_DESCRIBED_FILL, VOICE_SHADES } from "@/components/disclosure/identity";
import type { Block } from "@/lib/data/disclosure";
import { GROUP_NAMES } from "@/lib/data/expense-columns";
import { formatDollars } from "@/lib/format";
import {
  ARRANGEMENT_ONLY,
  ARRANGEMENTS,
  OUTLIER_REASONS,
  PURPOSES,
  remainders,
  TRAVEL_PARTS,
  type Answer,
  type Entry,
  type Remainder,
} from "@/lib/validation/answer";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function facts(e: Entry): string[] {
  const out: string[] = [];
  if (e.trips != null) out.push(plural(e.trips, "trip", "trips"));
  if (e.nights != null) out.push(plural(e.nights, "night", "nights"));
  if (e.arrangement) out.push(ARRANGEMENTS[e.arrangement]);
  if (e.regions) out.push(e.regions);
  return out;
}

/** "Not given": a question the office was asked and left, shown plainly, without comment. */
function NotGiven() {
  return <span className="text-[#4A525C] italic">Not given</span>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="text-[0.875rem] font-semibold text-[#4A525C]">{label}</dt>
      <dd className="m-0">{children}</dd>
    </div>
  );
}

/**
 * One answered version, figure by figure. Each figure shows a bar of what was explained and
 * what wasn't, then the office's lines in the same order, then every other question asked
 * about that figure with the answer or "Not given".
 */
export function AnswerBlocks({
  blocks,
  answer,
  familyAsked = true,
}: {
  blocks: Block[];
  answer: Answer;
  familyAsked?: boolean;
}) {
  const left = remainders(
    blocks.map((b) => ({ group: b.group, officialCents: b.officialCents, parts: b.parts })),
    answer,
  );
  return (
    <div className="flex flex-col gap-6">
      {blocks.map((b) => {
        const a = answer.blocks[b.group];
        const r = left[b.group]!;
        const byArrangement = b.group === ARRANGEMENT_ONLY;
        const entries = byArrangement ? [] : (a?.entries ?? []);
        const parts = byArrangement
          ? a?.arrangement
            ? [b.officialCents]
            : []
          : entries.map((e) => e.amount_cents);
        return (
          <section
            key={b.group}
            aria-label={`${GROUP_NAMES[b.group]}, ${formatDollars(b.officialCents)}`}
            className="rounded-lg border border-[#D5D9DE] bg-white p-4 shadow-[0_1px_2px_rgba(27,31,36,0.06)]"
          >
            <p className="mt-0 mb-2 flex items-baseline justify-between gap-4">
              <span className="font-semibold">{GROUP_NAMES[b.group]}</span>
              <span className="text-[1.125rem] font-semibold tabular-nums">
                {formatDollars(b.officialCents)}
              </span>
            </p>
            {b.parts?.length ? (
              <div className="flex flex-col gap-4">
                {b.parts
                  .filter((p) => p.officialCents > 0)
                  .map((p) => (
                    <div key={p.part}>
                      <p className="mt-0 mb-2 flex items-baseline justify-between gap-4 text-[0.9375rem]">
                        <span className="font-semibold">{TRAVEL_PARTS[p.part]}</span>
                        <span className="tabular-nums">{formatDollars(p.officialCents)}</span>
                      </p>
                      <Explained
                        entries={entries.filter((e) => e.part === p.part)}
                        official={p.officialCents}
                        r={r.parts![p.part]!}
                      />
                    </div>
                  ))}
              </div>
            ) : byArrangement ? (
              <>
                <BarWithCaption parts={parts} official={b.officialCents} r={r} />
                <dl className="m-0 flex flex-col gap-3">
                  <Row label="Owned, rented or hotel">
                    {a?.arrangement ? (
                      <span className="inline-flex items-start gap-2">
                        <Swatch index={0} />
                        <span>
                          {ARRANGEMENTS[a.arrangement]}
                          {a.arrangement_detail && (
                            <span className="block text-[#4A525C]">{a.arrangement_detail}</span>
                          )}
                        </span>
                      </span>
                    ) : (
                      <NotGiven />
                    )}
                  </Row>
                </dl>
              </>
            ) : (
              <Explained entries={entries} official={b.officialCents} r={r} />
            )}
            {a?.outlier_reason && (
              <dl className="m-0 mt-3">
                <Row label="Reason given">
                  {OUTLIER_REASONS[a.outlier_reason]}
                  {a.outlier_detail && (
                    <span className="block text-[#4A525C]">{a.outlier_detail}</span>
                  )}
                </Row>
              </dl>
            )}
          </section>
        );
      })}

      <dl className="m-0 flex flex-col gap-3 rounded-lg border border-[#D5D9DE] bg-white p-4 shadow-[0_1px_2px_rgba(27,31,36,0.06)]">
        {familyAsked && (
          <Row label="Family travel">
            {answer.family_trips != null ? (
              plural(answer.family_trips, "trip", "trips")
            ) : (
              <NotGiven />
            )}
          </Row>
        )}
        <Row label="Note for readers">
          {answer.note ? <span className="whitespace-pre-line">{answer.note}</span> : <NotGiven />}
        </Row>
      </dl>
    </div>
  );
}

function Swatch({ index }: { index: number }) {
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-xs font-semibold text-white"
      style={{ backgroundColor: VOICE_SHADES[index % VOICE_SHADES.length] }}
    >
      {index + 1}
    </span>
  );
}

function BarWithCaption({
  parts,
  official,
  r,
}: {
  parts: number[];
  official: number;
  r: Remainder;
}) {
  return (
    <>
      <ExplainedBar parts={parts} officialCents={official} />
      <p className="mt-1 mb-3 flex justify-between gap-4 text-[0.8125rem] text-[#4A525C]">
        <span>
          <strong className="text-[#5B3A84]">
            {official > 0 ? Math.min(100, Math.round((r.described / official) * 100)) : 0}%
            explained
          </strong>{" "}
          ({formatDollars(r.described)})
        </span>
        <span>Not described {formatDollars(r.notDescribed)}</span>
      </p>
    </>
  );
}

/** A bar, then the office's lines in the same order, then what's not described. */
function Explained({ entries, official, r }: { entries: Entry[]; official: number; r: Remainder }) {
  return (
    <>
      <BarWithCaption parts={entries.map((e) => e.amount_cents)} official={official} r={r} />
      <dl className="m-0 flex flex-col gap-3">
        <Row label="What it was for">
          {entries.length ? (
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {entries.map((e, i) => (
                <li key={i} className="flex items-start gap-2">
                  <Swatch index={i} />
                  <span className="min-w-0">
                    <strong className="tabular-nums">{formatDollars(e.amount_cents)}</strong> ·{" "}
                    {PURPOSES[e.purpose]}
                    {facts(e).length > 0 && (
                      <span className="text-[#4A525C]"> · {facts(e).join(" · ")}</span>
                    )}
                    {e.detail && <span className="block">{e.detail}</span>}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <NotGiven />
          )}
        </Row>
        {(r.notDescribed > 0 || r.over > 0) && (
          <Row label="Not described">
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block h-4 w-4 shrink-0 rounded-sm border border-[#D5D9DE]"
                style={{ background: NOT_DESCRIBED_FILL }}
              />
              <span className="tabular-nums">{formatDollars(r.notDescribed)}</span>
              {r.over > 0 && (
                <span className="text-[#4A525C]">
                  (the lines add up to {formatDollars(r.over)} more than the figure)
                </span>
              )}
            </span>
          </Row>
        )}
      </dl>
    </>
  );
}
