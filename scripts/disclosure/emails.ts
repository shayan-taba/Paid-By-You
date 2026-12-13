/**
 * Invitation and reminder emails (ADR-002, ADR-003 design rules, ADR-017). Plain text, with a
 * light HTML version alongside (email-html.ts). No attachments, images, tracking or shortened
 * links, the same sender every time. The tone is calm
 * and factual: it says what happens, never threatens.
 */
import { type ExpenseGroup, type ExpenseSource } from "../../src/lib/data/expense-columns";
import { formatPeriod } from "../../src/lib/format";
import * as H from "./email-html";
import { formatDollars } from "../../src/lib/format";
import {
  ARRANGEMENTS,
  PURPOSES as ANSWER_PURPOSES,
  refundDollars,
  type BlockAnswer,
  ARRANGEMENT_CHOICES,
  ENTRY_FIELDS,
  EXAMPLES,
  INFO_GROUPS,
  MAX_DETAIL,
  MAX_ENTRIES,
  QUESTION_NAMES,
  regionsLabel,
  TRAVEL_PARTS,
  VIP_DETAIL_MAX,
  VIP_HINT,
  VIP_PART,
  VIP_QUESTION,
  WELLINGTON_QUESTION,
  type TravelPart,
} from "../../src/lib/validation/answer";
import {
  infoLine,
  NEGATIVE_NOTE,
  nilLine,
  notAskedGroups,
  PARTIAL_ANSWER,
  questionHeading,
  REFUND_ONLY,
  refundHeading,
  type Adjustment,
} from "../../src/lib/validation/questions";

export type Block = {
  group: ExpenseGroup;
  officialCents: number;
  outlier: boolean;
  outlierRule: string | null;
  parts?: { part: TravelPart; officialCents: number; vipCents: number }[];
};

export type InvitationEmail = {
  mpName: string;
  source: ExpenseSource;
  periodStart: string;
  periodEnd: string;
  deadline: Date;
  link: string;
  blocks: Block[];
  /** Figures below zero (refunds or adjustments), which aren't asked about. */
  adjustments?: Adjustment[];
  firstOfTerm: boolean;
  answeredSoFar?: number;
};

export type Sender = {
  name: string; // a person's name, or blank (the default) to write as the Paid By You team
  contact: string; // reply-to address shown in the email
  siteUrl: string;
};

