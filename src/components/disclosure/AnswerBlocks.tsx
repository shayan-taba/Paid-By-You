import type { ReactNode } from "react";
import { ExplainedBar } from "@/components/disclosure/ExplainedBar";
import { NOT_DESCRIBED_FILL, VOICE_SHADES } from "@/components/disclosure/identity";
import type { Block } from "@/lib/data/disclosure";
import { GROUP_NAMES } from "@/lib/data/expense-columns";
import { formatDollars } from "@/lib/format";
import { NEGATIVE_NOTE, type Adjustment } from "@/lib/validation/questions";
import {
  ARRANGEMENT_ONLY,
  ARRANGEMENTS,
  barParts,
  OUTLIER_REASONS,
  PURPOSES,
  refundDollars,
  remainders,
  ROW_KINDS,
  TRAVEL_PARTS,
  VIP_PART,
  type Answer,
  type Entry,
  type Remainder,
} from "@/lib/validation/answer";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The facts given for a line, each with a short label so readers know what the number is. */
function facts(e: Entry): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (e.row_kind) out.push({ label: "Kind of cost", value: ROW_KINDS[e.row_kind] });
  if (e.trips != null)
    out.push({ label: e.row_kind ? "One-way trips" : "Trips", value: String(e.trips) });
  if (e.nights != null) out.push({ label: "Nights", value: String(e.nights) });
  if (e.arrangement) out.push({ label: "Stay", value: ARRANGEMENTS[e.arrangement] });
  if (e.regions) out.push({ label: "Where", value: e.regions });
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
  adjustments = [],
  familyAsked = true,
}: {
  blocks: Block[];
  answer: Answer;
  /** Figures below zero, not asked about; shown here only when the office said something. */
  adjustments?: Adjustment[];
  familyAsked?: boolean;
}) {
  const refundOnly = (answer.refunds ?? []).filter(
    (r) => !r.part && !blocks.some((b) => b.group === r.group),
  );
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
        const parts = byArrangement ? (a?.arrangement ? [b.officialCents] : []) : barParts(entries);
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
                  .filter((p) => p.officialCents !== 0)
                  .map((p) => (
                    <div key={p.part}>
                      <p className="mt-0 mb-2 flex items-baseline justify-between gap-4 text-[0.9375rem]">
                        <span className="font-semibold">{TRAVEL_PARTS[p.part]}</span>
                        <span className="tabular-nums">{formatDollars(p.officialCents)}</span>
                      </p>
                      {p.officialCents < 0 ? (
                        <>
                          <p className="m-0 text-[0.875rem] text-[#4A525C]">
                            Negative: {NEGATIVE_NOTE}, as published.
                          </p>
                          <RefundWords answer={answer} group={b.group} part={p.part} />
                        </>
                      ) : p.part === VIP_PART ? (
                        // One description covers the whole VIP amount, like Wellington.
                        <>
                          <BarWithCaption
                            parts={a?.vip_detail ? [p.officialCents] : []}
                            official={p.officialCents}
                            r={r.parts![p.part]!}
                          />
                          <dl className="m-0">
                            <Row label="What it was for">
                              {a?.vip_detail ? (
                                <span className="inline-flex items-start gap-2">
                                  <Swatch index={0} />
                                  <span>{a.vip_detail}</span>
                                </span>
                              ) : (
                                <NotGiven />
                              )}
                            </Row>
                          </dl>
                        </>
                      ) : (
                        <Explained
                          entries={entries.filter((e) => e.part === p.part)}
                          official={p.officialCents}
                          r={r.parts![p.part]!}
                        />
                      )}
                    </div>
                  ))}
              </div>
            ) : byArrangement ? (
              <>
                <BarWithCaption parts={parts} official={b.officialCents} r={r} />
                <dl className="m-0 flex flex-col gap-3">
                  <Row label="Where they stayed">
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

      {refundOnly.map((r) => {
        const cents = adjustments.find((a) => a.group === r.group)?.officialCents;
        return (
          <section
            key={r.group}
            aria-label={`${GROUP_NAMES[r.group as keyof typeof GROUP_NAMES] ?? r.group}, a refund or adjustment`}
            className="rounded-lg border border-[#D5D9DE] bg-white p-4 shadow-[0_1px_2px_rgba(27,31,36,0.06)]"
          >
            <p className="mt-0 mb-1 flex items-baseline justify-between gap-4">
              <span className="font-semibold">
                {GROUP_NAMES[r.group as keyof typeof GROUP_NAMES] ?? r.group}
              </span>
              {cents != null && (
                <span className="text-[1.125rem] font-semibold tabular-nums">
                  {formatDollars(cents)}
                </span>
              )}
            </p>
            <p className="m-0 text-[0.875rem] text-[#4A525C]">
              Negative: {NEGATIVE_NOTE}, as published.
            </p>
            <RefundWords answer={answer} group={r.group} />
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

/** A refund line's marker: a minus sign, neutral, since it takes no part of the bar. */
function RefundSwatch() {
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-[#8E79B0] bg-white text-sm font-semibold text-[#5B3A84]"
    >
      −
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
      <BarWithCaption parts={barParts(entries)} official={official} r={r} />
      <h3 className="mt-0 mb-2 text-[0.875rem] font-semibold text-[#4A525C]">Breakdown</h3>
      {entries.length ? (
        <ol className="m-0 mb-3 flex list-none flex-col gap-2 p-0">
          {entries.map((e, i) => (
            <li key={i} className="flex items-start gap-3 rounded border border-[#E3E6EA] p-3">
              {e.refund ? <RefundSwatch /> : <Swatch index={i} />}
              <div className="min-w-0 flex-1">
                <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-semibold">
                    {e.refund
                      ? `Refund or adjustment${e.purpose ? `: ${PURPOSES[e.purpose]}` : ""}`
                      : PURPOSES[e.purpose!]}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {e.refund
                      ? refundDollars(e.amount_cents, formatDollars)
                      : formatDollars(e.amount_cents)}
                  </span>
                </p>
                {facts(e).length > 0 && (
                  <dl className="m-0 mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[0.875rem]">
                    {facts(e).map((f) => (
                      <div key={f.label} className="flex gap-1">
                        <dt className="text-[#4A525C]">{f.label}</dt>
                        <dd className="m-0">{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {e.detail && (
                  <p className="mt-2 mb-0 border-l-2 border-[#8E79B0] pl-3 text-[0.9375rem]">
                    {e.detail}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-0 mb-3">
          <NotGiven />
        </p>
      )}
      <dl className="m-0 flex flex-col gap-3">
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
                  (the expenses add up to {formatDollars(r.over)} more than the figure)
                </span>
              )}
            </span>
          </Row>
        )}
      </dl>
    </>
  );
}

/** What the office said about a refund, if anything. */
function RefundWords({ answer, group, part }: { answer: Answer; group: string; part?: string }) {
  const r = (answer.refunds ?? []).find(
    (x) => x.group === group && (x.part ?? "") === (part ?? ""),
  );
  if (!r) return null;
  return (
    <p className="mt-2 mb-0 border-l-4 border-[#8E79B0] bg-[#F5F1FA] px-3 py-2 text-[0.9375rem]">
      <span className="block text-[0.8125rem] font-semibold text-[#5B3A84]">About the refund</span>
      {r.note}
    </p>
  );
}
