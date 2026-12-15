/**
 * The answer bot's replies (ADR-020, "Replies"). Plain text: the block they show must be
 * copied exactly, and plain text survives every mail client. Every reply ends with the same
 * footer: the sender limits, "keep this email as your record", and hello@ for questions.
 */
import type { BlockSpec } from "@/lib/answer-block/fields";
import type { Over } from "@/lib/answer-block/parse";
import type { Problem } from "@/lib/answer-block/parse";
import { refusalText } from "@/lib/answer-block/refusal";
import { renderBlock } from "@/lib/answer-block/render";
import { formatDollars, formatPeriod } from "@/lib/format";
import type { Answer } from "@/lib/validation/answer";

export const HOURLY_LIMIT = 20;
export const DAILY_LIMIT = 60;

export type Reply = { subject: string; text: string };

export type Quarter = { periodStart: string; periodEnd: string };

const quarterName = (q: Quarter) => formatPeriod(q.periodStart, q.periodEnd);

const TEST_BANNER =
  "TEST: this reply comes from the answer bot in test mode. Nothing in it is about a real answer, and nothing here was sent to an MP's office.";

function finish(lines: (string | null | undefined)[], contact: string, test: boolean): string {
  return [
    ...(test ? [TEST_BANNER, ""] : []),
    ...lines.filter((l): l is string => l !== null && l !== undefined),
    "",
    "--",
    `Keep this email as your record. Each address can send ${HOURLY_LIMIT} emails an hour and ${DAILY_LIMIT} a day to this address; more than that are kept but not read.`,
    `Questions, or an answer in your own words: ${contact}`,
  ].join("\n");
}

export function publishedReply(p: {
  spec: BlockSpec;
  quarter: Quarter;
  answer: Answer;
  over: Over[];
  pageUrl: string;
  withdrawUrl: string | null;
  contact: string;
  test: boolean;
}): Reply {
  return {
    subject: `Published: your answer about your ${quarterName(p.quarter)} expenses`,
    text: finish(
      [
        `Thank you. ${p.spec.mpName}'s answer about ${quarterName(p.quarter)} is published. This is what we recorded:`,
        p.pageUrl,
        "",
        ...p.over.map(
          (o) =>
            `Note: your ${o.title} rows add up to ${formatDollars(o.describedCents)}, more than the published figure of ${formatDollars(o.officialCents)}. Readers see that stated plainly beside the figure.`,
        ),
        ...(p.over.length ? [""] : []),
        renderBlock(p.spec, p.answer),
        "",
        "To change it, send a new answer form to this address. The new one replaces this one.",
        p.withdrawUrl
          ? `To take it down, open this link and press the button. The link can only withdraw this answer, and stops working once it's replaced or the quarter closes:\n${p.withdrawUrl}`
          : null,
      ],
      p.contact,
      p.test,
    ),
  };
}

export function declinedReply(p: {
  spec: BlockSpec;
  quarter: Quarter;
  pageUrl: string;
  contact: string;
  test: boolean;
}): Reply {
  return {
    subject: `Recorded: you declined to answer about your ${quarterName(p.quarter)} expenses`,
    text: finish(
      [
        `Recorded: ${p.spec.mpName} has declined to answer about ${quarterName(p.quarter)}. The page now says "Declined" with today's date:`,
        p.pageUrl,
        "",
        "You can still send an answer while the quarter is open. It replaces the decline.",
      ],
      p.contact,
      p.test,
    ),
  };
}

export function withdrawnReply(p: {
  spec: BlockSpec;
  quarter: Quarter;
  note?: string;
  pageUrl: string;
  contact: string;
  test: boolean;
}): Reply {
  return {
    subject: `Recorded: your answer about your ${quarterName(p.quarter)} expenses is withdrawn`,
    text: finish(
      [
        `Recorded: ${p.spec.mpName}'s answer about ${quarterName(p.quarter)} is no longer shown. The page says "Withdrawn" with today's date${p.note ? " and your note" : ""}:`,
        p.pageUrl,
        "",
        "You can send a new answer while the quarter is open.",
      ],
      p.contact,
      p.test,
    ),
  };
}

