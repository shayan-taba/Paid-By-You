"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import {
  declineInvitation,
  saveDraft,
  submitAnswer,
  type ActionResult,
} from "@/app/office/actions";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { ExplainedBar } from "@/components/disclosure/ExplainedBar";
import type { Block } from "@/lib/data/disclosure";
import { formatDollars, formatNzDate } from "@/lib/format";
import {
  emptyRow,
  isBlank,
  toAnswer,
  type BlockForm,
  type FormState,
  type Row,
} from "@/lib/validation/answer-form";
import {
  ARRANGEMENT_ONLY,
  ARRANGEMENTS,
  ASKED_GROUPS,
  ENTRY_FIELDS,
  EXAMPLES,
  MAX_ENTRIES,
  PURPOSES,
  QUESTION_NAMES,
  TRAVEL_PARTS,
  parseDollars,
  regionsLabel,
  remainders,
  type Answer,
  type Remainder,
  type TravelPart,
} from "@/lib/validation/answer";

/** The form as typed, read loosely so the bars and totals move as the office types. */
function liveRemainders(blocks: Block[], form: FormState) {
  const answer: Answer = { blocks: {} };
  for (const b of blocks) {
    const bf = form.blocks[b.group]!;
    answer.blocks[b.group] = {
      entries: bf.rows.map((r) => ({
        amount_cents: parseDollars(r.amount) ?? 0,
        purpose: "other",
        ...(r.part ? { part: r.part as TravelPart } : {}),
      })),
      ...(bf.arrangement ? { arrangement: bf.arrangement as never } : {}),
    };
  }
  return remainders(
    blocks.map((b) => ({ group: b.group, officialCents: b.officialCents, parts: b.parts })),
    answer,
  );
}

const pct = (r: Remainder, official: number) =>
  official > 0 ? Math.min(100, Math.round((r.described / official) * 100)) : 100;

