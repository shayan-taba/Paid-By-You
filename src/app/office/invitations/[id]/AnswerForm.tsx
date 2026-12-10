"use client";

import { useMemo, useState, useTransition } from "react";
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
import type { Block } from "@/lib/data/disclosure";
import {
  emptyRow,
  isBlank,
  toAnswer,
  type BlockForm,
  type FormState,
  type Row,
} from "@/lib/validation/answer-form";
import { formatDollars, formatNzDate } from "@/lib/format";
import {
  ARRANGEMENT_ONLY,
  ARRANGEMENTS,
  ASKED_GROUPS,
  ENTRY_FIELDS,
  EXAMPLES,
  MAX_ENTRIES,
  OUTLIER_REASONS,
  PURPOSES,
  QUESTION_NAMES,
  parseDollars,
} from "@/lib/validation/answer";

export function AnswerForm({
  invitationId,
  blocks,
  parliament,
  initial,
  hasAnswer,
  closesAt,
}: {
  invitationId: string;
  blocks: Block[];
  parliament: boolean;
  initial: FormState;
  hasAnswer: boolean;
  closesAt: string | null;
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ActionResult | null>(null);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [pending, start] = useTransition();

  const left = useMemo(() => {
    const out: Record<string, number> = {};
    for (const b of blocks) {
      if (b.group === ARRANGEMENT_ONLY) continue;
      const described = form.blocks[b.group]!.rows.reduce(
        (s, r) => s + (parseDollars(r.amount) ?? 0),
        0,
      );
      out[b.group] = b.officialCents - described;
    }
    return out;
  }, [blocks, form]);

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
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-10"
    >
      {blocks.map((b, n) => {
        const bf = form.blocks[b.group]!;
        const headingId = `q-${b.group}`;
        return (
          <fieldset key={b.group} aria-labelledby={headingId} className="m-0 border-0 p-0">
            <Typography variant="h3" component="h2" id={headingId} className="mb-1">
              {n + 1}. {QUESTION_NAMES[b.group]}: {formatDollars(b.officialCents)}
            </Typography>
            {b.group === ARRANGEMENT_ONLY ? (
              <ArrangementQuestion
                bf={bf}
                err={err}
                onChange={(patch) => setBlock(b.group, patch)}
              />
            ) : (
              <LinesQuestion
                block={b}
                bf={bf}
                remaining={left[b.group]!}
                err={err}
                setRow={(i, patch) => setRow(b.group, i, patch)}
                setRows={(rows) => setBlock(b.group, { rows })}
              />
            )}

            {b.outlier && (
              <div className="mt-5 rounded bg-[#F4F5F7] p-4">
                <p className="mt-0 text-[0.9375rem]">
                  This figure is above the published comparison rule
                  {b.outlierRule
                    ? ` (${b.outlierRule.charAt(0).toLowerCase() + b.outlierRule.slice(1)})`
                    : ""}
                  . You can give the main reason.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    select
                    label="Main reason"
                    value={bf.outlier_reason}
                    onChange={(e) => setBlock(b.group, { outlier_reason: e.target.value })}
                  >
                    <MenuItem value="">Not saying</MenuItem>
                    {Object.entries(OUTLIER_REASONS).map(([k, v]) => (
                      <MenuItem key={k} value={k}>
                        {v}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    label="More context (optional)"
                    value={bf.outlier_detail}
                    onChange={(e) => setBlock(b.group, { outlier_detail: e.target.value })}
                    helperText={`${bf.outlier_detail.length}/300`}
                    slotProps={{ htmlInput: { maxLength: 300 } }}
                    multiline
                  />
                </div>
              </div>
            )}
          </fieldset>
        );
      })}

      {nil.length > 0 && (
        <div className="text-[0.9375rem] text-[#4A525C]">
          {nil.map((g) => (
            <p key={g} className="m-0">
              {QUESTION_NAMES[g]}: nil this quarter, so nothing to explain.
            </p>
          ))}
        </div>
      )}
      {parliament && (
        <TextField
          label={`${blocks.length + 1}. Family travel: trips by family members this quarter`}
          value={form.family_trips}
          onChange={(e) => setForm({ ...form, family_trips: e.target.value })}
          error={!!err("family_trips")}
          helperText={err("family_trips") ?? "A whole number. Leave blank if you'd rather not say."}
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
        Readers will look for specifics, so include the detail that explains each figure. Leave out
        anything that could put someone&apos;s safety or privacy at risk: upcoming travel, home
        addresses and the names of family or staff.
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
          {hasAnswer && " Your earlier version stays visible in the history."} Drafts are private to
          your office.
        </Typography>
        <Typography variant="body2" color="text.secondary">
          You can update your answer until{" "}
          {closesAt ? formatNzDate(closesAt) : "the next quarter's invitations go out"}. After that,
          reply to the invitation email to correct it.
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
  );
}

type Err = (key: string) => string | undefined;

function Example({ group }: { group: Block["group"] }) {
  const text = EXAMPLES[group];
  if (!text) return null;
  return (
    <p className="mt-0 mb-4 text-[0.9375rem] text-[#4A525C]">
      <span className="font-semibold">For example:</span> {text}
    </p>
  );
}

/** Wellington accommodation: the arrangement covers the whole figure, so there are no lines. */
function ArrangementQuestion({
  bf,
  err,
  onChange,
}: {
  bf: BlockForm;
  err: Err;
  onChange: (patch: Partial<BlockForm>) => void;
}) {
  const key = `blocks.${ARRANGEMENT_ONLY}.arrangement_detail`;
  return (
    <>
      <p className="mt-0 mb-4 text-[0.9375rem]">
        Giving the arrangement describes the whole figure.
      </p>
      {!bf.arrangement && !bf.arrangement_detail && <Example group={ARRANGEMENT_ONLY} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <TextField
          select
          label="Owned, rented, hotel or other?"
          value={bf.arrangement}
          onChange={(e) => onChange({ arrangement: e.target.value })}
          className="sm:col-span-2"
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
          className="sm:col-span-4"
        />
      </div>
    </>
  );
}

/** Every other figure: up to 5 lines, each an amount with what it was for. */
function LinesQuestion({
  block,
  bf,
  remaining,
  err,
  setRow,
  setRows,
}: {
  block: Block;
  bf: BlockForm;
  remaining: number;
  err: Err;
  setRow: (i: number, patch: Partial<Row>) => void;
  setRows: (rows: Row[]) => void;
}) {
  const fields = ENTRY_FIELDS[block.group];
  const name = QUESTION_NAMES[block.group];
  return (
    <>
      <p className="mt-0 mb-4 text-[0.9375rem]" aria-live="polite">
        {remaining >= 0 ? (
          <>
            Not yet described: <strong>{formatDollars(remaining)}</strong>
          </>
        ) : (
          <>
            The lines add up to <strong>{formatDollars(-remaining)}</strong> more than the figure.
          </>
        )}
      </p>
      {bf.rows.every(isBlank) && <Example group={block.group} />}

      <div className="flex flex-col gap-4">
        {bf.rows.map((r, i) => {
          const key = `blocks.${block.group}.entries.${i}`;
          const count = (field: "trips" | "nights", label: string) => (
            <TextField
              label={label}
              value={r[field]}
              onChange={(e) => setRow(i, { [field]: e.target.value })}
              error={!!err(`${key}.${field}`)}
              helperText={err(`${key}.${field}`)}
              slotProps={{ htmlInput: { inputMode: "numeric" } }}
              className="sm:col-span-2"
            />
          );
          return (
            <div
              key={i}
              role="group"
              aria-label={`${name}, line ${i + 1}`}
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
              {fields.trips && count("trips", "Trips")}
              {fields.nights && count("nights", "Nights")}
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
                  label={fields.regions}
                  value={r.regions}
                  onChange={(e) => setRow(i, { regions: e.target.value })}
                  slotProps={{ htmlInput: { maxLength: 100 } }}
                  className={fields.arrangement ? "sm:col-span-2" : "sm:col-span-4"}
                />
              )}
              <TextField
                label={
                  r.purpose === "other"
                    ? "Short description (needed for Other)"
                    : "Short description (optional)"
                }
                value={r.detail}
                onChange={(e) => setRow(i, { detail: e.target.value })}
                error={!!err(`${key}.detail`)}
                helperText={
                  err(`${key}.detail`) ??
                  `${r.detail.length}/200. What happened or what it was for.`
                }
                slotProps={{ htmlInput: { maxLength: 200 } }}
                multiline
                className="sm:col-span-6"
              />
              {bf.rows.length > 1 && (
                <div className="sm:col-span-6">
                  <Button size="small" onClick={() => setRows(bf.rows.filter((_, j) => j !== i))}>
                    Remove line {i + 1}
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {bf.rows.length < MAX_ENTRIES && (
        <Button className="mt-3 min-h-11" onClick={() => setRows([...bf.rows, emptyRow()])}>
          Add a line
        </Button>
      )}
    </>
  );
}