export function staffReply(p: {
  mpName: string;
  action: "add-staff" | "remove-staff";
  address: string;
  changed: boolean;
  contact: string;
  test: boolean;
}): Reply {
  const adding = p.action === "add-staff";
  const what = adding
    ? p.changed
      ? `${p.address} can now answer, decline and withdraw for ${p.mpName}. They can't add other staff.`
      : `${p.address} could already answer for ${p.mpName}. Nothing changed.`
    : p.changed
      ? `${p.address} can no longer answer for ${p.mpName}.`
      : `${p.address} couldn't answer for ${p.mpName}, so nothing changed.`;
  return {
    subject: adding ? `Recorded: staff address added` : `Recorded: staff address removed`,
    text: finish(
      [
        p.test ? `Test mode: checked, but not stored. ${what}` : what,
        "",
        "Only the MP's own address can add or remove staff.",
      ],
      p.contact,
      p.test,
    ),
  };
}

/** The welcome note to a newly added staff address (ADR-003). */
export function staffWelcome(p: { mpName: string; contact: string; test: boolean }): Reply {
  return {
    subject: `You can now answer for ${p.mpName} on Paid By You`,
    text: finish(
      [
        `${p.mpName}'s office has added this address. You can now send answers, declines and withdrawals for ${p.mpName} to this address, using the answer form in each quarter's invitation.`,
      ],
      p.contact,
      p.test,
    ),
  };
}

export function refusedReply(p: {
  quarter: Quarter | null;
  lines?: string[];
  problems: Problem[];
  contact: string;
  test: boolean;
}): Reply {
  return {
    subject: p.quarter
      ? `Not published yet: your answer about your ${quarterName(p.quarter)} expenses`
      : "Not published yet: your answer",
    text: finish([refusalText(p.lines, p.problems, p.contact)], p.contact, p.test),
  };
}

/** For a sender that failed ADR-003's check: short, and nothing about the block. */
/**
 * Why a sender was refused, when it's safe to say more. Only senders whose own domain passed
 * DMARC get this reply at all, so the details go to the address's real owner.
 */
export type SenderHint =
  /** The address can answer for other MPs, but not the one the block names. */
  | { kind: "other_mps"; allowedFor: string[]; target: string }
  /** A parliament.govt.nz address on no MP's list; target is the MP the block names, if any. */
  | { kind: "not_added"; target?: string }
  /** Any other address, such as a personal one. */
  | { kind: "not_parliament" };

const listNames = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const addMe = (mp: string, contact: string) =>
  `If you work for ${mp}, ask them to add you: they send the add-staff form from their own parliament.govt.nz address, or write to ${contact}. A staff address can answer for more than one MP once each has added it.`;

export function senderRefusedReply(p: {
  contact: string;
  test: boolean;
  hint?: SenderHint;
}): Reply {
  const h = p.hint;
  const why =
    h?.kind === "other_mps"
      ? [
          `This email wasn't read, because this address can answer for ${listNames(h.allowedFor)}, but not for ${h.target}.`,
          "",
          `If the answer form is for the wrong MP, check its MP line and send it again. ${addMe(h.target, p.contact)}`,
        ]
      : h?.kind === "not_added"
        ? [
            `This email wasn't read, because this address isn't on ${h.target ? `${h.target}'s` : "any MP's"} list of addresses that can answer.`,
            "",
            addMe(h.target ?? "an MP", p.contact),
          ]
        : [
            "This email wasn't read, because answers are only accepted from the MP's own parliament.govt.nz address, or a staff address the MP has added, and the email must pass Parliament's mail checks.",
            "",
            h?.kind === "not_parliament"
              ? `Please send it again from a parliament.govt.nz address. For questions, write to ${p.contact}.`
              : "If you think this is a mistake, write to us at the address below.",
          ];
  return {
    subject:
      h && "target" in h && h.target
        ? `Not accepted: this address can't answer for ${h.target}`
        : "Not accepted: this address can't answer for that MP",
    text: finish(why, p.contact, p.test),
  };
}

export function overLimitReply(p: { contact: string; test: boolean }): Reply {
  return {
    subject: "Not read: too many emails from this address",
    text: finish(
      [
        `This address has sent more than ${HOURLY_LIMIT} emails in an hour, or ${DAILY_LIMIT} in a day, so this one was kept but not read. Send it again later.`,
      ],
      p.contact,
      p.test,
    ),
  };
}

export function quarterClosedReply(p: { quarter: Quarter; contact: string; test: boolean }): Reply {
  return {
    subject: `Not published: the ${quarterName(p.quarter)} quarter is closed`,
    text: finish(
      [
        `Answers about ${quarterName(p.quarter)} closed when the next quarter's invitations went out, so this one wasn't published.`,
        "",
        `To change something about that quarter, write to ${p.contact} and we'll sort it out with you.`,
      ],
      p.contact,
      p.test,
    ),
  };
}
