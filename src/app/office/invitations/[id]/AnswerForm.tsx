"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import InputAdornment from "@mui/material/InputAdornment";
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
  isNegativeAmount,
  NEGATIVE_AMOUNT,
  refundKey,
  toAnswer,
  type BlockForm,
  type FormState,
  type Row,
} from "@/lib/validation/answer-form";
import {
  ARRANGEMENT_CHOICES,
  ARRANGEMENT_ONLY,
  ENTRY_FIELDS,
  EXAMPLES,
  MAX_ENTRIES,
  FORM_PURPOSES,
  PURPOSES,
  QUESTION_NAMES,
  barParts,
  MAX_DETAIL,
  REFUND_NOTE_MAX,
  TRAVEL_PARTS,
  parseDollars,
  regionsLabel,
  remainders,
  type Answer,
  type Remainder,
  type LinePart,
  type TravelPart,
  VIP_DETAIL_MAX,
  VIP_HINT,
  VIP_PART,
  VIP_QUESTION,
  WELLINGTON_HINT,
  WELLINGTON_QUESTION,
} from "@/lib/validation/answer";
import {
  NEGATIVE_NOTE,
  nilLine,
  notAskedGroups,
  notAskedText,
  PARTIAL_ANSWER,
  refundHeading,
  type Adjustment,
} from "@/lib/validation/questions";