const nzDate = (d: Date) =>
  d.toLocaleDateString("en-NZ", {
    timeZone: "Pacific/Auckland",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** First person singular with a sender name, or "we" as the Paid By You team without one. */
function voice(from: Sender) {
  const name = from.name.trim();
  return name
    ? {
        we: "I",
        weWill: "I'll",
        our: "my",
        signOff: name,
        introFirst: `I'm ${name}, and I run Paid By You`,
        introAgain: `I'm ${name} from Paid By You`,
      }
    : {
        we: "we",
        weWill: "we'll",
        our: "our",
        signOff: "The Paid By You team",
        introFirst: "We're Paid By You",
        introAgain: "We're Paid By You",
      };
}

/**
 * The types of work, numbered, so a reply can give "2" or the words and either maps to exactly
 * one choice. "Other" is always last.
 */
function purposeChoices(source: ExpenseSource): string[] {
  return purposeKeys(source).map((k) => PURPOSE_WORDS[k]);
}
const PURPOSE_WORDS = {
  ministerial: "ministerial portfolio",
  electorate: "electorate or constituency work",
  select_committee: "select committee",
  party: "party or caucus",
  parliamentary_other: "other parliamentary business",
  other: "other",
} as const;

/** The stored type of work for each number the email gives, in the email's order. */
export function purposeKeys(source: ExpenseSource): (keyof typeof PURPOSE_WORDS)[] {
  return [
    ...(source === "executive" ? (["ministerial"] as const) : []),
    "electorate",
    "select_committee",
    "party",
    "parliamentary_other",
    "other",
  ];
}

/** The stored arrangement for each number the email gives (Wellington, and type of stay). */
export const ARRANGEMENT_KEYS = ["owned", "rented", "hotel", "other"] as const;

/** "(1) a, (2) b, (3) c" */
const numbered = (choices: string[]) => choices.map((c, i) => `(${i + 1}) ${c}`).join(", ");
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

const STAY_CHOICES = ["own home", "rented", "hotel", "other"]
  .map((c, i) => `${i + 1} ${c}`)
  .join(", ");
const WELLINGTON_CHOICES = Object.values(ARRANGEMENT_CHOICES).map(lower);

function example(key: string): string[] {
  const fields = EXAMPLES[key];
  return fields
    ? [`   For example: ${fields.map((f) => `${f.label}: ${f.value}`).join(" · ")}`]
    : [];
}

/**
 * The blank fields for one expense line, to copy into a reply. Labels match the online form,
 * and each says its rule in brackets, so a reply in this shape can be entered as written.
 */
function lineFields(group: ExpenseGroup, source: ExpenseSource, part?: TravelPart): string[] {
  const f = ENTRY_FIELDS[group];
  const n = purposeChoices(source).length;
  return [
    "Amount: $",
    `Type of work (1–${n}):`,
    ...(f.trips ? ["Number of trips (whole number):"] : []),
    ...(f.nights ? ["Number of nights (whole number):"] : []),
    ...(f.arrangement ? [`Type of stay (${STAY_CHOICES}):`] : []),
    ...(f.regions ? [`${regionsLabel(group, part)}:`] : []),
    `In your own words (needed for ${n}, recommended otherwise):`,
  ].map((l) => `      ${l}`);
}

/**
 * How the lines work, said once per figure. Expenses and refunds share one limit, as on the
 * form, and a refund is named for what it is (money paid back or corrected) rather than as a
 * negative amount, because the amount is typed after a fixed minus.
 */
const linesIntro = (split: boolean) =>
  `   Up to ${MAX_ENTRIES} lines${split ? " for each part" : ""}, expenses and refunds together. Most will be **expense lines**. Use a **refund line** only for money paid back or corrected.`;

const expenseLabel = "   Expense line (copy it for each one):";

/**
 * A refund or adjustment within a figure: only these three fields, as on the form. It comes
 * last, after the example, so it reads as part of the same breakdown.
 */
function refundFields(source: ExpenseSource, split: boolean): string[] {
  const n = purposeChoices(source).length;
  return [
    `   Refund line (copy it for each one${split ? ", under the part it belongs to" : ""}). Only these fields:`,
    "      Amount taken off: −$",
    `      Type of work (1–${n}, optional):`,
    "      In your own words:",
  ];
}

/**
 * One figure as a fill-in section: the question, blank fields, then a worked example. Each
 * part of a split figure starts on its own line, in bold in the HTML, after a blank line.
 * "**...**" marks bold: the HTML shows it, the text version drops the marks.
 */
function blockForm(b: Block, source: ExpenseSource): string[] {
  const lines = [questionHeading(b)];
  if (b.group === "accommodation_wellington") {
    lines.push(
      `   ${WELLINGTON_QUESTION} ${numbered(WELLINGTON_CHOICES)}`,
      `      Answer (1–${WELLINGTON_CHOICES.length}):`,
      `      Anything else worth knowing (needed for ${WELLINGTON_CHOICES.length}, optional otherwise):`,
      "   One answer covers the whole figure.",
    );
  } else if (b.group === "travel" && b.parts?.length) {
    // Parts explained with lines. VIP transport is answered in one description instead.
    const asked = b.parts.filter((p) => p.officialCents > 0 && p.part !== VIP_PART);
    if (asked.length) lines.push(linesIntro(asked.length > 1));
    const vipLines: string[] = [];
    for (const p of b.parts) {
      const name = TRAVEL_PARTS[p.part];
      lines.push("");
      if (p.officialCents < 0) {
        lines.push(
          `   **${name}: ${formatDollars(p.officialCents)}** (${NEGATIVE_NOTE})`,
          "      Nothing to explain. Anything worth knowing about this refund (optional):",
        );
      } else if (p.officialCents === 0) {
        lines.push(`   **${name}: nil**, so nothing to explain.`);
      } else if (p.part === VIP_PART) {
        // One description covers the whole VIP amount: no lines (ADR-017, 12 December 2026).
        // It goes last, after the lines' example and refund line, which don't apply to it.
        lines.pop();
        vipLines.push(
          "",
          `   **${name}: ${formatDollars(p.officialCents)}**`,
          `   ${VIP_HINT}`,
          `      ${VIP_QUESTION} (optional, up to ${VIP_DETAIL_MAX} characters):`,
        );
      } else {
        const vip =
          p.vipCents > 0 ? ` (includes ${formatDollars(p.vipCents)} of VIP transport)` : "";
        lines.push(
          `   **${name}: ${formatDollars(p.officialCents)}**${vip}`,
          expenseLabel,
          ...lineFields(b.group, source, p.part),
        );
      }
    }
    const firstPart = asked[0]?.part;
    if (firstPart) {
      lines.push(
        "",
        ...example(`travel:${firstPart}`),
        "",
        ...refundFields(source, asked.length > 1),
      );
    }
    lines.push(...vipLines);
  } else {
    lines.push(
      linesIntro(false),
      "",
      expenseLabel,
      ...lineFields(b.group, source),
      "",
      ...example(b.group),
      "",
      ...refundFields(source, false),
    );
  }
  if (b.group === "travel" && source === "executive") {
    lines.push("   Roughly what share was for the minister, staff and spouse:");
  }
  return lines;
}

export type Rendered = { subject: string; text: string; html: string };

export function invitationEmail(e: InvitationEmail, from: Sender): Rendered {
  const period = formatPeriod(e.periodStart, e.periodEnd);
  const which = e.source === "executive" ? "ministerial (DIA)" : "Parliamentary Service";
  const questions: string[] = [];
  const asked = e.blocks.filter((b) => !INFO_GROUPS.includes(b.group));
  const info = e.blocks.filter((b) => INFO_GROUPS.includes(b.group));
  // Each question as a heading and its fill-in lines, shared by the text and HTML versions.
  const forms: { heading: string; lines: string[] }[] = asked.map((b, i) => {
    const [first, ...rest] = blockForm(b, e.source);
    return { heading: `${i + 1}. ${first}`, lines: rest };
  });
  // A whole figure below zero is numbered like the questions, so it stands on its own.
  const { nil, negative } = notAskedGroups(asked, e.adjustments);
  let n = asked.length;
  forms.push(
    ...negative.map((a) => ({
      heading: `${++n}. ${refundHeading(a)}`,
      lines: [`   ${REFUND_ONLY.replace(/ is optional\.$/, " (optional):")}`],
    })),
  );
  const nilText = nilLine(nil);
  const notAsked = [...(nilText ? [nilText] : []), ...info.map(infoLine)];
  const extras: { heading: string; lines: string[] }[] = [];
  if (e.source === "parliament") {
    extras.push({
      heading: `${++n}. Family travel`,
      lines: ["   Number of trips family members took this quarter:"],
    });
  }
  extras.push({
    heading: `${++n}. A note for readers (optional)`,
    lines: ["   Anything you'd like readers to know about these figures:"],
  });
  for (const f of forms) questions.push(f.heading, ...f.lines, "");
  if (notAsked.length) questions.push(...notAsked, "");
  extras.forEach((f, i) =>
    questions.push(f.heading, ...f.lines, ...(i < extras.length - 1 ? [""] : [])),
  );

  const publisher =
    e.source === "executive"
      ? "The Department of Internal Affairs has published your ministerial expenses"
      : "Parliament has published your expenses";
  const v = voice(from);
  const intro = [
    e.firstOfTerm
      ? `${v.introFirst} (${from.siteUrl}), an independent site that shows New Zealanders how much public money their MPs spend, with each MP's own explanation next to the official figures.`
      : `${v.introAgain} (${from.siteUrl}), the independent site that shows New Zealanders how much public money their MPs spend, with each MP's own explanation next to the official figures.`,
    "",
    `${publisher} for ${period}, and they're now on the site. ${v.we === "I" ? "I'm" : "We're"} inviting you, as every MP is invited each quarter, to explain them in your own words.`,
    "",
    "Official figures are totals with no context, so a large or unusual figure can be misread. Your answer sits beside your figures, so readers see what the money was for (an electorate far from Wellington, select committee travel, a one-off event) in your words rather than someone else's.",
    "",
    `Readers see your answers next to your figures once they're published. Any amount you haven't described is shown as "not described by the office". If there's no answer by ${nzDate(e.deadline)}, your figures are marked "No response".`,
  ];

  const greeting = `Kia ora ${e.mpName} MP,`;
  // One factual line about declining: what happens, not permission to skip (ADR-002).
  const decline = `You can also decline, online or by replying to this email. Your figures then show "Declined" for ${period}.`;
  const onlineHow =
    "The page shows your figures and the questions below. To save or submit, you'll be emailed a 6-digit code. There's no account or password.";
  const replyLead = "Or reply to this email.";
  const replyHow = `${replyLead} Copy the questions below into your reply and fill in what you can. Plain sentences are fine too: every emailed reply is read and entered by hand, so it can take a few days to appear.`;
  const published =
    "Online answers are published the moment you submit them, and you can correct them yourself.";
  const questionsTitle = `The questions: your ${which} figures for ${period}`;
  // The rules for answering, together and before the questions, one point each.
  const types = purposeChoices(e.source);
  const guidance = [
    `Each expense line needs an amount and a type of work. The other fields are optional. Type of work: ${numbered(types)}. Give the number or the words.`,
    `"In your own words" is needed when the type of work is ${types.length} (other). Otherwise it's optional, but recommended wherever it helps explain the figure. Up to ${MAX_DETAIL} characters.`,
    "Readers will look for specifics, such as the dates and places of past trips. Leave out anything that could put someone's safety or privacy at risk: upcoming travel, home addresses and the names of family or staff.",
    PARTIAL_ANSWER,
    `Emailed answers are published exactly as written, without edits. If something doesn't follow these rules, ${v.weWill} ask you to fix it before it's published.`,
  ];
  const next = `Your answer is published exactly as written, labelled as your office's own words. You can update or withdraw it until the next quarter's questions go out. You can still answer after ${nzDate(e.deadline)}, and the answer is then marked as after the deadline.`;
  const terms = `Terms for offices: ${from.siteUrl}/office/terms`;
  const staff = `If a staff member will answer, you can add them after signing in, or reply with their work email address and ${v.weWill} add them.`;
  const genuine = `The link only goes to ${from.siteUrl}. ${cap(v.weWill)} never ask for a password, payment or bank details, and there are no attachments. If you'd like to check this email is genuine, write to ${from.contact}, or see who runs the site at ${from.siteUrl}/about.`;
  const questionsLine = `Questions: reply to this email or write to ${from.contact}.`;
  const signOff = ["Ngā mihi,", v.signOff, `Paid By You, ${from.siteUrl}`];

  const text = [
    greeting,
    "",
    ...intro,
    "",
    decline,
    "",
    "HOW TO ANSWER",
    "",
    `Online (recommended): ${e.link}`,
    onlineHow,
    "",
    replyHow,
    "",
    published,
    "",
    questionsTitle.toUpperCase(),
    "",
    ...guidance.map((g) => `- ${g}`),
    "",
    ...questions,
    "",
    "WHAT HAPPENS NEXT",
    "",
    next,
    terms,
    "",
    staff,
    "",
    genuine,
    "",
    questionsLine,
    "",
    ...signOff,
  ]
    .join("\n")
    // Bold marks are for the HTML; plain text has none.
    .replace(/\*\*/g, "");

  const html = H.layout({
    title: `Your ${period} expenses`,
    body: [
      H.p(greeting),
      ...intro.filter(Boolean).map((t) => H.p(t)),
      H.raw(
        `<strong>You can also decline</strong>, online or by replying to this email. Your figures then show "Declined" for ${H.esc(period)}.`,
      ),
      H.h2("Your figures"),
      H.figures([
        ...asked.map((b) => ({
          label: QUESTION_NAMES[b.group],
          amount: formatDollars(b.officialCents),
        })),
        ...notAskedGroupsRows(asked, e.adjustments),
        ...info.map((b) => ({
          label: `${QUESTION_NAMES[b.group]} (not asked)`,
          amount: formatDollars(b.officialCents),
          muted: true,
        })),
      ]),
      H.h2("How to answer"),
      H.link("Answer online (recommended)", e.link),
      H.p(onlineHow),
      H.raw(`<strong>${H.esc(replyLead)}</strong>${H.esc(replyHow.slice(replyLead.length))}`),
      H.p(published),
      H.h2(questionsTitle),
      H.list(guidance),
      ...forms.map((f) => H.question(f.heading, f.lines)),
      ...notAsked.map((t) => H.p(t, "color:#4A525C;font-size:14px;")),
      ...extras.map((f) => H.question(f.heading, f.lines)),
      H.h2("What happens next"),
      H.p(next),
      H.p(terms),
      H.p(staff),
      H.p(genuine, "color:#4A525C;font-size:14px;"),
      H.p(questionsLine),
      H.lines(signOff, "margin-bottom:0;"),
    ].join("\n"),
  });

  return { subject: `Your ${period} expenses: questions from Paid By You`, text, html };
}

/** Nil and negative figures in the table, greyed: they're shown but not asked about. */
function notAskedGroupsRows(asked: { group: ExpenseGroup }[], adjustments?: Adjustment[]) {
  const { nil, negative } = notAskedGroups(asked, adjustments);
  return [
    ...negative.map((a) => ({
      label: `${QUESTION_NAMES[a.group]} (${NEGATIVE_NOTE})`,
      amount: formatDollars(a.officialCents),
      muted: true,
    })),
    ...nil.map((g) => ({ label: QUESTION_NAMES[g], amount: "Nil", muted: true })),
  ];
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function reminderEmail(
  e: InvitationEmail & { answeredSoFar: number },
  from: Sender,
): Rendered {
  const period = formatPeriod(e.periodStart, e.periodEnd);
  const v = voice(from);
  const replyBold = `simply reply to ${v.our} first email`;
  const lines = [
    `Kia ora ${e.mpName} MP,`,
    "",
    `A reminder about the questions on your ${period} expenses. ${e.answeredSoFar} ${e.answeredSoFar === 1 ? "MP has" : "MPs have"} answered so far this quarter.`,
    "",
    `Answer online (recommended), or ${replyBold}.`,
    "",
    `Online: ${e.link}`,
    "",
    `Online answers appear publicly next to your published figures as soon as they're submitted. MPs who haven't answered by ${nzDate(e.deadline)} are shown as "No response".`,
    "",
    `You can also decline, online or by replying to ${v.our} first email. Your figures then show "Declined" for ${period}.`,
    "",
    `Questions: ${from.contact}`,
    "",
    "Ngā mihi,",
    v.signOff,
    `Paid By You, ${from.siteUrl}`,
  ];
  const text = lines.join("\n");
  // The same paragraphs, with the link as a button.
  const paras = text.split("\n\n").filter((t) => !t.startsWith("Online: "));
  const [first, ...rest] = paras;
  const html = H.layout({
    title: `Reminder: your ${period} expenses`,
    body: [
      ...[first!, rest[0]!].map((t) => H.p(t)),
      H.link("Online", e.link),
      // The reply option in bold, as in the invitation.
      ...rest
        .slice(1, -1)
        .map((t) => H.raw(H.esc(t).replace(replyBold, `<strong>${replyBold}</strong>`))),
      H.lines(rest.at(-1)!.split("\n"), "margin-bottom:0;"),
    ].join("\n"),
  });
  return { subject: `Reminder: your ${period} expenses`, text, html };
}

/** An answer as entered from an emailed reply: the payload record_answer stores. */
export type EnteredAnswer = {
  note?: string;
  family_trips?: number | null;
  blocks: Record<string, BlockAnswer>;
  refunds?: { group: string; part?: string; note: string }[];
};

/** What was entered, a line a fact, so the office can check it against what they sent. */
export function enteredLines(a: EnteredAnswer, familyAsked: boolean): string[] {
  const out: string[] = [];
  const order = ["travel", "accommodation_wellington", "accommodation_other"];
  const groups = Object.keys(a.blocks).sort((x, y) => order.indexOf(x) - order.indexOf(y));
  for (const g of groups) {
    const b = a.blocks[g]!;
    const name = QUESTION_NAMES[g as ExpenseGroup] ?? g;
    if (b.arrangement) {
      out.push(
        `${name}: ${ARRANGEMENTS[b.arrangement]}${b.arrangement_detail ? `. "${b.arrangement_detail}"` : ""}`,
      );
    }
    const parts = [...new Set(b.entries.map((e) => e.part ?? ""))];
    for (const part of parts) {
      out.push(part ? `${name}, ${lower(TRAVEL_PARTS[part as TravelPart])}:` : `${name}:`);
      for (const e of b.entries.filter((x) => (x.part ?? "") === part)) {
        const facts = [
          e.refund
            ? `Refund or adjustment ${refundDollars(e.amount_cents, formatDollars)}`
            : formatDollars(e.amount_cents),
          ...(e.purpose ? [ANSWER_PURPOSES[e.purpose]] : []),
          ...(e.trips != null ? [`${e.trips} ${e.trips === 1 ? "trip" : "trips"}`] : []),
          ...(e.nights != null ? [`${e.nights} ${e.nights === 1 ? "night" : "nights"}`] : []),
          ...(e.arrangement ? [ARRANGEMENTS[e.arrangement]] : []),
          ...(e.regions ? [e.regions] : []),
          ...(e.detail ? [`"${e.detail}"`] : []),
        ];
        out.push(`  - ${facts.join(" · ")}`);
      }
    }
    if (b.vip_detail) out.push(`${name}, VIP transport: "${b.vip_detail}"`);
  }
  for (const r of a.refunds ?? []) {
    const name = QUESTION_NAMES[r.group as ExpenseGroup] ?? r.group;
    const part = r.part ? `, ${lower(TRAVEL_PARTS[r.part as TravelPart])}` : "";
    out.push(`${name}${part}, about the refund: "${r.note}"`);
  }
  if (familyAsked) {
    out.push(
      `Family travel: ${a.family_trips != null ? `${a.family_trips} ${a.family_trips === 1 ? "trip" : "trips"}` : "not given"}`,
    );
  }
  out.push(`Note for readers: ${a.note ? `"${a.note}"` : "not given"}`);
  return out;
}

/**
 * Sent after an emailed reply is entered (ADR-001 to ADR-010: a confirmation goes to the MP's
 * address). It lists what was entered, so a typing slip is caught by the office, and says how
 * to correct it, so email answerers get the same say over what's shown as the form gives.
 */
export function answerConfirmationEmail(
  e: {
    mpName: string;
    periodStart: string;
    periodEnd: string;
    kind: "answered" | "declined";
    pageUrl: string;
    answer?: EnteredAnswer;
    familyAsked: boolean;
  },
  from: Sender,
): Rendered {
  const period = formatPeriod(e.periodStart, e.periodEnd);
  const v = voice(from);
  const intro =
    e.kind === "declined"
      ? `${cap(v.weWill.replace(/'ll$/, "'ve"))} recorded that you declined to answer about your ${period} expenses, as your email said. Your figures now show "Declined" for ${period}: ${e.pageUrl}`
      : `${cap(v.weWill.replace(/'ll$/, "'ve"))} published your office's answer about your ${period} expenses, entered from your emailed reply exactly as written. It's now on your page: ${e.pageUrl}`;
  const entered = e.kind === "answered" && e.answer ? enteredLines(e.answer, e.familyAsked) : [];
  const fix =
    e.kind === "declined"
      ? `If that's not right, reply to this email. You can still answer while the quarter is open.`
      : `Please check it against what you sent. If anything doesn't match, reply to this email and ${v.weWill} correct it. A correction is published as a new version, and the earlier one stays visible in the page's history.`;
  const signOff = ["Ngā mihi,", v.signOff, `Paid By You, ${from.siteUrl}`];
  const text = [
    `Kia ora ${e.mpName} MP,`,
    "",
    intro,
    ...(entered.length ? ["", "What was entered:", "", ...entered] : []),
    "",
    fix,
    "",
    ...signOff,
  ].join("\n");
  const html = H.layout({
    title: `Your ${period} answer is published`,
    body: [
      H.p(`Kia ora ${e.mpName} MP,`),
      H.p(intro),
      ...(entered.length ? [H.h2("What was entered"), H.lines(entered)] : []),
      H.p(fix),
      H.lines(signOff, "margin-bottom:0;"),
    ].join("\n"),
  });
  const subject =
    e.kind === "declined"
      ? `Recorded: you declined to answer about your ${period} expenses`
      : `Published: your answer about your ${period} expenses`;
  return { subject, text, html };
}