export function AnswerForm({
  invitationId,
  blocks,
  info,
  parliament,
  initial,
  hasAnswer,
  closesAt,
  aside,
}: {
  invitationId: string;
  blocks: Block[];
  info: Block[];
  parliament: boolean;
  initial: FormState;
  hasAnswer: boolean;
  closesAt: string | null;
  /** Panel shown beside the form on wide screens and after it on narrow ones. */
  aside?: ReactNode;
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ActionResult | null>(null);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [pending, start] = useTransition();

  const left = useMemo(() => liveRemainders(blocks, form), [blocks, form]);

  const setRow = (group: string, i: number, patch: Partial<Row>) =>
    setForm((f) => {
      const rows = f.blocks[group]!.rows.map((r, j) => (j === i ? { ...r, ...patch } : r));
      return { ...f, blocks: { ...f.blocks, [group]: { ...f.blocks[group]!, rows } } };
    });
  const setBlock = (group: string, patch: Partial<BlockForm>) =>
    setForm((f) => ({ ...f, blocks: { ...f.blocks, [group]: { ...f.blocks[group]!, ...patch } } }));

  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setResult(null);
      setResult(await fn());
    });

  const onSubmit = () => {
    const { answer, errors: errs } = toAnswer(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      setResult({ ok: false, error: "Check the highlighted fields. Nothing was published." });
      return;
    }
    run(() => submitAnswer(invitationId, answer));
  };

  const err = (key: string) => errors[key];
  const nil = ASKED_GROUPS.filter((g) => !blocks.some((b) => b.group === g));

  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-12">
      <div className="flex flex-col gap-6 lg:col-start-2 lg:row-start-1">
        {aside && <div className="hidden lg:block">{aside}</div>}
        <Progress blocks={blocks} left={left} />
      </div>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="flex min-w-0 flex-col gap-10 lg:col-start-1 lg:row-start-1"
      >
        <DisclosurePanel label="How your answer will appear">
          <p className="m-0 text-[0.9375rem]">
            Each figure is shown as a bar: the parts you explain, and anything not described. Your
            answer sits next to the official figures, labelled as your office&apos;s own words. The
            bars below fill in as you type.
          </p>
        </DisclosurePanel>

        {blocks.map((b, n) => {
          const bf = form.blocks[b.group]!;
          const headingId = `q-${b.group}`;
          const lines = (part?: TravelPart) => (
            <LinesQuestion
              block={b}
              part={part}
              bf={bf}
              remainder={part ? left[b.group]!.parts![part]! : left[b.group]!}
              official={
                part ? b.parts!.find((p) => p.part === part)!.officialCents : b.officialCents
              }
              err={err}
              setRow={(i, patch) => setRow(b.group, i, patch)}
              setRows={(rows) => setBlock(b.group, { rows })}
            />
          );
          return (
            <fieldset
              key={b.group}
              id={headingId}
              aria-labelledby={`${headingId}-heading`}
              className="m-0 scroll-mt-6 border-0 p-0"
            >
              <Typography variant="h3" component="h2" id={`${headingId}-heading`} className="mb-3">
                {n + 1}. {QUESTION_NAMES[b.group]}: {formatDollars(b.officialCents)}
              </Typography>
              {b.group === ARRANGEMENT_ONLY ? (
                <ArrangementQuestion
                  bf={bf}
                  official={b.officialCents}
                  err={err}
                  onChange={(patch) => setBlock(b.group, patch)}
                />
              ) : b.parts?.length ? (
                <div className="flex flex-col gap-6">
                  {b.parts.map((p) => (
                    <section
                      key={p.part}
                      id={`${headingId}-${p.part}`}
                      aria-labelledby={`${headingId}-${p.part}-heading`}
                      className="scroll-mt-6 rounded-lg border border-[#D5D9DE] p-4"
                    >
                      <Typography
                        variant="h4"
                        component="h3"
                        id={`${headingId}-${p.part}-heading`}
                        className="mb-1 text-[1.0625rem] font-semibold"
                      >
                        {TRAVEL_PARTS[p.part]}: {formatDollars(p.officialCents)}
                      </Typography>
                      {p.vipCents > 0 && (
                        <p className="mt-0 mb-2 text-[0.875rem] text-[#4A525C]">
                          Includes {formatDollars(p.vipCents)} of VIP transport, as published.
                        </p>
                      )}
                      {p.officialCents === 0 ? (
                        <p className="m-0 text-[0.9375rem] text-[#4A525C]">
                          Nil this quarter, so nothing to explain.
                        </p>
                      ) : (
                        lines(p.part)
                      )}
                    </section>
                  ))}
                </div>
              ) : (
                lines()
              )}
            </fieldset>
          );
        })}

        {(nil.length > 0 || info.length > 0) && (
          <div className="flex flex-col gap-1 text-[0.9375rem] text-[#4A525C]">
            {nil.map((g) => (
              <p key={g} className="m-0">
                {QUESTION_NAMES[g]}: nil this quarter, so nothing to explain.
              </p>
            ))}
            {info.map((b) => (
              <p key={b.group} className="m-0">
                {QUESTION_NAMES[b.group]}: {formatDollars(b.officialCents)}. These are official
                delegations, already published by Parliament, so we don&apos;t ask about them.
              </p>
            ))}
          </div>
        )}

        {parliament && (
          <TextField
            label={`${blocks.length + 1}. Family travel (number of trips)`}
            value={form.family_trips}
            onChange={(e) => setForm({ ...form, family_trips: e.target.value })}
            error={!!err("family_trips")}
            helperText={
              err("family_trips") ?? "A whole number. Leave blank if you'd rather not say."
            }
            slotProps={{ htmlInput: { inputMode: "numeric" } }}
            className="w-full sm:w-96"
          />
        )}
        <TextField
          label="Anything you'd like readers to know about these figures? (optional)"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          error={!!err("note")}
          helperText={err("note") ?? `${form.note.length}/500`}
          slotProps={{ htmlInput: { maxLength: 500 } }}
          multiline
          minRows={3}
        />

        <Typography variant="body2" color="text.secondary" className="max-w-2xl">
          Readers will look for specifics, so include the detail that explains each figure. Leave
          out anything that could put someone&apos;s safety or privacy at risk: upcoming travel,
          home addresses and the names of family or staff.
        </Typography>

        <div className="flex flex-col gap-3">
          {result && (
            <Alert severity={result.ok ? "success" : "error"} role="status">
              {result.ok ? result.message : result.error}
            </Alert>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="contained" loading={pending} className="min-h-11">
              {hasAnswer ? "Publish this update" : "Submit and publish"}
            </Button>
            <Button
              variant="outlined"
              disabled={pending}
              className="min-h-11"
              onClick={() => run(() => saveDraft(invitationId, form))}
            >
              Save draft
            </Button>
          </div>
          <Typography variant="body2" color="text.secondary">
            Submitting publishes straight away, next to the figures.
            {hasAnswer && " Your earlier version stays visible in the history."} Drafts are private
            to your office.
          </Typography>
          <Typography variant="body2" color="text.secondary">
            You can update your answer until{" "}
            {closesAt ? formatNzDate(closesAt) : "the next quarter's invitations go out"}. After
            that, reply to the invitation email to correct it.
          </Typography>
          {!hasAnswer && (
            <div className="mt-4">
              {confirmDecline ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Typography variant="body2">
                    The MP&apos;s page will say they declined to answer this quarter.
                  </Typography>
                  <Button
                    color="primary"
                    variant="outlined"
                    className="min-h-11"
                    onClick={() => run(() => declineInvitation(invitationId))}
                  >
                    Yes, decline
                  </Button>
                  <Button className="min-h-11" onClick={() => setConfirmDecline(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button size="small" onClick={() => setConfirmDecline(true)}>
                  Decline to answer this quarter
                </Button>
              )}
            </div>
          )}
        </div>
      </form>
      {aside && <div className="lg:hidden">{aside}</div>}
    </div>
  );
}

type Err = (key: string) => string | undefined;

/** Where the office is up to: each section and how much of it is explained. */
function Progress({ blocks, left }: { blocks: Block[]; left: ReturnType<typeof liveRemainders> }) {
  const items = blocks.flatMap((b, n) => {
    const r = left[b.group]!;
    const top = {
      href: `#q-${b.group}`,
      label: `${n + 1}. ${QUESTION_NAMES[b.group]}`,
      pct: pct(r, b.officialCents),
      sub: false,
    };
    const subs = (b.parts ?? [])
      .filter((p) => p.officialCents > 0)
      .map((p) => ({
        href: `#q-${b.group}-${p.part}`,
        label: TRAVEL_PARTS[p.part],
        pct: pct(r.parts![p.part]!, p.officialCents),
        sub: true,
      }));
    return [top, ...subs];
  });
  return (
    <nav
      aria-label="Your progress"
      className="rounded border border-[#D5D9DE] bg-[#F5F1FA] p-4 lg:sticky lg:top-6"
    >
      <p className="mt-0 mb-2 text-[0.875rem] font-semibold text-[#4A525C]">Your progress</p>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((it) => (
          <li key={it.href} className={it.sub ? "pl-4" : ""}>
            <a href={it.href} className="block text-[0.9375rem] text-[#1B1F24] no-underline">
              <span className="flex justify-between gap-2">
                <span className={it.sub ? "" : "font-medium"}>{it.label}</span>
                <span className="text-[#5B3A84] tabular-nums">{it.pct}%</span>
              </span>
              <span aria-hidden="true" className="mt-1 block h-1.5 rounded-full bg-[#E3E6EA]">
                <span
                  className="block h-full rounded-full bg-[#5B3A84]"
                  style={{ width: `${it.pct}%` }}
                />
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The bar for one section, with what's explained so far in words. */
function SectionBar({ parts, official, r }: { parts: number[]; official: number; r: Remainder }) {
  return (
    <div className="mb-4">
      <ExplainedBar parts={parts} officialCents={official} />
      <p
        className="mt-1 mb-0 flex flex-wrap justify-between gap-x-4 text-[0.875rem]"
        aria-live="polite"
      >
        <span>
          <strong className="text-[#5B3A84]">{pct(r, official)}% explained</strong> (
          {formatDollars(r.described)})
        </span>
        <span className="text-[#4A525C]">
          {r.over > 0
            ? `The lines add up to ${formatDollars(r.over)} more than the figure`
            : `Not yet described: ${formatDollars(r.notDescribed)}`}
        </span>
      </p>
    </div>
  );
}

/** A worked example, laid out like the fields it fills, until the office starts typing. */
function Example({ fields }: { fields?: { label: string; value: string }[] }) {
  if (!fields) return null;
  return (
    <div className="mb-4">
      <p className="mt-0 mb-1 text-[0.875rem] font-semibold text-[#4A525C]">For example</p>
      <dl className="m-0 flex flex-wrap gap-2">
        {fields.map((f) => (
          <div
            key={f.label}
            className="rounded border border-dashed border-[#B9C0C8] bg-[#F9FAFB] px-2 py-1"
          >
            <dt className="text-[0.75rem] text-[#4A525C]">{f.label}</dt>
            <dd className="m-0 text-[0.9375rem]">{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Wellington accommodation: the arrangement covers the whole figure, so there are no lines. */
function ArrangementQuestion({
  bf,
  official,
  err,
  onChange,
}: {
  bf: BlockForm;
  official: number;
  err: Err;
  onChange: (patch: Partial<BlockForm>) => void;
}) {
  const key = `blocks.${ARRANGEMENT_ONLY}.arrangement_detail`;
  const described = bf.arrangement ? official : 0;
  return (
    <>
      <SectionBar
        parts={described ? [described] : []}
        official={official}
        r={{ described, notDescribed: official - described, over: 0 }}
      />
      <p className="mt-0 mb-4 text-[0.9375rem]">
        Giving the arrangement describes the whole figure.
      </p>
      {!bf.arrangement && !bf.arrangement_detail && <Example fields={EXAMPLES[ARRANGEMENT_ONLY]} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <TextField
          select
          label="Owned, rented, hotel or other?"
          value={bf.arrangement}
          onChange={(e) => onChange({ arrangement: e.target.value })}
          className="sm:col-span-3"
        >
          <MenuItem value="">Not saying</MenuItem>
          {Object.entries(ARRANGEMENTS).map(([k, v]) => (
            <MenuItem key={k} value={k}>
              {v}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label={
            bf.arrangement === "other"
              ? "What the arrangement is (needed for Other)"
              : "Anything else worth knowing (optional)"
          }
          value={bf.arrangement_detail}
          onChange={(e) => onChange({ arrangement_detail: e.target.value })}
          error={!!err(key)}
          helperText={err(key) ?? `${bf.arrangement_detail.length}/300`}
          slotProps={{ htmlInput: { maxLength: 300 } }}
          multiline
          className="sm:col-span-3"
        />
      </div>
    </>
  );
}

/** Up to 5 lines, each an amount with what it was for. For split travel, one part's lines. */
function LinesQuestion({
  block,
  part,
  bf,
  remainder,
  official,
  err,
  setRow,
  setRows,
}: {
  block: Block;
  part?: TravelPart;
  bf: BlockForm;
  remainder: Remainder;
  official: number;
  err: Err;
  setRow: (i: number, patch: Partial<Row>) => void;
  setRows: (rows: Row[]) => void;
}) {
  const fields = ENTRY_FIELDS[block.group];
  const name = part ? TRAVEL_PARTS[part] : QUESTION_NAMES[block.group];
  // Lines keep their place in the block's list, so errors and edits use the same index.
  const mine = bf.rows.map((r, i) => ({ r, i })).filter(({ r }) => (part ? r.part === part : true));
  const example = EXAMPLES[part ? `${block.group}:${part}` : block.group];
  return (
    <>
      <SectionBar
        parts={mine.map(({ r }) => parseDollars(r.amount) ?? 0)}
        official={official}
        r={remainder}
      />
      {mine.every(({ r }) => isBlank(r)) && <Example fields={example} />}

      <div className="flex flex-col gap-4">
        {mine.map(({ r, i }, n) => {
          const key = `blocks.${block.group}.entries.${i}`;
          const count = (field: "trips" | "nights", label: string, hint: string) => (
            <TextField
              label={label}
              value={r[field]}
              onChange={(e) => setRow(i, { [field]: e.target.value })}
              error={!!err(`${key}.${field}`)}
              helperText={err(`${key}.${field}`) ?? hint}
              slotProps={{ htmlInput: { inputMode: "numeric" } }}
              className="sm:col-span-2"
            />
          );
          return (
            <div
              key={i}
              role="group"
              aria-label={`${name}, line ${n + 1}`}
              className="grid grid-cols-1 gap-3 rounded border border-[#D5D9DE] p-4 sm:grid-cols-6"
            >
              <TextField
                label="Amount ($)"
                value={r.amount}
                onChange={(e) => setRow(i, { amount: e.target.value })}
                error={!!err(`${key}.amount_cents`)}
                helperText={err(`${key}.amount_cents`)}
                slotProps={{ htmlInput: { inputMode: "decimal" } }}
                className="sm:col-span-2"
              />
              <TextField
                select
                label="Purpose"
                value={r.purpose}
                onChange={(e) => setRow(i, { purpose: e.target.value })}
                error={!!err(`${key}.purpose`)}
                helperText={err(`${key}.purpose`)}
                className="sm:col-span-4"
              >
                {Object.entries(PURPOSES).map(([k, v]) => (
                  <MenuItem key={k} value={k}>
                    {v}
                  </MenuItem>
                ))}
              </TextField>
              {fields.trips && count("trips", "Number of trips", "Return journeys this covers")}
              {fields.nights && count("nights", "Number of nights", "Nights this covers")}
              {fields.arrangement && (
                <TextField
                  select
                  label="Hotel, rented, owned?"
                  value={r.arrangement}
                  onChange={(e) => setRow(i, { arrangement: e.target.value })}
                  className="sm:col-span-2"
                >
                  <MenuItem value="">Not saying</MenuItem>
                  {Object.entries(ARRANGEMENTS).map(([k, v]) => (
                    <MenuItem key={k} value={k}>
                      {v}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              {fields.regions && (
                <TextField
                  label={regionsLabel(block.group, part)}
                  value={r.regions}
                  onChange={(e) => setRow(i, { regions: e.target.value })}
                  slotProps={{ htmlInput: { maxLength: 100 } }}
                  className={fields.arrangement ? "sm:col-span-2" : "sm:col-span-4"}
                />
              )}
              <TextField
                label={
                  r.purpose === "other"
                    ? "What it was for (needed for Other)"
                    : "What it was for (optional)"
                }
                value={r.detail}
                onChange={(e) => setRow(i, { detail: e.target.value })}
                error={!!err(`${key}.detail`)}
                helperText={err(`${key}.detail`) ?? `${r.detail.length}/200`}
                slotProps={{ htmlInput: { maxLength: 200 } }}
                multiline
                className="sm:col-span-6"
              />
              <div className="sm:col-span-6">
                {mine.length > 1 ? (
                  <Button size="small" onClick={() => setRows(bf.rows.filter((_, j) => j !== i))}>
                    Remove line {n + 1}
                  </Button>
                ) : (
                  !isBlank(r) && (
                    <Button
                      size="small"
                      onClick={() =>
                        setRows(bf.rows.map((x, j) => (j === i ? emptyRow(x.part) : x)))
                      }
                    >
                      Clear this line
                    </Button>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
      {mine.length < MAX_ENTRIES && (
        <Button
          className="mt-3 min-h-11"
          onClick={() => setRows([...bf.rows, emptyRow(part ?? "")])}
        >
          Add a line
        </Button>
      )}
    </>
  );
}
