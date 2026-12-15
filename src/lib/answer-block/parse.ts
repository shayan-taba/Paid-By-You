/**
 * Reads an answer block back out of an email (ADR-020). Lenient on typing (case, spacing,
 * smart quotes, "$" and commas, numbers or words for choices, wrapped text), strict on meaning:
 * anything that can't be read exactly becomes a problem with its line number, and nothing is
 * guessed. A successful parse gives the same answer object the database's record_answer takes,
 * checked by the same schema as the form.
 */
import type { ExpenseGroup } from "../data/expense-columns";
import type { Purpose } from "../validation/answer";
import {
  answerSchema,
  parseDollars,
  remainders,
  tidyAnswer,
  type Answer,
  type BlockAnswer,
  type Entry,
  type Official,
  type TravelPart,
} from "../validation/answer";
import {
  ACTIONS,
  LABEL_ALIASES,
  LABELS,
  LIMITS,
  normWords,
  quarterLabel,
  rowFor,
  sections,
  type Action,
  type BlockSpec,
  type LabelKey,
  type Section,
} from "./fields";
import { purposeFits, questionSet, type QuestionSet, type RowDef } from "./question-sets";
import { formatDollars } from "../format";

/** A problem to report. `line` counts from the START marker, which is line 1. */
export type Problem = { line?: number; message: string };

/** A figure whose rows add up to more than it: published, with a note saying so. */
export type Over = { title: string; describedCents: number; officialCents: number };

export type ParseResult =
  | { ok: true; action: "explain"; answer: Answer; over: Over[]; lines: string[] }
  | { ok: true; action: "decline"; lines: string[] }
  | { ok: true; action: "withdraw"; note?: string; lines: string[] }
  | { ok: false; problems: Problem[]; lines?: string[] };

// ---------------------------------------------------------------------------------------------
// Text clean-up and finding the block

/** Smart quotes, non-breaking and zero-width spaces, tabs and line ends made plain. */
export function cleanText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[   ]/g, " ")
    .replace(/[​-‍﻿]/g, "")
    .replace(/\t/g, " ");
}

const isQuoted = (l: string) => /^\s*>/.test(l);
// "START OF ANSWER FORM", or "START OF ANSWER" as sent before 15 December 2026.
const isStart = (l: string) => /^[\s\-–—=*_]*start of answer(?: form)?[\s\-–—=*_]*$/i.test(l);
const isEnd = (l: string) => /^[\s\-–—=*_]*end of answer(?: form)?[\s\-–—=*_]*$/i.test(l);

