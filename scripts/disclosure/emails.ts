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
  ARRANGEMENT_CHOICES,
  ENTRY_FIELDS,
  EXAMPLES,
  INFO_GROUPS,
  MAX_DETAIL,
  MAX_ENTRIES,
  QUESTION_NAMES,
  regionsLabel,
  TRAVEL_PARTS,
  WELLINGTON_QUESTION,
  type TravelPart,
} from "../../src/lib/validation/answer";
import {
  infoLine,
  NEGATIVE_NOTE,
  notAskedGroups,
  notAskedLines,
  notAskedText,
  questionHeading,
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

const PURPOSES: Record<ExpenseSource, string> = {
  parliament:
    "electorate or constituency work, select committee, party or caucus, other parliamentary business, or other",
  executive:
    "ministerial portfolio, electorate or constituency work, select committee, party or caucus, other parliamentary business, or other",
};

function example(key: string): string[] {
  const fields = EXAMPLES[key];
  return fields
    ? [`   For example: ${fields.map((f) => `${f.label}: ${f.value}`).join(" · ")}`]
    : [];
}

const STAY_CHOICES = "own home, rented, hotel or other";

/**
 * The blank fields for one line, to copy into a reply. Labels match the online form, so a
 * reply in this shape can be entered field by field; anything else is read by hand.
 */
function lineFields(group: ExpenseGroup, part?: TravelPart): string[] {
  const f = ENTRY_FIELDS[group];
  return [
    "Amount: $",
    "Type of work:",
    ...(f.trips ? ["Number of trips:"] : []),
    ...(f.nights ? ["Number of nights:"] : []),
    ...(f.arrangement ? [`Type of stay (${STAY_CHOICES}):`] : []),
    ...(f.regions ? [`${regionsLabel(group, part)}:`] : []),
    "In your own words:",
  ].map((l) => `      ${l}`);
}

const linesIntro = `Up to ${MAX_ENTRIES} expenses, each like this (copy it for each one):`;

/** A refund or adjustment within a figure: optional, typed as a positive amount after the fixed minus. */
const refundFields = [
  "   Any refund or adjustment (only if money was paid back or corrected; it's taken off what's explained):",
  "      Amount taken off: −$",
  "      In your own words:",
];

/** One figure as a fill-in section: the question, blank fields, then a worked example. */
function blockForm(b: Block, source: ExpenseSource): string[] {
  const lines = [questionHeading(b)];
  if (b.group === "accommodation_wellington") {
    const options = Object.values(ARRANGEMENT_CHOICES).map(
      (c) => c.charAt(0).toLowerCase() + c.slice(1),
    );
    const choices = `${options.slice(0, -1).join(", ")} or ${options.at(-1)}`;
    lines.push(
      `   ${WELLINGTON_QUESTION} (${choices}):`,
      '   Anything else worth knowing (optional, needed for "something else"):',
      "   One answer covers the whole figure.",
    );
  } else if (b.group === "travel" && b.parts?.length) {
    for (const p of b.parts) {
      const name = TRAVEL_PARTS[p.part];
      if (p.officialCents < 0) {
        lines.push(
          `   ${name}: ${notAskedText(p.officialCents)}.`,
          "      About the refund (optional):",
        );
      } else if (p.officialCents === 0) {
        lines.push(`   ${name}: ${notAskedText(0)}.`);
      } else {
        const vip =
          p.vipCents > 0 ? ` (includes ${formatDollars(p.vipCents)} of VIP transport)` : "";
        lines.push(
          `   ${name}: ${formatDollars(p.officialCents)}${vip}. ${linesIntro}`,
          ...lineFields(b.group, p.part),
          ...refundFields.map((l) => `   ${l}`),
        );
      }
    }
    const firstPart = b.parts.find((p) => p.officialCents > 0)?.part;
    if (firstPart) lines.push(...example(`travel:${firstPart}`));
  } else {
    lines.push(`   ${linesIntro}`, ...lineFields(b.group), ...refundFields, ...example(b.group));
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
  const notAsked = [...notAskedLines(asked, e.adjustments), ...info.map(infoLine)];
  const extras: { heading: string; lines: string[] }[] = [];
  let n = asked.length;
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
  const replyHow =
    "Or reply to this email. Copy the questions below into your reply and fill in what you can. Plain sentences are fine too: every emailed reply is read and entered by hand, so it can take a few days to appear.";
  const published =
    "Online answers are published the moment you submit them, and you can correct them yourself.";
  const questionsTitle = `The questions: your ${which} figures for ${period}`;
  const guidance = [
    `Type of work, for each expense: ${PURPOSES[e.source]}.`,
    `"In your own words" is optional, but please add it wherever it helps explain the figure, and always when the type of work is "other" (up to ${MAX_DETAIL} characters).`,
    "A question left blank is shown as not answered.",
  ];
  const specifics =
    "Readers will look for specifics, so please include the detail that explains each figure, such as the dates and places of past trips. The only exception is anything that could put someone's safety or privacy at risk: leave out upcoming travel, home addresses and the names of family or staff.";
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
    ...guidance,
    "",
    ...questions,
    "",
    specifics,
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
  ].join("\n");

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
      H.p(replyHow),
      H.p(published),
      H.h2(questionsTitle),
      H.p(guidance.join(" "), "color:#4A525C;font-size:14px;"),
      ...forms.map((f) => H.question(f.heading, f.lines)),
      ...notAsked.map((t) => H.p(t, "color:#4A525C;font-size:14px;")),
      ...extras.map((f) => H.question(f.heading, f.lines)),
      H.p(specifics),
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
  const lines = [
    `Kia ora ${e.mpName} MP,`,
    "",
    `A reminder about the questions on your ${period} expenses. ${e.answeredSoFar} ${e.answeredSoFar === 1 ? "MP has" : "MPs have"} answered so far this quarter.`,
    "",
    `Answer online (recommended), or simply reply to ${v.our} first email.`,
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
      ...rest.slice(1, -1).map((t) => H.p(t)),
      H.lines(rest.at(-1)!.split("\n"), "margin-bottom:0;"),
    ].join("\n"),
  });
  return { subject: `Reminder: your ${period} expenses`, text, html };
}
