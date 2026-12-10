/**
 * Invitation and reminder emails (ADR-002, ADR-003 design rules, ADR-017). Plain text, no
 * attachments, no tracking or shortened links, the same sender every time. The tone is calm
 * and factual: it says what happens, never threatens.
 */
import { type ExpenseGroup, type ExpenseSource } from "../../src/lib/data/expense-columns";
import { formatDollars, formatPeriod } from "../../src/lib/format";
import { ASKED_GROUPS, QUESTION_NAMES } from "../../src/lib/validation/answer";

export type Block = {
  group: ExpenseGroup;
  officialCents: number;
  outlier: boolean;
  outlierRule: string | null;
};

export type InvitationEmail = {
  mpName: string;
  source: ExpenseSource;
  periodStart: string;
  periodEnd: string;
  deadline: Date;
  link: string;
  blocks: Block[];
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

function blockQuestion(b: Block, source: ExpenseSource): string[] {
  const lines = [`${QUESTION_NAMES[b.group]}: ${formatDollars(b.officialCents)}`];
  if (b.group === "accommodation_wellington") {
    lines.push("   Is it owned, rented, a hotel, or other? That covers the whole figure.");
    lines.push(
      '   Anything else worth knowing, such as a change during the quarter. Needed if you answer "other".',
    );
  } else if (b.group === "accommodation_other") {
    lines.push(
      "   Up to 5 lines, each with: amount, purpose, nights, hotel/rented/owned, NZ region, short description.",
    );
    lines.push(
      "   For example: $860, select committee, 4 nights, hotel, Otago, Finance and Expenditure Committee hearings in Dunedin",
    );
  } else if (b.group === "travel") {
    lines.push(
      "   Up to 5 lines, each with: amount, purpose, number of trips, where in NZ (main regions), short description.",
    );
    lines.push(
      "   For example: $1,240, electorate, 6 trips, Northland, flights to Kaitaia for electorate clinics",
    );
    if (source === "executive") {
      lines.push("   Roughly what share was for the minister, staff and spouse?");
    }
  } else if (b.group === "reported_separately") {
    lines.push(
      "   One line per overseas trip: amount, purpose, country or region, and the outcome in a sentence or two.",
    );
  }
  if (b.outlier && b.outlierRule) {
    lines.push(
      `   This figure is above the published comparison rule (${b.outlierRule.charAt(0).toLowerCase()}${b.outlierRule.slice(1)}). You can add context: the main reason, in up to 300 characters.`,
    );
  }
  return lines;
}

export function invitationEmail(
  e: InvitationEmail,
  from: Sender,
): { subject: string; text: string } {
  const period = formatPeriod(e.periodStart, e.periodEnd);
  const which = e.source === "executive" ? "ministerial (DIA)" : "Parliamentary Service";
  const questions: string[] = [];
  e.blocks.forEach((b, i) => {
    const [first, ...rest] = blockQuestion(b, e.source);
    questions.push(`${i + 1}. ${first}`, ...rest);
  });
  const nil = ASKED_GROUPS.filter((g) => !e.blocks.some((b) => b.group === g));
  if (nil.length) {
    questions.push(
      "",
      `Nil this quarter, so nothing to explain: ${nil.map((g) => QUESTION_NAMES[g]).join(", ")}.`,
      "",
    );
  }
  let n = e.blocks.length;
  if (e.source === "parliament") {
    questions.push(`${++n}. Family travel: how many trips did family members take this quarter?`);
  }
  questions.push(`${++n}. Anything you'd like readers to know about these figures? (optional)`);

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

  const text = [
    `Kia ora ${e.mpName} MP,`,
    "",
    ...intro,
    "",
    "Answering is voluntary, and this is not a request under the Official Information Act.",
    "",
    "HOW TO ANSWER",
    "",
    `Online (recommended): ${e.link}`,
    "The page shows your figures and the questions below. To save or submit, you'll be emailed a 6-digit code. There's no account or password.",
    "",
    "Or simply reply to this email with your answers.",
    "",
    "Online answers are published the moment you submit them, and you can correct them yourself. Emailed replies are entered by hand, so they can take a few days to appear.",
    "",
    `The link only goes to ${from.siteUrl}. ${cap(v.weWill)} never ask for a password, payment or bank details, and there are no attachments. If you'd like to check this email is genuine, write to ${from.contact}, or see who runs the site at ${from.siteUrl}/about.`,
    "",
    `If a staff member will answer, you can add them after signing in, or reply with their name and address and ${v.weWill} add them.`,
    "",
    `THE QUESTIONS: YOUR ${which.toUpperCase()} FIGURES FOR ${period.toUpperCase()}`,
    "",
    ...questions,
    "",
    `Purposes: ${PURPOSES[e.source]}.`,
    "",
    'The short description on each line is optional, but please add one wherever it helps explain the figure, and always when the purpose is "other" (up to 200 characters).',
    "",
    "You can answer some questions and leave others.",
    "",
    "Readers will look for specifics, so please include the detail that explains each figure, such as the dates and places of past trips. The only exception is anything that could put someone's safety or privacy at risk: leave out upcoming travel, home addresses and the names of family or staff.",
    "",
    "WHAT HAPPENS NEXT",
    "",
    `Online answers are public as soon as they're submitted. You can still answer after ${nzDate(e.deadline)}, and the answer is then marked as after the deadline.`,
    "",
    `Questions: reply to this email or write to ${from.contact}. How answers are used: ${from.siteUrl}/about`,
    "",
    "Ngā mihi,",
    v.signOff,
    `Paid By You, ${from.siteUrl}`,
  ].join("\n");

  return { subject: `Your ${period} expenses: questions from Paid By You`, text };
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function reminderEmail(
  e: InvitationEmail & { answeredSoFar: number },
  from: Sender,
): { subject: string; text: string } {
  const period = formatPeriod(e.periodStart, e.periodEnd);
  const v = voice(from);
  const text = [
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
    "Answering is voluntary, and this is not a request under the Official Information Act.",
    "",
    `Questions: ${from.contact}`,
    "",
    "Ngā mihi,",
    v.signOff,
    `Paid By You, ${from.siteUrl}`,
  ].join("\n");
  return { subject: `Reminder: your ${period} expenses`, text };
}