/** The first complete block outside quoted text, START and END lines included. */
export function findBlock(
  text: string,
): { ok: true; lines: string[] } | { ok: false; problem: Problem } {
  const all = cleanText(text).split("\n");
  for (let i = 0; i < all.length; i++) {
    if (isQuoted(all[i]!) || !isStart(all[i]!)) continue;
    for (let j = i + 1; j < all.length; j++) {
      if (isQuoted(all[j]!)) continue;
      if (isStart(all[j]!)) {
        return {
          ok: false,
          problem: {
            message:
              'The answer form has a second "START OF ANSWER FORM" line before its "END OF ANSWER FORM". Keep one of each, around one answer form.',
          },
        };
      }
      if (isEnd(all[j]!)) return { ok: true, lines: all.slice(i, j + 1) };
    }
    return {
      ok: false,
      problem: {
        message:
          'The "--- END OF ANSWER FORM ---" line is missing. Put it back after the last line, and send the answer form again.',
      },
    };
  }
  const quoted = all.some((l) => isQuoted(l) && /start of answer/i.test(l));
  return {
    ok: false,
    problem: {
      message: quoted
        ? "The answer form is inside the quoted part of your reply, so it can't be read. Copy the whole answer form, from START OF ANSWER FORM to END OF ANSWER FORM, above the quoted email, and fill it in there."
        : 'No answer form was found. Include the whole answer form from the invitation, from "--- START OF ANSWER FORM ---" to "--- END OF ANSWER FORM ---".',
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Lines

const norm = normWords;

const LABEL_BY_NORM = new Map<string, LabelKey>([
  ...(Object.entries(LABELS) as [LabelKey, string][]).map(([k, v]) => [norm(v), k] as const),
  ...(Object.entries(LABEL_ALIASES) as [LabelKey, string[]][]).flatMap(([k, vs]) =>
    vs.map((v) => [norm(v), k] as const),
  ),
]);

type Classified =
  | { kind: "blank" }
  | { kind: "comment" }
  | { kind: "heading"; title: string; amount: string | null }
  | { kind: "marker"; title: string }
  | { kind: "field"; key: LabelKey; label: string; value: string }
  | { kind: "text"; text: string; looksLikeField: boolean };

/** A label at the start of the line, before ":" or a dash. */
function asField(line: string): { key: LabelKey; label: string; value: string } | null {
  const body = line.replace(/^\s*(?:[-*•]\s+)?/, "");
  for (const sep of [/:/, /\s[-–—]\s?|[-–—]\s/]) {
    const m = sep.exec(body);
    if (!m) continue;
    const label = body.slice(0, m.index);
    const key = LABEL_BY_NORM.get(norm(label));
    if (key) return { key, label: LABELS[key], value: body.slice(m.index + m[0].length).trim() };
  }
  return null;
}

function classify(raw: string): Classified {
  const line = raw.trim();
  if (!line) return { kind: "blank" };
  if (line.startsWith("#")) return { kind: "comment" };
  const h = /^={2,}\s*(.*?)\s*={2,}$/.exec(line);
  if (h) {
    const inner = h[1]!.replace(/\(a refund or adjustment\)/i, "").trim();
    const m = /^(.*?)\s*:\s*(.*)$/.exec(inner);
    return m
      ? { kind: "heading", title: m[1]!, amount: m[2] || null }
      : { kind: "heading", title: inner, amount: null };
  }
  // "--- Own car ---", "--- Trip 2 ---", "--- Refund 1 ---": a row's heading. Numbers are for
  // people and are ignored.
  const mk = /^[-–—]{2,}\s*([^-–—].*?)\s*[-–—]{2,}$/.exec(line);
  if (mk) {
    const title = mk[1]!.replace(/[:.#]+$/, "").trim();
    return { kind: "marker", title };
  }
  const f = asField(line);
  if (f) return { kind: "field", ...f };
  return { kind: "text", text: line, looksLikeField: /^[A-Za-z][A-Za-z ',]{0,40}:/.test(line) };
}

/** The office's own words: always last in their row or section, and may run over many lines. */
const LONG = new Set<LabelKey>([
  "withdrawNote",
  "arrangementDetail",
  "words",
  "vip",
  "refundNote",
  "note",
]);

// ---------------------------------------------------------------------------------------------
// Values

function choice<K extends string>(
  value: string,
  choices: { key: K; words: string }[],
  byKey = true,
): K | null {
  const v = norm(value);
  const n = /^(\d+)$/.exec(v);
  if (n) return choices[Number(n[1]) - 1]?.key ?? null;
  const hit = choices.find(
    (c) => norm(c.words) === v || (byKey && norm(c.key.replace(/_/g, " ")) === v),
  );
  return hit?.key ?? null;
}

/** Short ways of writing a type of work, read only where the set offers that type. */
const SHORT_PURPOSE: Record<string, Purpose> = {
  electorate: "electorate",
  constituency: "electorate",
  community: "electorate",
  "electorate work": "electorate",
  "constituency work": "electorate",
  "community work": "electorate",
  "travel home": "travel_home",
  home: "travel_home",
  "home travel": "travel_home",
  house: "house",
  "select committee": "house",
  committee: "house",
  portfolio: "portfolio",
  spokesperson: "portfolio",
  caucus: "party",
  "caucus work": "party",
  "party work": "party",
  functions: "functions",
  events: "functions",
  conference: "functions",
  conferences: "functions",
  "official functions": "functions",
  personal: "personal",
  "other parliamentary": "parliamentary_other",
};
// "Party" on its own isn't a choice: running a party isn't a parliamentary purpose under the
// Speaker's rules, so it's refused with the list rather than read as caucus.

function purposeOf(v: string, set: QuestionSet) {
  // Not by stored key: "party" is the key for caucus, but isn't a choice.
  const key = choice(v, set.purposes, false) ?? SHORT_PURPOSE[norm(v)] ?? null;
  return set.purposes.find((p) => p.key === key) ?? null;
}

function wholeNumber(v: string): number | null {
  const t = v.trim();
  return /^\d{1,4}$/.test(t) ? Number(t) : null;
}

/** "1,200", "$1200.00", "−$50" (the sign is returned separately). */
function amount(v: string): { cents: number; negative: boolean } | null {
  const t = v.trim();
  const negative = /^[-−–]/.test(t);
  const cents = parseDollars(t.replace(/^[-−–]\s*/, "").replace(/^nzd\s*/i, ""));
  return cents == null ? null : { cents, negative };
}

const choiceHelp = (choices: { words: string }[]) =>
  `Use a number from 1 to ${choices.length}, or the words as listed`;

// ---------------------------------------------------------------------------------------------
// Header (used before the MP's invitation is known)

export type Header = { mp?: string; slug?: string; quarter?: string; action?: string };

/** The MP, quarter and action, read without knowing whose block it is. */
export function readHeader(lines: string[]): Header {
  const out: Header = {};
  for (const raw of lines) {
    const c = classify(raw);
    if (c.kind === "heading") break;
    if (c.kind !== "field") continue;
    if (c.key === "mp") {
      out.mp = c.value;
      const s = /\(([a-z0-9-]+)\)\s*$/i.exec(c.value);
      if (s) out.slug = s[1]!.toLowerCase();
    }
    if (c.key === "quarter") out.quarter = normaliseQuarter(c.value) ?? c.value;
    if (c.key === "action") out.action = norm(c.value);
  }
  return out;
}

/** "2027 Q1", "Q1 2027", "2027-q1" -> "2027 Q1" */
export function normaliseQuarter(v: string): string | null {
  const t = v.trim().toLowerCase();
  const a = /^(\d{4})\s*[-\s]?\s*q\s*([1-4])$/.exec(t);
  const b = /^q\s*([1-4])\s*[-\s]?\s*(\d{4})$/.exec(t);
  if (a) return `${a[1]} Q${a[2]}`;
  if (b) return `${b[2]} Q${b[1]}`;
  return null;
}

// ---------------------------------------------------------------------------------------------
// The parse

type Draft = {
  /** The fixed row. */
  row?: RowDef;
  /** A row whose heading couldn't be read: its fields are skipped, the heading is reported. */
  bad?: boolean;
  line: number;
  fields: Partial<Record<LabelKey, { value: string; line: number }>>;
};

type SectionState = {
  section: Section;
  line: number;
  fields: Partial<Record<LabelKey, { value: string; line: number }>>;
  drafts: Draft[];
};

const titleKey = (t: string) => norm(t).replace(/^travel /, "travel ");

/** Which fields belong where. */
const HEADER_FIELDS = new Set<LabelKey>(["mp", "quarter", "action", "withdrawNote"]);
const EXPENSE_FIELDS = (r: RowDef) =>
  new Set<LabelKey>([
    "amount",
    "purpose",
    "where",
    "words",
    ...(r.trips ? (["trips"] as const) : []),
    ...(r.nights ? (["nights"] as const) : []),
  ]);
const SECTION_FIELDS: Record<Exclude<Section["kind"], "lines">, Set<LabelKey>> = {
  wellington: new Set(["arrangement", "arrangementDetail"]),
  vip: new Set(["vip"]),
  refund: new Set(["refundNote"]),
  quarter: new Set(["familyTrips", "note"]),
};

export function parseBlock(text: string, spec: BlockSpec): ParseResult {
  const found = findBlock(text);
  if (!found.ok) return { ok: false, problems: [found.problem] };
  const lines = found.lines;
  const problems: Problem[] = [];
  const problem = (line: number | undefined, message: string) =>
    problems.push(line ? { line, message } : { message });

  const set = questionSet(spec.questionSet);
  const { sections: secs } = sections(spec);
  const byTitle = new Map(secs.map((s) => [titleKey(s.title), s]));
  const header: Partial<Record<LabelKey, { value: string; line: number }>> = {};
  const states = new Map<Section, SectionState>();
  let current: SectionState | null = null;
  let draft: Draft | null = null;
  // The field that following lines continue. "long" fields (the office's own words, always
  // last in their row or section) take every line up to the next row marker, heading or END,
  // including blank lines and lines that look like fields. Other fields only continue onto
  // the lines directly below them that aren't field names, because Outlook wraps long lines.
  let open: {
    target: { value: string };
    long: boolean;
    blanks: number;
    /** An entry's own labels: one of them inside the words was meant as a line, not words. */
    entryLabels?: Set<LabelKey>;
  } | null = null;

  for (let i = 1; i < lines.length - 1; i++) {
    const n = i + 1;
    const c = classify(lines[i]!);
    if (c.kind === "blank") {
      if (open?.long) open.blanks++;
      else open = null;
      continue;
    }
    if (c.kind === "comment") continue;
    if (open?.entryLabels && c.kind === "field" && open.entryLabels.has(c.key)) {
      // An empty label is a leftover line from the blank block: nothing to read or lose.
      if (!c.value) continue;
      // "Nights: 3" after the words would otherwise be published as words. Refuse rather than
      // guess which was meant.
      problem(
        n,
        `"${c.label}" is written after "${LABELS.words}", so it can't be read as its own line. Move it above "${LABELS.words}", or reword the line if it's part of your words.`,
      );
      continue;
    }
    if (
      open &&
      c.kind !== "heading" &&
      c.kind !== "marker" &&
      (open.long || (c.kind === "text" && !c.looksLikeField))
    ) {
      const t = lines[i]!.trim();
      open.target.value += (open.blanks ? "\n\n" : open.target.value ? " " : "") + t;
      open.blanks = 0;
      continue;
    }
    if (c.kind === "text") {
      problem(
        n,
        c.looksLikeField
          ? `"${c.text.split(":")[0]}" isn't a field in this answer. Use the labels as written in the invitation, or delete the line.`
          : `This line isn't part of any field: "${clip(c.text)}". Put it after the colon of the field it belongs to, or delete it.`,
      );
      continue;
    }
    open = null;
    if (c.kind === "heading") {
      const s = byTitle.get(titleKey(c.title));
      draft = null;
      if (!s) {
        current = null;
        problem(
          n,
          `"${c.title}" isn't one of this MP's figures for ${quarterLabel(spec.periodEnd)}. Keep the section headings as they were sent.`,
        );
        continue;
      }
      if (c.amount && s.kind !== "quarter") {
        const a = amount(c.amount);
        const shown = formatDollars(s.officialCents);
        const sameDollars =
          a && Math.round(a.cents / 100) === Math.round(Math.abs(s.officialCents) / 100);
        if (!sameDollars) {
          problem(
            n,
            `The heading says ${c.amount}, but the published figure for ${s.title} is ${shown}. Use the answer form from this quarter's invitation.`,
          );
        }
      }
      current = states.get(s) ?? { section: s, line: n, fields: {}, drafts: [] };
      states.set(s, current);
      continue;
    }
    if (c.kind === "marker") {
      if (current?.section.kind !== "lines") {
        problem(n, `"--- ${c.title} ---" rows only belong under a figure that takes them.`);
        draft = { line: n, fields: {}, bad: true };
        continue;
      }
      const row = rowFor(current.section, c.title);
      if (!row) {
        problem(
          n,
          `"--- ${c.title} ---" isn't one of the rows under ${current.section.title}. Use the row headings as sent: ${current.section.rows.map((r) => `"${r.title}"`).join(", ")}.`,
        );
        draft = { line: n, fields: {}, bad: true };
        continue;
      }
      draft = { row, line: n, fields: {} };
      current.drafts.push(draft);
      continue;
    }
    // A field.
    const { key, label, value } = c;
    if (!current) {
      if (!HEADER_FIELDS.has(key)) {
        problem(n, `${label} belongs under a figure's heading, not at the top.`);
        continue;
      }
      if (header[key]) {
        problem(n, `${label} is given twice, and only one can be published. Keep one.`);
        continue;
      }
      header[key] = { value, line: n };
      open = { target: header[key]!, long: LONG.has(key), blanks: 0 };
      continue;
    }
    const s = current.section;
    if (s.kind === "lines") {
      if (draft?.bad) continue;
      // A repeated Amount starts another row of the same kind, as if its heading were copied.
      if (key === "amount" && draft?.row && draft.fields.amount) {
        draft = { row: draft.row, line: n, fields: {} };
        current.drafts.push(draft);
      }
      if (!draft?.row) {
        problem(
          n,
          `Start each row with its heading line, such as "--- ${s.rows[0]?.title} ---", then ${label}.`,
        );
        continue;
      }
      if (!EXPENSE_FIELDS(draft.row).has(key)) {
        problem(n, `${label} isn't asked on the "${draft.row.title}" row.`);
        continue;
      }
      if (draft.fields[key]) {
        problem(
          n,
          `${label} is given twice in the same row. To split a row, copy the whole row, including its --- line.`,
        );
        continue;
      }
      draft.fields[key] = { value, line: n };
      open = {
        target: draft.fields[key]!,
        long: LONG.has(key),
        blanks: 0,
        ...(key === "words" ? { entryLabels: EXPENSE_FIELDS(draft.row) } : {}),
      };
      continue;
    }
    if (!SECTION_FIELDS[s.kind].has(key)) {
      problem(n, `${label} doesn't belong under "${s.title}".`);
      continue;
    }
    if (current.fields[key]) {
      problem(n, `${label} is given twice, and only one can be published. Keep one.`);
      continue;
    }
    current.fields[key] = { value, line: n };
    open = { target: current.fields[key]!, long: LONG.has(key), blanks: 0 };
  }

  // Header.
  const mp = header.mp?.value.trim();
  if (!mp)
    problem(header.mp?.line ?? 1, `MP is missing. It should say "${spec.mpName} (${spec.slug})".`);
  else {
    const slug = /\(([a-z0-9-]+)\)\s*$/i.exec(mp)?.[1]?.toLowerCase();
    const ok = slug
      ? slug === spec.slug
      : norm(mp) === norm(spec.mpName) || norm(mp) === norm(spec.slug);
    if (!ok)
      problem(
        header.mp!.line,
        `This answer is for ${spec.mpName}, but the answer form names "${mp}".`,
      );
  }
  const wantQuarter = quarterLabel(spec.periodEnd);
  const q = header.quarter ? normaliseQuarter(header.quarter.value) : null;
  if (!header.quarter) problem(1, `Quarter is missing. It should say "${wantQuarter}".`);
  else if (q !== wantQuarter) {
    problem(
      header.quarter.line,
      `Quarter should be "${wantQuarter}", not "${header.quarter.value}".`,
    );
  }
  const actionText = header.action ? norm(header.action.value) : "";
  const action = ACTIONS.find((a) => a === actionText) as Action | undefined;
  if (!header.action)
    problem(1, `Action is missing. Add "Action: explain" (or decline, or withdraw).`);
  else if (!action) {
    problem(
      header.action.line,
      `Action must be explain, decline or withdraw, not "${header.action.value}".`,
    );
  }
  const withdrawNote = header.withdrawNote?.value.trim();
  if (action === "withdraw" && withdrawNote && withdrawNote.length > LIMITS.withdrawNote) {
    problem(
      header.withdrawNote!.line,
      tooLong(LABELS.withdrawNote, withdrawNote, LIMITS.withdrawNote),
    );
  }

  if (action === "decline" || action === "withdraw") {
    if (problems.length) return { ok: false, problems, lines };
    return action === "withdraw"
      ? { ok: true, action, ...(withdrawNote ? { note: withdrawNote } : {}), lines }
      : { ok: true, action, lines };
  }

  // Build the answer, remembering which line each value came from.
  const blocks: Record<string, BlockAnswer> = {};
  const refunds: NonNullable<Answer["refunds"]> = [];
  let family: number | null | undefined;
  let note: string | undefined;
  const where = new Map<string, number>(); // "group.i.field" or "group.field" -> line
  const blockOf = (g: ExpenseGroup) => (blocks[g] ??= { entries: [] });

  for (const st of states.values()) {
    const s = st.section;
    const f = st.fields;
    if (s.kind === "wellington") {
      const b = blockOf(s.group);
      if (f.arrangement?.value) {
        const a = choice(f.arrangement.value, set.wellington);
        if (!a)
          problem(
            f.arrangement.line,
            `${LABELS.arrangement}: "${f.arrangement.value}" isn't a choice. ${choiceHelp(set.wellington)}.`,
          );
        else b.arrangement = a;
        where.set(`${s.group}.arrangement`, f.arrangement.line);
      }
      if (f.arrangementDetail?.value) {
        b.arrangement_detail = f.arrangementDetail.value;
        where.set(`${s.group}.arrangement_detail`, f.arrangementDetail.line);
      }
      if (b.arrangement_detail && !b.arrangement) {
        problem(
          f.arrangementDetail!.line,
          `${LABELS.arrangementDetail} can only be published with ${LABELS.arrangement} answered too. Answer it, or empty this line.`,
        );
      }
    } else if (s.kind === "vip") {
      if (f.vip?.value) {
        blockOf(s.group).vip_detail = f.vip.value;
        where.set(`${s.group}.vip_detail`, f.vip.line);
      }
    } else if (s.kind === "refund") {
      if (f.refundNote?.value) {
        refunds.push({
          group: s.group,
          ...(s.part ? { part: s.part } : {}),
          note: f.refundNote.value,
        });
        where.set(`refunds.${refunds.length - 1}.note`, f.refundNote.line);
      }
    } else if (s.kind === "quarter") {
      if (f.familyTrips?.value) {
        const v = wholeNumber(f.familyTrips.value);
        if (v == null)
          problem(
            f.familyTrips.line,
            `${LABELS.familyTrips}: give a whole number, such as 0 or 3.`,
          );
        else family = v;
      }
      if (f.note?.value) {
        note = f.note.value;
        where.set("note", f.note.line);
      }
    } else {
      const used = st.drafts
        .filter((d) => !d.bad)
        .filter((d) => Object.values(d.fields).some((x) => x?.value));
      if (used.length > LIMITS.lines) {
        problem(
          st.line,
          `${s.title} has ${used.length} rows. Up to ${LIMITS.lines} are allowed, expenses and refunds together.`,
        );
      }
      for (const d of used) {
        const e = draftToEntry(d, s, set, problem);
        if (!e) continue;
        const b = blockOf(s.group);
        b.entries.push(e);
        const i = b.entries.length - 1;
        where.set(`${s.group}.${i}`, d.line);
        for (const [k, v] of Object.entries(d.fields)) {
          const field = {
            amount: "amount_cents",
            purpose: "purpose",
            trips: "trips",
            nights: "nights",
            where: "regions",
            words: "detail",
          }[k];
          if (field && v) where.set(`${s.group}.${i}.${field}`, v.line);
        }
      }
    }
  }
  if (problems.length) return { ok: false, problems, lines };

  const answer = tidyAnswer({
    blocks,
    ...(family != null ? { family_trips: family } : {}),
    ...(note ? { note } : {}),
    ...(refunds.length ? { refunds } : {}),
  });
  if (
    !Object.keys(answer.blocks).length &&
    answer.family_trips == null &&
    !answer.note &&
    !answer.refunds
  ) {
    return {
      ok: false,
      problems: [
        {
          message:
            "Nothing is filled in. Fill in the fields after each colon, then send the answer form again.",
        },
      ],
      lines,
    };
  }

  // The same checks as the form and the database.
  const checked = answerSchema.safeParse(answer);
  if (!checked.success) {
    for (const issue of checked.error.issues) {
      const path = issue.path.map(String);
      const line =
        path[0] === "blocks"
          ? (where.get(path.slice(1).join(".")) ??
            where.get(path.slice(1, 3).join(".")) ??
            stateLine(states, path[1] as ExpenseGroup))
          : (where.get(path.join(".")) ?? undefined);
      const label = ISSUE_LABELS[path[path.length - 1] ?? ""];
      problem(line, `${label ? `${label}: ` : ""}${issue.message}.`);
    }
  }

  // Rows may add up to more than the figure: that's published, with a note saying so.
  const official: Official[] = spec.blocks.map((b) => ({
    group: b.group,
    officialCents: b.officialCents,
    ...(b.parts
      ? { parts: b.parts.map((p) => ({ part: p.part, officialCents: p.officialCents })) }
      : {}),
  }));
  const rem = remainders(official, answer);
  const over: Over[] = [];
  for (const st of states.values()) {
    const s = st.section;
    if (s.kind !== "lines") continue;
    const r = s.part ? rem[s.group]?.parts?.[s.part as TravelPart] : rem[s.group];
    if (r && r.over > 0) {
      over.push({ title: s.title, describedCents: r.described, officialCents: s.officialCents });
    }
  }

  return problems.length
    ? { ok: false, problems, lines }
    : { ok: true, action: "explain", answer, over, lines };
}

function draftToEntry(
  d: Draft,
  s: Extract<Section, { kind: "lines" }>,
  set: QuestionSet,
  problem: (line: number | undefined, message: string) => void,
): Entry | null {
  const f = d.fields;
  const e: Entry = { amount_cents: 0, ...(s.part ? { part: s.part as Entry["part"] } : {}) };
  let ok = true;
  if (!f.amount?.value) {
    problem(
      d.line,
      new RegExp(`(^|\\s)${LABELS.amount}\\s*:`, "i").test(f.words?.value ?? "")
        ? `This row's ${LABELS.amount} is after "${LABELS.words}", so it was read as part of the words. Keep "${LABELS.words}" last in the row.`
        : `This row has no ${LABELS.amount}. Add it, or empty the whole row.`,
    );
    ok = false;
  } else {
    const a = amount(f.amount.value);
    if (!a) {
      problem(
        f.amount.line,
        `${LABELS.amount}: "${f.amount.value}" isn't an amount. Write it in dollars, like 1240.50, or -200 for money paid back.`,
      );
      ok = false;
    } else if (a.cents === 0) {
      problem(
        f.amount.line,
        `${LABELS.amount} is $0, so the row describes nothing. Leave the whole row empty instead.`,
      );
      ok = false;
    } else {
      // A minus sign marks money paid back or a correction (ADR-017): stored as a refund line.
      e.amount_cents = a.cents;
      if (a.negative) e.refund = true;
    }
  }
  if (d.row) e.row_kind = d.row.kind;
  if (f.purpose?.value) {
    const p = purposeOf(f.purpose.value, set);
    if (!p) {
      problem(
        f.purpose.line,
        `${LABELS.purpose}: "${f.purpose.value}" isn't a choice. ${choiceHelp(set.purposes)}.`,
      );
      ok = false;
    } else if (!purposeFits(p, d.row?.kind)) {
      problem(
        f.purpose.line,
        p.key === "personal"
          ? `${LABELS.purpose}: personal only applies to flights and other scheduled travel. For this row, choose another type of work, or choose other and explain in your own words.`
          : `${LABELS.purpose}: ${p.words} only applies to travel in New Zealand. Choose another type of work for this row.`,
      );
      ok = false;
    } else e.purpose = p.key;
  }
  for (const k of ["trips", "nights"] as const) {
    const v = f[k];
    if (!v?.value) continue;
    const num = wholeNumber(v.value);
    if (num == null) {
      problem(v.line, `${LABELS[k]}: give a whole number, such as 3.`);
      ok = false;
    } else e[k] = num;
  }
  if (f.where?.value) e.regions = f.where.value;
  if (f.words?.value) e.detail = f.words.value;
  if (!e.refund && d.row?.wordsRequired && !e.detail) {
    problem(
      d.line,
      `${LABELS.words} is needed on every ${d.row.title.toLowerCase()} row. Say what the trip was for.`,
    );
    ok = false;
  }
  return ok ? e : null;
}

function stateLine(states: Map<Section, SectionState>, group: ExpenseGroup): number | undefined {
  for (const st of states.values())
    if (st.section.kind !== "quarter" && st.section.group === group) return st.line;
  return undefined;
}

/** The block's label for each answer field, to name it in a problem. */
const ISSUE_LABELS: Record<string, string> = {
  detail: LABELS.words,
  regions: LABELS.where,
  purpose: LABELS.purpose,
  trips: LABELS.trips,
  nights: LABELS.nights,
  arrangement: LABELS.arrangement,
  arrangement_detail: LABELS.arrangementDetail,
  vip_detail: LABELS.vip,
  note: LABELS.note,
  family_trips: LABELS.familyTrips,
};

const clip = (t: string) => (t.length > 60 ? `${t.slice(0, 57)}...` : t);
const tooLong = (label: string, v: string, max: number) =>
  `${label} is ${v.length} characters. Up to ${max} are allowed.`;