/** The form as typed, read loosely so the bars and totals move as the office types. */
function liveRemainders(blocks: Block[], form: FormState) {
  const answer: Answer = { blocks: {} };
  for (const b of blocks) {
    const bf = form.blocks[b.group]!;
    answer.blocks[b.group] = {
      entries: bf.rows.map((r) => ({
        amount_cents: parseDollars(r.amount) ?? 0,
        ...(r.refund ? { refund: true } : {}),
        purpose: "other",
        ...(r.part ? { part: r.part as LinePart } : {}),
      })),
      ...(bf.arrangement ? { arrangement: bf.arrangement as never } : {}),
      ...(bf.vip_detail?.trim() ? { vip_detail: bf.vip_detail } : {}),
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
  adjustments = [],
  parliament,
  initial,
  hasAnswer,
  closesAt,
  aside,
}: {
  invitationId: string;
  blocks: Block[];
  info: Block[];
  adjustments?: Adjustment[];
  parliament: boolean;
  initial: FormState;
  hasAnswer: boolean;
  closesAt: string | null;
  /** Panel shown beside the form on wide screens and after it on narrow ones. */
  aside?: ReactNode;
}) {
  const [form, setForm] = useState(initial);
  // Nothing is marked wrong until the first submit. After that, each field is checked again as
  // it changes, so a fixed field clears straight away instead of staying red until resubmit.
  const [checked, setChecked] = useState(false);
  const errors = useMemo(() => (checked ? toAnswer(form).errors : {}), [checked, form]);
  const toFix = Object.keys(errors).length;
  const formRef = useRef<HTMLFormElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (!focusTick) return;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    first?.focus();
    first?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [focusTick]);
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
    setChecked(true);
    if (Object.keys(errs).length) {
      setResult(null);
      setFocusTick((n) => n + 1);
      return;
    }
    run(() => submitAnswer(invitationId, answer));
  };

  const err = (key: string) => errors[key];
  const { nil, negative } = notAskedGroups(blocks, adjustments);
  const nilText = nilLine(nil);
  // Sections after the figures are numbered on from them: whole refunds, family travel, the note.
  const familyNumber = blocks.length + negative.length + 1;
  const noteNumber = familyNumber + (parliament ? 1 : 0);
  const refundBox = (group: string, part: string | null, cents: number, text?: string) => {
    const key = refundKey(group, part);
    return (
      <RefundNote
        key={key}
        text={text ?? (cents < 0 ? sentence(NEGATIVE_NOTE) : sentence(notAskedText(cents)))}
        value={form.refunds[key] ?? ""}
        error={err(`refunds.${key}`)}
        onChange={(v) => setForm((f) => ({ ...f, refunds: { ...f.refunds, [key]: v } }))}
      />
    );
  };

  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-12">
      <div className="flex flex-col gap-6 lg:col-start-2 lg:row-start-1">
        {aside && <div className="hidden lg:block">{aside}</div>}
        <Progress blocks={blocks} left={left} />
      </div>
      <form
        ref={formRef}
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
              <SectionHeading id={`${headingId}-heading`}>
                {n + 1}. {QUESTION_NAMES[b.group]}: {formatDollars(b.officialCents)}
              </SectionHeading>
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
                      {p.officialCents < 0 ? (
                        refundBox(b.group, p.part, p.officialCents)
                      ) : p.part === VIP_PART ? (
                        <VipQuestion
                          value={bf.vip_detail}
                          official={p.officialCents}
                          err={err(`blocks.${b.group}.vip_detail`)}
                          onChange={(vip_detail) => setBlock(b.group, { vip_detail })}
                        />
                      ) : p.officialCents === 0 ? (
                        <p className="m-0 text-[0.9375rem] text-[#4A525C]">
                          {sentence(notAskedText(0))}.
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

        {/* A whole figure below zero: its own numbered section, at the same level as the figures. */}
        {negative.map((a, k) => (
          <section
            key={a.group}
            id={`q-${a.group}`}
            aria-labelledby={`q-${a.group}-heading`}
            className="scroll-mt-6"
          >
            <SectionHeading id={`q-${a.group}-heading`}>
              {blocks.length + k + 1}. {refundHeading(a)}
            </SectionHeading>
            {refundBox(a.group, null, a.officialCents, "Nothing to explain")}
          </section>
        ))}

        {(nilText || info.length > 0) && (
          <div className="flex flex-col gap-1 text-[0.9375rem] text-[#4A525C]">
            {nilText && <p className="m-0">{nilText}</p>}
            {info.map((b) => (
              <p key={b.group} className="m-0">
                {QUESTION_NAMES[b.group]}: {formatDollars(b.officialCents)}. These are official
                delegations, already published by Parliament, so we don&apos;t ask about them.
              </p>
            ))}
          </div>
        )}

        {/* Headings at the same level as the figures', so these don't read as part of the last one. */}
        {parliament && (
          <section aria-labelledby="q-family-heading">
            <SectionHeading id="q-family-heading">{familyNumber}. Family travel</SectionHeading>
            <TextField
              label="Number of trips family members took"
              value={form.family_trips}
              onChange={(e) => setForm({ ...form, family_trips: e.target.value })}
              error={!!err("family_trips")}
              helperText={err("family_trips") ?? "A whole number, such as 0 or 2."}
              slotProps={{ htmlInput: { inputMode: "numeric" } }}
              className="w-full sm:w-96"
            />
          </section>
        )}
        <section aria-labelledby="q-note-heading">
          <SectionHeading id="q-note-heading">
            {noteNumber}. A note for readers (optional)
          </SectionHeading>
          <TextField
            label="Anything you'd like readers to know about these figures?"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            error={!!err("note")}
            helperText={err("note") ?? `${form.note.length}/500`}
            slotProps={{ htmlInput: { maxLength: 500 } }}
            multiline
            minRows={3}
            fullWidth
          />
        </section>

        <div className="flex max-w-2xl flex-col gap-2">
          <Typography variant="body2" color="text.secondary">
            Readers will look for specifics, so include the detail that explains each figure. Leave
            out anything that could put someone&apos;s safety or privacy at risk: upcoming travel,
            home addresses and the names of family or staff.
          </Typography>
          <Typography variant="body2">{PARTIAL_ANSWER}</Typography>
        </div>

        <div className="flex flex-col gap-3">
          {toFix > 0 && (
            <Alert severity="error" role="status">
              {toFix === 1
                ? "One field needs fixing (highlighted above). Nothing was published yet."
                : `${toFix} fields need fixing (highlighted above). Nothing was published yet.`}
            </Alert>
          )}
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

/** A numbered section's heading: every section uses this, so they all read at the same level. */
function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Typography variant="h3" component="h2" id={id} className="mb-3">
      {children}
    </Typography>
  );
}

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
            ? `The expenses add up to ${formatDollars(r.over)} more than the figure`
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
      <p className="mt-0 mb-4 text-[0.9375rem]">{WELLINGTON_HINT}</p>
      {!bf.arrangement && !bf.arrangement_detail && <Example fields={EXAMPLES[ARRANGEMENT_ONLY]} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <TextField
          select
          label={WELLINGTON_QUESTION}
          value={bf.arrangement}
          onChange={(e) => onChange({ arrangement: e.target.value })}
          className="sm:col-span-3"
        >
          <MenuItem value="">Not saying</MenuItem>
          {Object.entries(ARRANGEMENT_CHOICES).map(([k, v]) => (
            <MenuItem key={k} value={k}>
              {v}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label={
            bf.arrangement === "other"
              ? "What it is (needed for Something else)"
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

/** VIP transport: one description covers the whole amount, so there are no lines. */
function VipQuestion({
  value,
  official,
  err,
  onChange,
}: {
  value: string;
  official: number;
  err?: string;
  onChange: (v: string) => void;
}) {
  const described = value.trim() ? official : 0;
  return (
    <>
      <SectionBar
        parts={described ? [described] : []}
        official={official}
        r={{ described, notDescribed: official - described, over: 0 }}
      />
      <p className="mt-0 mb-4 text-[0.9375rem]">{VIP_HINT}</p>
      <TextField
        label={`${VIP_QUESTION} (optional)`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={!!err}
        helperText={err ?? `${value.length}/${VIP_DETAIL_MAX}`}
        slotProps={{ htmlInput: { maxLength: VIP_DETAIL_MAX } }}
        multiline
        fullWidth
      />
    </>
  );
}

/** Up to MAX_ENTRIES lines, each an amount, the type of work and the office's own words. For split travel, one part's lines. */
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
        parts={barParts(
          mine.map(({ r }) => ({ amount_cents: parseDollars(r.amount) ?? 0, refund: r.refund })),
        )}
        official={official}
        r={remainder}
      />
      {mine.every(({ r }) => isBlank(r)) && <Example fields={example} />}

      <div className="flex flex-col gap-4">
        {mine.map(({ r, i }, n) => {
          const key = `blocks.${block.group}.entries.${i}`;
          // Expenses and refunds are numbered separately, as people count them.
          const kind = r.refund ? "Refund or adjustment" : "Expense";
          const nth = mine.slice(0, n + 1).filter((x) => !!x.r.refund === !!r.refund).length;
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
              aria-label={`${name}, ${kind.toLowerCase()} ${nth}`}
              className={`grid grid-cols-1 gap-3 rounded border p-4 sm:grid-cols-6 ${
                r.refund ? "border-dashed border-[#8E79B0] bg-[#FBF9FD]" : "border-[#D5D9DE]"
              }`}
            >
              {r.refund && (
                <p className="m-0 flex items-center gap-2 text-[0.9375rem] font-semibold text-[#5B3A84] sm:col-span-6">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-5 w-5 items-center justify-center rounded-sm border border-[#8E79B0] bg-white"
                  >
                    −
                  </span>
                  Refund or adjustment: money paid back or corrected, taken off what&apos;s
                  explained
                </p>
              )}
              <TextField
                label={r.refund ? "Amount taken off ($)" : "Amount ($)"}
                value={r.amount}
                onChange={(e) => setRow(i, { amount: e.target.value })}
                error={!!err(`${key}.amount_cents`)}
                helperText={
                  err(`${key}.amount_cents`) ??
                  // Said straight away, so the bar not moving isn't a mystery.
                  (isNegativeAmount(r.amount) ? NEGATIVE_AMOUNT : undefined)
                }
                slotProps={{
                  htmlInput: { inputMode: "decimal" },
                  // A fixed minus sign: the office types the number, and it reads as negative.
                  ...(r.refund && {
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <span aria-hidden="true" className="font-semibold text-[#5B3A84]">
                            −$
                          </span>
                          <span className="sr-only">minus</span>
                        </InputAdornment>
                      ),
                    },
                  }),
                }}
                className="sm:col-span-2"
              />
              <TextField
                select
                label={r.refund ? "Type of work (optional)" : "Type of work"}
                value={r.purpose}
                onChange={(e) => setRow(i, { purpose: e.target.value })}
                error={!!err(`${key}.purpose`)}
                helperText={err(`${key}.purpose`)}
                className="sm:col-span-4"
              >
                {r.refund && <MenuItem value="">Not saying</MenuItem>}
                {FORM_PURPOSES.map((k) => (
                  <MenuItem key={k} value={k}>
                    {PURPOSES[k]}
                  </MenuItem>
                ))}
              </TextField>
              {fields.trips &&
                !r.refund &&
                count("trips", "Number of trips", "Return journeys this covers")}
              {fields.nights &&
                !r.refund &&
                count("nights", "Number of nights", "Nights this covers")}
              {fields.arrangement && !r.refund && (
                <TextField
                  select
                  label="Type of stay"
                  value={r.arrangement}
                  onChange={(e) => setRow(i, { arrangement: e.target.value })}
                  className="sm:col-span-2"
                >
                  <MenuItem value="">Not saying</MenuItem>
                  {Object.entries(ARRANGEMENT_CHOICES).map(([k, v]) => (
                    <MenuItem key={k} value={k}>
                      {v}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              {fields.regions && !r.refund && (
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
                    ? "In your own words (needed for Other)"
                    : "In your own words (optional)"
                }
                value={r.detail}
                onChange={(e) => setRow(i, { detail: e.target.value })}
                error={!!err(`${key}.detail`)}
                helperText={err(`${key}.detail`) ?? `${r.detail.length}/${MAX_DETAIL}`}
                slotProps={{ htmlInput: { maxLength: MAX_DETAIL } }}
                multiline
                className="sm:col-span-6"
              />
              <div className="sm:col-span-6">
                {mine.length > 1 ? (
                  <Button size="small" onClick={() => setRows(bf.rows.filter((_, j) => j !== i))}>
                    Remove {kind.toLowerCase()} {nth}
                  </Button>
                ) : (
                  !isBlank(r) && (
                    <Button
                      size="small"
                      onClick={() =>
                        setRows(bf.rows.map((x, j) => (j === i ? emptyRow(x.part, x.refund) : x)))
                      }
                    >
                      Clear this {kind.toLowerCase()}
                    </Button>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
      {mine.length < MAX_ENTRIES ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button
            variant="outlined"
            className="min-h-11"
            onClick={() => setRows([...bf.rows, emptyRow(part ?? "")])}
          >
            Add an expense
          </Button>
          {/* Quieter: most figures have no refund or adjustment in them. */}
          <Button
            size="small"
            className="min-h-11"
            onClick={() => setRows([...bf.rows, emptyRow(part ?? "", true)])}
          >
            Add a refund or adjustment
          </Button>
        </div>
      ) : (
        <p className="mt-3 mb-0 text-[0.875rem] text-[#4A525C]">
          That&apos;s the most for one figure ({MAX_ENTRIES}). Combine smaller ones if you need to.
        </p>
      )}
    </>
  );
}

/** "nil, so ..." as the start of a sentence. */
function sentence(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * A figure below zero: nothing to describe, but the office may say something about it. Light
 * touch: the disclosure's tint and border, no bar and no lines.
 */
function RefundNote({
  text,
  value,
  error,
  onChange,
}: {
  text: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="rounded border-l-4 border-[#8E79B0] bg-[#F5F1FA] p-4">
      <p className="mt-0 mb-3 text-[0.9375rem] text-[#4A525C]">{text}.</p>
      <TextField
        label="Anything worth knowing about this refund? (optional)"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={!!error}
        helperText={error ?? `${value.length}/${REFUND_NOTE_MAX}`}
        slotProps={{ htmlInput: { maxLength: REFUND_NOTE_MAX } }}
        multiline
        minRows={2}
        fullWidth
        sx={{ "& .MuiInputBase-root": { backgroundColor: "#fff" } }}
      />
    </div>
  );
}
