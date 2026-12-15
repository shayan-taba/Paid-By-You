/**
 * Voluntary disclosure rounds: questions, invitations, reminders, emailed replies,
 * withdrawals and delegates (ADR-001 to ADR-003, ADR-006, ADR-017).
 *
 *   pnpm disclosure                                         rounds and their status counts
 *   pnpm disclosure prepare --source parliament [--period 2027-01-01]   default: latest published
 *                                       (--source executive is refused in v1: ADR-016)
 *   pnpm disclosure prepare --source parliament --test-round   an earlier quarter, for local tests
 *   pnpm disclosure emails                                  invited MPs with no official address
 *   pnpm disclosure set-email <slug> <address>
 *   pnpm disclosure import-emails [<csv or folder>] [--commit]
 *                                       fill blank addresses from Parliament's contact CSV
 *                                       (default folder data/emails; dry run without --commit)
 *   pnpm disclosure invite <round>                          dry run: recipients and one preview
 *   pnpm disclosure invite <round> --test-to <address>      sends one preview to you, changes nothing
 *   pnpm disclosure invite <round> --send                   sends, and starts the 21 days (RESPONSE_DAYS)
 *   pnpm disclosure remind <round> [--send]                 day 14 (REMINDER_DAY), only MPs who haven't answered
 *   ... invite or remind with --only <slug>                 just that MP
 *   ... invite --send --skip-missing                        send although some MPs have no address
 *   pnpm disclosure status <round>                          every MP's status and remainder
 *   pnpm disclosure reply-template <round> <slug>           JSON to fill in from an emailed reply
 *   pnpm disclosure block <round> <slug>                    the MP's answer block (ADR-020), blank
 *   pnpm disclosure parse <round> <slug> <file>             reads a block from a .txt or .eml file and
 *                                       prints the answer it would publish, or the refusal it would
 *                                       send. Changes nothing (to run the bot itself, use receive)
 *   pnpm disclosure enter <file> --sender-check passed      or --sender-check confirmed
 *                                       publishes it, then emails the office what was entered
 *                                       (numbered choices from the email, like "2", are accepted)
 *   pnpm disclosure withdraw <round> <slug> --reason third_party_privacy|safety|legal [--note "..."]
 *                                       the site takes the current answer down (ADR-010); the
 *                                       reason category and note are shown publicly
 *   pnpm disclosure answer-file <round> <slug>              local tests: writes the MP's blank block to
 *                                       data/disclosure/test-answers/ to fill in
 *   pnpm disclosure receive <file.txt or file.eml>          runs the answer bot on one email, in test
 *                                       mode: only <slug>@mailpit.test may answer, and replies go
 *                                       only to @mailpit.test (to Mailpit; printed with other providers).
 *                                       A .txt file is a filled block, sent as from the MP's testing address
 *   ... receive <file.txt> --from <address> [--dmarc pass|fail]   from any address, with the sender
 *                                       checked as live; the reply goes to Mailpit, never the address
 *   pnpm disclosure messages [--since 2d]                   recent emails to the bot and their outcomes
 *   pnpm disclosure draft-block <round> <slug> <answer.json>  a filled block from admin's notes, for an
 *                                       office that answered in plain words to check and send
 *   pnpm disclosure sync-senders                            allowed senders from the MPs' official
 *                                       addresses (run after import-emails)
 *   pnpm disclosure delegate add <slug> <address>           admin adds a staff address; offices
 *   pnpm disclosure delegate remove <slug> <address>        normally do this by email (ADR-003)
 *   pnpm disclosure release <round> <slug> [--was-sent]   after a run stopped mid-send
 *   pnpm disclosure reset-test <round>                      local test rounds only: unsend, to send again
 *   pnpm disclosure clear-test <round>                      local test rounds only: delete its answers and drafts
 *
 * <round> is the start of a round id, as `pnpm disclosure` lists them.
 * Sending needs SITE_URL, DISCLOSURE_FROM, DISCLOSURE_CONTACT (DISCLOSURE_SENDER_NAME is optional) and the
 * provider settings in scripts/lib/mailer.ts, in .env.local. Nothing is sent without --send
 * or --test-to. --send stops at EMAIL_DAILY_CAP for the day (NZ time); run the same command
 * the next day to carry on. Nobody is emailed twice.
 *
 * Questions start with the 55th Parliament's first full quarter (ADR-004). A round for an
 * earlier quarter is a test round: prepare makes one only with --test-round, and it can only
 * be sent to Mailpit on a local database.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { ExpenseGroup, ExpenseSource } from "../../src/lib/data/expense-columns";
import { formatDollars, formatPeriod } from "../../src/lib/format";
import { FIRST_ROUND, quarterKey } from "../../src/lib/data/public-model";
import { RESPONSE_DAYS } from "../../src/lib/data/response-window";
import { createScriptClient, runScript } from "../lib/db";
import { dailyCap, providerName, sendMail, startOfNzDay } from "../../src/lib/mailer";
import { decodeCsv, planEmails, readContacts, type Identity, type Mp } from "./email-import";
import {
  answerConfirmationEmail,
  invitationEmail,
  reminderEmail,
  type Block,
  type EnteredAnswer,
  type Sender,
} from "./emails";
import { fromNumbers } from "./reply-numbers";
import { recipientFor, testAddress } from "./recipients";
import type { Adjustment } from "../../src/lib/validation/questions";
import { PART_KEYS, VIP_PART } from "../../src/lib/validation/answer";
import type { BlockSpec } from "../../src/lib/answer-block/fields";
import {
  emailGuide,
  guideText,
  renderActionBlock,
  renderBlock,
} from "../../src/lib/answer-block/render";
import { findBlock, parseBlock, readHeader } from "../../src/lib/answer-block/parse";
import { refusalText } from "../../src/lib/answer-block/refusal";
import { emailText } from "../../src/lib/answer-block/email";
import { handleInbound } from "../../src/lib/bot/handle";
import { botDeps } from "../../src/lib/bot/deps";
import { botMode } from "../../src/lib/bot/mode";
import { answerSchema } from "../../src/lib/validation/answer";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    source: { type: "string" },
    period: { type: "string" },
    send: { type: "boolean", default: false },
    "test-to": { type: "string" },
    "sender-check": { type: "string" },
    reason: { type: "string" },
    note: { type: "string" },
    since: { type: "string" },
    "was-sent": { type: "boolean", default: false },
    "test-round": { type: "boolean", default: false },
    only: { type: "string" },
    "skip-missing": { type: "boolean", default: false },
    commit: { type: "boolean", default: false },
    from: { type: "string" },
    dmarc: { type: "string" },
  },
});

const db = createScriptClient();
const OUT = "data/disclosure";

function isTestRound(r: { period_start: string }) {
  return r.period_start < FIRST_ROUND;
}

/** With --only <slug>, just that MP's invitation. */
function onlyOne<T extends { slug: string }>(invites: T[]): T[] {
  if (!opts.only) return invites;
  const hit = invites.filter((i) => i.slug === opts.only);
  if (!hit.length) throw new Error(`${opts.only} isn't invited in this round`);
  return hit;
}

function isLocalDb() {
  const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://invalid").hostname;
  return host === "127.0.0.1" || host === "localhost";
}

/** Test rounds only ever send to Mailpit, against the local database. */
function checkCanSend(r: Round) {
  if (r.source === "executive") {
    throw new Error(
      "Executive rounds aren't sent in v1 (ADR-016): ministers aren't asked about DIA figures.",
    );
  }
  if (!isTestRound(r)) return;
  if (providerName() !== "mailpit" || !isLocalDb()) {
    throw new Error(
      `${formatPeriod(r.period_start, r.period_end)} is a test round (before ${formatPeriod(FIRST_ROUND, "2027-03-31")}). ` +
        "It can only be sent with EMAIL_PROVIDER=mailpit on the local database.",
    );
  }
}

type Round = {
  id: string;
  source: ExpenseSource;
  period_start: string;
  period_end: string;
  release_id: string;
  invited_at: string | null;
  deadline_at: string | null;
  reminded_at: string | null;
  /** The questions the round is asked in (ADR-020): 1 the web form's, 2 the answer email's. */
  question_set: 1 | 2;
};

async function rounds(): Promise<Round[]> {
  const { data, error } = await db
    .from("disclosure_rounds")
    .select(
      "id, source, period_start, period_end, release_id, invited_at, deadline_at, reminded_at, question_set",
    )
    .order("period_start", { ascending: false })
    .order("source");
  if (error) throw error;
  return data as Round[];
}

async function round(prefix: string | undefined): Promise<Round> {
  if (!prefix) throw new Error("Give a round id (see pnpm disclosure)");
  const hits = (await rounds()).filter((r) => r.id.startsWith(prefix));
  if (hits.length !== 1) throw new Error(`${prefix} matches ${hits.length} rounds`);
  return hits[0]!;
}

const label = (r: Round) =>
  `${r.id.slice(0, 8)}  ${r.source.padEnd(10)}  ${formatPeriod(r.period_start, r.period_end)}` +
  (isTestRound(r) ? "  (test)" : "");

async function list() {
  const all = await rounds();
  if (!all.length) return console.log("No rounds yet. Start one with pnpm disclosure prepare.");
  const { data: statuses, error } = await db.from("invitation_status").select("round_id, status");
  if (error) throw error;
  for (const r of all) {
    const counts = new Map<string, number>();
    for (const s of statuses.filter((s) => s.round_id === r.id)) {
      counts.set(s.status, (counts.get(s.status) ?? 0) + 1);
    }
    const state = r.invited_at
      ? `sent ${r.invited_at.slice(0, 10)}, deadline ${r.deadline_at!.slice(0, 10)}`
      : "prepared, not sent";
    console.log(`${label(r)}  ${state}`);
    if (counts.size) {
      console.log(`          ${[...counts].map(([k, v]) => `${k} ${v}`).join(", ")}`);
    }
  }
}

async function prepare() {
  const source = opts.source as ExpenseSource | undefined;
  if (source === "executive") {
    throw new Error(
      "Ministers aren't invited to explain their DIA figures in v1 (ADR-016, 10 December 2026). " +
        "Their pages show those figures as not asked. Anyone who was a minister at any time in " +
        "a quarter isn't asked about that quarter's Parliament figures either.",
    );
  }
  if (source !== "parliament") {
    throw new Error("prepare needs --source parliament");
  }
  if (opts.period && !/^\d{4}-\d{2}-\d{2}$/.test(opts.period)) {
    throw new Error("--period is the quarter's first day, YYYY-MM-DD");
  }
  const { data: published, error } = await db
    .from("releases")
    .select("id, period_start, period_end, version")
    .eq("source", source)
    .not("published_at", "is", null)
    .order("period_start", { ascending: false })
    .order("version", { ascending: false });
  if (error) throw error;
  // Without --period: the latest published release.
  const release = opts.period
    ? published.find((r) => r.period_start === opts.period)
    : published[0];
  if (!release) {
    const starts = [...new Set(published.map((r) => r.period_start))].slice(0, 8);
    throw new Error(
      `No published ${source} release${opts.period ? ` starts on ${opts.period}` : ""}. ` +
        (starts.length
          ? `Published ones start on: ${starts.join(", ")}.`
          : "None are published yet: see pnpm releases."),
    );
  }
  if (isTestRound(release) && !opts["test-round"]) {
    throw new Error(
      `${formatPeriod(release.period_start, release.period_end)} is before the first round ` +
        `(${formatPeriod(FIRST_ROUND, "2027-03-31")}, the 55th Parliament's first full quarter). ` +
        "To try the process locally with this quarter, add --test-round.",
    );
  }
  console.log(
    `Using ${formatPeriod(release.period_start, release.period_end)}, version ${release.version}` +
      `${isTestRound(release) ? " (test round: sends only to Mailpit locally)" : ""}.`,
  );

  // A release with no figures above zero can't make a round: stop and say so, rather than
  // inviting nobody and blaming ministers.
  const { count: withFigures, error: fErr } = await db
    .from("expense_lines")
    .select("id", { count: "exact", head: true })
    .eq("release_id", release.id)
    .gt("amount_cents", 0);
  if (fErr) throw fErr;
  if (!withFigures) {
    throw new Error(
      `${formatPeriod(release.period_start, release.period_end)} version ${release.version} has ` +
        "no figures above zero saved, so nobody can be asked. Check the release with " +
        "`pnpm releases` and re-import its file if it's empty.",
    );
  }

  const { data: existing } = await db
    .from("disclosure_rounds")
    .select("id, release_id, invited_at")
    .eq("source", source)
    .eq("period_start", release.period_start)
    .eq("period_end", release.period_end)
    .maybeSingle();
  let id = existing?.id as string | undefined;
  // A round made earlier for this quarter may point at an older version of the release.
  // Until it's sent, move it to the version being used now.
  if (id && existing?.invited_at && existing.release_id === release.id) {
    throw new Error(
      `Round ${id.slice(0, 8)} for this quarter is already sent, so its questions can't change. ` +
        (isTestRound(release)
          ? `To send it again, run: pnpm disclosure reset-test ${id.slice(0, 8)}, then invite it. ` +
            "Its invitations are already made, so prepare isn't needed."
          : "Send to anyone not yet sent with: pnpm disclosure invite " + id.slice(0, 8)),
    );
  }
  if (id && existing?.release_id !== release.id) {
    if (existing?.invited_at) {
      throw new Error(
        `Round ${id.slice(0, 8)} for this quarter was sent using another version of the release; ` +
          "its questions can't change.",
      );
    }
    const { error: mvErr } = await db
      .from("disclosure_rounds")
      .update({ release_id: release.id })
      .eq("id", id);
    if (mvErr) throw mvErr;
    console.log(`Round ${id.slice(0, 8)} now uses version ${release.version}.`);
  }
  if (!id) {
    const { data, error: insErr } = await db
      .from("disclosure_rounds")
      .insert({
        source,
        period_start: release.period_start,
        period_end: release.period_end,
        release_id: release.id,
      })
      .select("id")
      .single();
    if (insErr) throw insErr;
    id = data.id as string;
  }
  const { error: prepErr } = await db.rpc("prepare_round", { target_round: id });
  if (prepErr) throw prepErr;

  const invites = await invitationsFor(id);
  const outliers = invites.flatMap((i) => i.blocks.filter((b) => b.outlier).map(() => i.slug));
  const noEmail = invites.filter((i) => !i.email);
  console.log(
    `Round ${id.slice(0, 8)}: ${invites.length} MPs invited, ${outliers.length} figures flagged by the comparison rule (shown on the compare page; offices aren't asked about them).`,
  );
  if (noEmail.length) {
    console.log(`${noEmail.length} have no official address yet (pnpm disclosure emails).`);
  }
  // Ministers are left out using DIA's figures for the quarter. DIA can publish later than
  // Parliament, so say so when its release isn't loaded yet.
  const { count: dia, error: diaErr } = await db
    .from("releases")
    .select("id", { count: "exact", head: true })
    .eq("source", "executive")
    .not("published_at", "is", null)
    .lte("period_start", release.period_end)
    .gte("period_end", release.period_start);
  if (diaErr) throw diaErr;
  if (!dia) {
    console.log(
      "Warning: no published DIA release covers this quarter, so ministers can't be left out. " +
        "Load and publish DIA's release first (pnpm ingest, pnpm releases), then run prepare again " +
        "before sending: invitations already made stay, so delete the round if it included ministers.",
    );
  }
  await reportNotAsked(release.id, source, invites, {
    start: release.period_start,
    end: release.period_end,
  });
  console.log(`Next: pnpm disclosure invite ${id.slice(0, 8)}`);
}

/**
 * MPs with spending in the release who weren't invited, and why. Only sitting MPs are asked
 * (ADR-004), so MPs who have left are expected here. A flagged term, or a sitting MP with no
 * open term, needs checking before the round is sent.
 */
/** MPs with a DIA figure that isn't nil in a published DIA release overlapping the period. */
async function ministersDuring(mpIds: string[], period: { start: string; end: string }) {
  const found = new Set<string>();
  for (let i = 0; i < mpIds.length; i += 100) {
    const { data, error } = await db
      .from("expense_lines")
      .select("mp_id, releases!inner(source, period_start, period_end, published_at)")
      .in("mp_id", mpIds.slice(i, i + 100))
      .neq("amount_cents", 0)
      .eq("releases.source", "executive")
      .not("releases.published_at", "is", null)
      .lte("releases.period_start", period.end)
      .gte("releases.period_end", period.start);
    if (error) throw error;
    for (const l of data ?? []) found.add(l.mp_id as string);
  }
  return found;
}

async function reportNotAsked(
  releaseId: string,
  source: ExpenseSource,
  invites: Invite[],
  period: { start: string; end: string },
) {
  const { data: totals, error } = await db
    .from("expense_group_totals")
    .select("mp_id, comparison_group, amount_cents")
    .eq("release_id", releaseId)
    .gt("amount_cents", 0)
    .neq("comparison_group", "total");
  if (error) throw error;
  const invited = new Set(invites.map((i) => i.mpId));
  const spent = new Set(totals.map((t) => t.mp_id as string));

  // Sitting MPs who weren't invited, each with the reason: a minister during the quarter
  // (ADR-016), not in Parliament yet (elected later), or in Parliament with no figure above
  // zero in the groups offices are asked about.
  const { data: sitting, error: sErr } = await db
    .from("mp_terms")
    .select("mp_id")
    .is("ended_on", null)
    .in("status", ["sworn_in", "elected"]);
  if (sErr) throw sErr;
  const sittingIds = [...new Set(sitting.map((t) => t.mp_id as string))];
  const ministers = await ministersDuring([...new Set([...sittingIds, ...spent])], period);
  const notInvited = sittingIds.filter((m) => !invited.has(m));
  if (notInvited.length) {
    const [{ data: who, error: wErr }, { data: during, error: dErr }] = await Promise.all([
      db.from("mps").select("id, slug").in("id", notInvited),
      db
        .from("mp_terms")
        .select("mp_id")
        .in("mp_id", notInvited)
        .lte("started_on", period.end)
        .or(`ended_on.is.null,ended_on.gte.${period.start}`),
    ]);
    if (wErr) throw wErr;
    if (dErr) throw dErr;
    const served = new Set((during ?? []).map((t) => t.mp_id as string));
    const reasons = new Map<string, string[]>();
    for (const m of who ?? []) {
      const why = ministers.has(m.id as string)
        ? "a minister during the quarter (not asked about it, ADR-016)"
        : !served.has(m.id as string)
          ? "not in Parliament during the quarter (elected later)"
          : spent.has(m.id as string)
            ? "only figures offices aren't asked about"
            : "no figures above zero in this release";
      reasons.set(why, [...(reasons.get(why) ?? []), m.slug as string]);
    }
    console.log(`${notInvited.length} sitting MPs weren't invited:`);
    for (const [why, slugs] of [...reasons].sort((a, b) => b[1].length - a[1].length)) {
      console.log(`  ${slugs.length} ${why}: ${slugs.sort().join(", ")}`);
    }
    const odd = reasons.get("no figures above zero in this release")?.length ?? 0;
    if (odd > 10) {
      console.log(
        `  ${odd} MPs who sat in the quarter have no figures in this release, which is unusual. ` +
          "Check the release with `pnpm releases` before sending.",
      );
    }
  }
  const missing = [...spent].filter((m) => !invited.has(m) && !sittingIds.includes(m));
  if (!missing.length) return;
  const [{ data: mps, error: mErr }, { data: terms, error: tErr }] = await Promise.all([
    db.from("mps").select("id, slug").in("id", missing),
    db
      .from("mp_terms")
      .select("mp_id, parliament_no, status, ended_on, reason_for_leaving, started_on")
      .in("mp_id", missing)
      .order("started_on", { ascending: false }),
  ]);
  if (mErr) throw mErr;
  if (tErr) throw tErr;
  const minister = ministers;
  const groups = new Map<string, string[]>();
  for (const m of mps) {
    const latest = terms.find((t) => t.mp_id === m.id);
    const why = minister.has(m.id as string)
      ? "a minister during the quarter (not asked about it, ADR-016)"
      : !latest
        ? "no term on record"
        : latest.status === "flagged"
          ? `term flagged for checking (${latest.parliament_no}th Parliament)`
          : latest.status === "ended"
            ? `left Parliament${latest.reason_for_leaving ? ` (${String(latest.reason_for_leaving).toLowerCase()})` : ""}`
            : "no open term";
    groups.set(why, [...(groups.get(why) ?? []), m.slug as string]);
  }
  console.log(`${missing.length} MPs with spending in this release weren't asked:`);
  for (const [why, slugs] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${slugs.length} ${why}: ${slugs.sort().join(", ")}`);
  }
  if (
    [...groups.keys()].some((k) => !k.startsWith("left Parliament") && !k.startsWith("a minister"))
  ) {
    console.log(
      "  Check any that aren't 'left Parliament' (pnpm review), then run prepare again. It only adds what's missing.",
    );
  }
}

type Invite = {
  id: string;
  mpId: string;
  slug: string;
  name: string;
  email: string | null;
  sentAt: string | null;
  sentTo: string | null;
  attemptedAt: string | null;
  remindedAt: string | null;
  remindAttemptedAt: string | null;
  blocks: Block[];
  adjustments: Adjustment[];
};

async function invitationsFor(roundId: string): Promise<Invite[]> {
  const { data, error } = await db
    .from("invitations")
    .select(
      "id, mp_id, sent_at, sent_to, send_attempted_at, reminded_at, remind_attempted_at, revoked_at, mps(slug, full_name, official_email), disclosure_blocks(comparison_group, official_cents, outlier, outlier_rule, disclosure_block_parts(part, official_cents, vip_cents))",
    )
    .eq("round_id", roundId)
    .is("revoked_at", null);
  if (error) throw error;
  // Figures below zero (refunds or adjustments) aren't asked about, but the email says so.
  const { data: adj, error: aErr } = await db
    .from("invitation_adjustments")
    .select("invitation_id, comparison_group, official_cents")
    .in(
      "invitation_id",
      (data ?? []).map((r) => r.id as string),
    );
  if (aErr) throw aErr;
  const adjustments = (adj ?? []) as {
    invitation_id: string;
    comparison_group: ExpenseGroup;
    official_cents: number;
  }[];
  const order: ExpenseGroup[] = [
    "travel",
    "accommodation_wellington",
    "accommodation_other",
    "reported_separately",
  ];
  type Row = {
    id: string;
    mp_id: string;
    sent_at: string | null;
    sent_to: string | null;
    send_attempted_at: string | null;
    reminded_at: string | null;
    remind_attempted_at: string | null;
    mps: { slug: string; full_name: string; official_email: string | null };
    disclosure_blocks: {
      comparison_group: ExpenseGroup;
      official_cents: number;
      outlier: boolean;
      outlier_rule: string | null;
      disclosure_block_parts: {
        part: "domestic" | "international" | "vip";
        official_cents: number;
        vip_cents: number;
      }[];
    }[];
  };
  return (data as unknown as Row[])
    .map((r) => ({
      id: r.id,
      mpId: r.mp_id,
      slug: r.mps.slug,
      name: r.mps.full_name,
      email: r.mps.official_email,
      sentAt: r.sent_at,
      sentTo: r.sent_to,
      attemptedAt: r.send_attempted_at,
      remindedAt: r.reminded_at,
      remindAttemptedAt: r.remind_attempted_at,
      adjustments: adjustments
        .filter((a) => a.invitation_id === r.id)
        .map((a) => ({ group: a.comparison_group, officialCents: Number(a.official_cents) })),
      blocks: r.disclosure_blocks
        .map((b) => ({
          group: b.comparison_group,
          officialCents: Number(b.official_cents),
          outlier: b.outlier,
          outlierRule: b.outlier_rule,
          ...(b.disclosure_block_parts?.length
            ? {
                parts: [...b.disclosure_block_parts]
                  .sort((x, y) => PART_KEYS.indexOf(x.part) - PART_KEYS.indexOf(y.part))
                  .map((p) => ({
                    part: p.part,
                    officialCents: Number(p.official_cents),
                    vipCents: Number(p.vip_cents),
                  })),
              }
            : {}),
        }))
        .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group)),
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

async function emails() {
  const { data, error } = await db
    .from("mps")
    .select("slug, full_name, official_email, invitations!inner(id)")
    .is("official_email", null);
  if (error) throw error;
  if (!data.length) return console.log("Every invited MP has an official address.");
  for (const m of data) console.log(`${m.slug.padEnd(30)} ${m.full_name}`);
  console.log("\nAdd each with: pnpm disclosure set-email <slug> <address>");
}

async function setEmail() {
  const [, slug, address] = positionals;
  if (!slug || !address) throw new Error("set-email needs <slug> <address>");
  if (!/^[^@\s]+@parliament\.govt\.nz$/i.test(address)) {
    throw new Error("An MP's official address ends in @parliament.govt.nz");
  }
  const { data, error } = await db
    .from("mps")
    .update({ official_email: address.toLowerCase() })
    .eq("slug", slug)
    .select("slug");
  if (error) throw error;
  if (!data.length) throw new Error(`No MP ${slug}`);
  console.log(`${slug}: ${address.toLowerCase()}`);
}

/** Every row of a table, past PostgREST's 1,000-row page. */
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/**
 * Fills in blank official addresses from Parliament's "Member contact details" CSV. Matches
 * names the way the expense import does; never replaces an address that's already set, and
 * never guesses one. Without --commit it only shows what it would do.
 */
async function importEmails() {
  const [, given] = positionals;
  const file = given ?? "data/emails";
  const files = (await stat(file)).isDirectory()
    ? (await readdir(file))
        .filter((f) => /\.csv$/i.test(f))
        .sort()
        .map((f) => join(file, f))
    : [file];
  if (!files.length) throw new Error(`No .csv files in ${file}`);
  const contacts = (
    await Promise.all(files.map(async (f) => readContacts(decodeCsv(await readFile(f)))))
  ).flat();
  const [names, mpRows, terms] = await Promise.all([
    allRows<{ mp_id: string; value: string }>((a, b) =>
      db.from("mp_identifiers").select("mp_id, value").eq("kind", "name").order("id").range(a, b),
    ),
    allRows<{ id: string; slug: string; official_email: string | null }>((a, b) =>
      db.from("mps").select("id, slug, official_email").order("slug").range(a, b),
    ),
    allRows<{ mp_id: string }>((a, b) =>
      db
        .from("mp_terms")
        .select("mp_id")
        .is("ended_on", null)
        .in("status", ["sworn_in", "elected"])
        .order("mp_id")
        .range(a, b),
    ),
  ]);
  const sitting = new Set(terms.map((t) => t.mp_id));
  const identities: Identity[] = [...names.map((n) => ({ mpId: n.mp_id, value: n.value }))];
  const { data: fullNames, error: fnErr } = await db.from("mps").select("id, full_name");
  if (fnErr) throw fnErr;
  // The record's own name too, also as "Surname, Given" (the CSV's order), for MPs whose
  // names haven't appeared in a release yet.
  for (const m of fullNames ?? []) {
    const full = String(m.full_name).trim();
    identities.push({ mpId: m.id as string, value: full });
    const at = full.lastIndexOf(" ");
    if (at > 0)
      identities.push({
        mpId: m.id as string,
        value: `${full.slice(at + 1)}, ${full.slice(0, at)}`,
      });
  }
  const mps: Mp[] = mpRows.map((m) => ({
    id: m.id,
    slug: m.slug,
    email: m.official_email,
    sitting: sitting.has(m.id),
  }));
  const plan = planEmails(contacts, identities, mps);

  const show = (title: string, items: string[]) => {
    if (!items.length) return;
    console.log(`\n${title} (${items.length}):`);
    for (const i of items) console.log(`  ${i}`);
  };
  console.log(`${contacts.length} rows in ${files.join(", ")}.`);
  show(
    opts.commit ? "Address saved" : "Would save (blank now)",
    plan.set.map((s) => `${s.slug.padEnd(30)} ${s.email}`),
  );
  show(
    "Different from the address already saved, left as is: check, then set-email if the file is right",
    plan.differs.map((d) => `${d.slug.padEnd(30)} saved ${d.current}, file ${d.file}`),
  );
  show(
    "Names not matched to one MP: add these by hand with set-email",
    plan.unmatched.map((u) => `${u.name} (${u.why})`),
  );
  show(
    "Not an @parliament.govt.nz address, skipped",
    plan.badAddress.map((b) => `${b.name}: ${b.email || "blank"}`),
  );
  show(
    "Not sitting now (left Parliament), skipped",
    plan.notSitting.map((n) => n.slug),
  );
  if (plan.same.length) console.log(`\n${plan.same.length} already have this address.`);
  show("Sitting MPs still with no address after this: add with set-email", plan.stillMissing);

  if (!opts.commit) {
    console.log("\nDry run: nothing saved. Run again with --commit to save the addresses above.");
    return;
  }
  for (const s of plan.set) {
    const { error } = await db
      .from("mps")
      .update({ official_email: s.email })
      .eq("slug", s.slug)
      .is("official_email", null);
    if (error) throw error;
  }
  console.log(`\n${plan.set.length} saved.`);
}

function sender(): Sender & { from: string } {
  const siteUrl = process.env.SITE_URL?.replace(/\/$/, "");
  const from = process.env.DISCLOSURE_FROM;
  const contact = process.env.DISCLOSURE_CONTACT;
  // Optional: blank writes the emails as "the Paid By You team".
  const name = process.env.DISCLOSURE_SENDER_NAME ?? "";
  if (!siteUrl || !from || !contact) {
    throw new Error("Set SITE_URL, DISCLOSURE_FROM and DISCLOSURE_CONTACT in .env.local");
  }
  return { siteUrl, from, contact, name };
}

/** Emails the scripts have sent (or started sending) today, NZ time, against the daily cap. */
async function sentToday(): Promise<number> {
  const since = startOfNzDay();
  const [a, b] = await Promise.all([
    db
      .from("invitations")
      .select("id", { count: "exact", head: true })
      .gte("send_attempted_at", since),
    db
      .from("invitations")
      .select("id", { count: "exact", head: true })
      .gte("remind_attempted_at", since),
  ]);
  if (a.error) throw a.error;
  if (b.error) throw b.error;
  return (a.count ?? 0) + (b.count ?? 0);
}

const newToken = () => randomBytes(32).toString("base64url");
const hash = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** The MP's own sign-in: an auth user for the official address, and their office row. */
async function ensureMpOffice(mpId: string, email: string) {
  const { data: rows, error } = await db
    .from("office_members")
    .select("user_id")
    .eq("mp_id", mpId)
    .eq("role", "mp")
    .is("revoked_at", null);
  if (error) throw error;
  if (rows.length) return;
  const userId = await ensureUser(email);
  const { error: insErr } = await db
    .from("office_members")
    .insert({ user_id: userId, mp_id: mpId, role: "mp", email });
  if (insErr) throw insErr;
}

async function ensureUser(email: string): Promise<string> {
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (!error) return data.user.id;
  // Already registered: find them.
  for (let page = 1; page < 50; page++) {
    const { data: list, error: listErr } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (listErr) throw listErr;
    const hit = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (list.users.length < 200) break;
  }
  throw error;
}

async function invite() {
  const r = await round(positionals[1]);
  const invites = onlyOne(await invitationsFor(r.id));
  const pending = invites.filter((i) => !i.sentAt);
  // Test rounds use a made-up <slug>@mailpit.test for every MP, never the real address.
  // Local tests of a real quarter make one up only for MPs without an address.
  for (const i of pending) {
    i.email = recipientFor({
      slug: i.slug,
      officialEmail: i.email,
      testRound: isTestRound(r),
      mailpit: providerName() === "mailpit",
    });
  }
  const noEmail = pending.filter((i) => !i.email);
  const ready = pending.filter((i) => i.email);
  const s = opts.send || opts["test-to"] ? sender() : null;
  const deadline = r.deadline_at ? new Date(r.deadline_at) : deadlineFrom(new Date());
  const { count: previousRounds } = await db
    .from("disclosure_rounds")
    .select("id", { count: "exact", head: true })
    .not("invited_at", "is", null)
    .gte("period_start", FIRST_ROUND)
    .lt("period_start", r.period_start);
  const firstOfTerm = (previousRounds ?? 0) === 0;
  const render = (i: Invite, link: string) =>
    invitationEmail(
      {
        mpName: i.name,
        source: r.source,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        deadline,
        link,
        blocks: i.blocks,
        adjustments: i.adjustments,
        firstOfTerm,
      },
      s ?? { name: "(your name)", contact: "(contact address)", siteUrl: "(site)" },
    );

  console.log(
    `${label(r)}: ${ready.length} to send, ${noEmail.length} without an address, ${invites.length - pending.length} already sent.`,
  );
  for (const i of noEmail) console.log(`  no address: ${i.slug}`);
  if (!ready.length) return;

  const preview = render(ready[0]!, `${s?.siteUrl ?? "(site)"}/respond/(link token)`);
  await mkdir(OUT, { recursive: true });
  const previewFile = `${OUT}/${r.id.slice(0, 8)}-invitation-preview.txt`;
  await writeFile(previewFile, `Subject: ${preview.subject}\n\n${preview.text}\n`);
  await writeFile(previewFile.replace(/\.txt$/, ".html"), preview.html);
  console.log(`Preview for ${ready[0]!.slug}: ${previewFile} (and .html)`);

  if (opts["test-to"]) {
    await sendMail({
      from: s!.from,
      to: opts["test-to"],
      replyTo: s!.contact,
      subject: `[Test] ${preview.subject}`,
      text: preview.text,
      html: preview.html,
    });
    console.log(`Sent one test email to ${opts["test-to"]}. Nothing was marked as sent.`);
    return;
  }
  if (!opts.send) {
    console.log("Dry run. Check the preview, then add --send.");
    return;
  }
  checkCanSend(r);
  // The RESPONSE_DAYS start at the first send, so an MP added later gets less time.
  if (noEmail.length && !opts["skip-missing"]) {
    throw new Error(
      `${noEmail.length} invited MPs have no official address, so nothing was sent. ` +
        "Add them with pnpm disclosure set-email <slug> <address>. To send to the rest anyway " +
        `(anyone added later gets less of the ${RESPONSE_DAYS} days), add --skip-missing.`,
    );
  }

  if (!r.invited_at) {
    const { error } = await db
      .from("disclosure_rounds")
      .update({ invited_at: new Date().toISOString() })
      .eq("id", r.id);
    if (error) throw error;
  }
  const { data: fresh } = await db
    .from("disclosure_rounds")
    .select("deadline_at")
    .eq("id", r.id)
    .single();
  const realDeadline = new Date(fresh!.deadline_at as string);

  const stuck = invites.filter((i) => !i.sentAt && i.attemptedAt);
  if (stuck.length) {
    console.log(
      `${stuck.length} started sending in an earlier run but weren't confirmed. Check the ${providerName()} log, then release each with: pnpm disclosure release ${r.id.slice(0, 8)} <slug>`,
    );
    for (const i of stuck) console.log(`  unconfirmed: ${i.slug}`);
  }
  let room = dailyCap() - (await sentToday());
  let sent = 0;
  for (const i of ready.filter((x) => !x.attemptedAt)) {
    if (room <= 0) {
      console.log(
        `Daily cap reached (${dailyCap()}). Run the same command tomorrow to send the rest.`,
      );
      break;
    }
    // Gives the address a sign-in for the answer form (a made-up Mailpit one in local tests).
    await ensureMpOffice(i.mpId, i.email!);
    const token = newToken();
    // Claim the row first, so a second run can't email the same MP.
    const { data: claimed, error } = await db
      .from("invitations")
      .update({ token_hash: hash(token), send_attempted_at: new Date().toISOString() })
      .eq("id", i.id)
      .is("sent_at", null)
      .is("send_attempted_at", null)
      .select("id");
    if (error) throw error;
    if (!claimed.length) continue;
    room--;
    const msg = invitationEmail(
      {
        mpName: i.name,
        source: r.source,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        deadline: realDeadline,
        link: `${s!.siteUrl}/respond/${token}`,
        blocks: i.blocks,
        adjustments: i.adjustments,
        firstOfTerm,
      },
      s!,
    );
    let result;
    try {
      result = await sendMail({ from: s!.from, to: i.email!, replyTo: s!.contact, ...msg });
    } catch (err) {
      // Definitely not sent: release the claim so the next run retries.
      await db.from("invitations").update({ send_attempted_at: null }).eq("id", i.id);
      throw err;
    }
    const { error: markErr } = await db
      .from("invitations")
      .update({ sent_at: new Date().toISOString(), sent_to: i.email, message_id: result.id })
      .eq("id", i.id);
    if (markErr) throw markErr;
    sent++;
    console.log(`  sent: ${i.slug}`);
    await new Promise((res) => setTimeout(res, 600)); // stay under providers' per-second limits
  }
  const left = ready.filter((x) => !x.attemptedAt).length - sent;
  console.log(
    `${sent} sent${left > 0 ? `, ${left} still to send` : ""}. Deadline: ${realDeadline.toISOString().slice(0, 10)}.`,
  );
}

/** Matches the database: the end of day RESPONSE_DAYS after sending, NZ time (approximate, for previews). */
function deadlineFrom(d: Date): Date {
  return new Date(d.getTime() + RESPONSE_DAYS * 24 * 3600 * 1000);
}

async function remind() {
  const r = await round(positionals[1]);
  if (!r.invited_at) throw new Error("This round hasn't been sent yet");
  const { data: statuses, error } = await db
    .from("invitation_status")
    .select("invitation_id, status")
    .eq("round_id", r.id);
  if (error) throw error;
  const waiting = new Set(
    statuses.filter((s) => s.status === "invited").map((s) => s.invitation_id),
  );
  const answered = statuses.filter((s) => s.status.startsWith("answered")).length;
  const invites = onlyOne(await invitationsFor(r.id)).filter(
    (i) => waiting.has(i.id) && !i.remindedAt && i.sentTo,
  );
  console.log(`${label(r)}: ${invites.length} to remind, ${answered} answered so far.`);
  if (!invites.length) return;
  if (!opts.send) {
    const preview = reminderEmail(
      {
        mpName: invites[0]!.name,
        source: r.source,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        deadline: new Date(r.deadline_at!),
        link: "(their link)",
        blocks: invites[0]!.blocks,
        firstOfTerm: false,
        answeredSoFar: answered,
      },
      { name: "(your name)", contact: "(contact address)", siteUrl: "(site)" },
    );
    await mkdir(OUT, { recursive: true });
    const file = `${OUT}/${r.id.slice(0, 8)}-reminder-preview.txt`;
    await writeFile(file, `Subject: ${preview.subject}\n\n${preview.text}\n`);
    console.log(`Dry run. Preview: ${file}. Add --send to send.`);
    return;
  }
  checkCanSend(r);
  const s = sender();
  let room = dailyCap() - (await sentToday());
  let sent = 0;
  for (const i of invites.filter((x) => !x.remindAttemptedAt)) {
    if (room <= 0) {
      console.log(
        `Daily cap reached (${dailyCap()}). Run the same command tomorrow to send the rest.`,
      );
      break;
    }
    // Reminders get a fresh link token, claimed with the row so nobody is reminded twice.
    const token = newToken();
    const { data: claimed, error: claimErr } = await db
      .from("invitations")
      .update({ token_hash: hash(token), remind_attempted_at: new Date().toISOString() })
      .eq("id", i.id)
      .is("remind_attempted_at", null)
      .select("id");
    if (claimErr) throw claimErr;
    if (!claimed.length) continue;
    room--;
    const msg = reminderEmail(
      {
        mpName: i.name,
        source: r.source,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        deadline: new Date(r.deadline_at!),
        link: `${s.siteUrl}/respond/${token}`,
        blocks: i.blocks,
        firstOfTerm: false,
        answeredSoFar: answered,
      },
      s,
    );
    let result;
    try {
      // A test round sent before the made-up addresses may have a real one saved: never use it.
      const to = isTestRound(r) ? testAddress(i.slug) : i.sentTo!;
      result = await sendMail({ from: s.from, to, replyTo: s.contact, ...msg });
    } catch (err) {
      await db.from("invitations").update({ remind_attempted_at: null }).eq("id", i.id);
      throw err;
    }
    const { error: markErr } = await db
      .from("invitations")
      .update({ reminded_at: new Date().toISOString(), reminder_message_id: result.id })
      .eq("id", i.id);
    if (markErr) throw markErr;
    sent++;
    console.log(`  reminded: ${i.slug}`);
    await new Promise((res) => setTimeout(res, 600));
  }
  console.log(`${sent} reminded.`);
  if (sent) {
    await db
      .from("disclosure_rounds")
      .update({ reminded_at: new Date().toISOString() })
      .eq("id", r.id);
  }
}

/** After checking the provider's log: mark an unconfirmed send as sent, or free it to retry. */
/**
 * Puts a local test round back to unsent, so it can be prepared and sent again. Old links stop
 * working. Answers already given stay (they're append-only); new ones are later versions.
 */
async function resetTest() {
  const r = await round(positionals[1]);
  if (!isTestRound(r) || !isLocalDb()) {
    throw new Error("reset-test only works on a test round in the local database");
  }
  const { error } = await db
    .from("invitations")
    .update({
      token_hash: null,
      sent_to: null,
      send_attempted_at: null,
      message_id: null,
      sent_at: null,
      remind_attempted_at: null,
      reminder_message_id: null,
      reminded_at: null,
    })
    .eq("round_id", r.id);
  if (error) throw error;
  const { error: rErr } = await db
    .from("disclosure_rounds")
    .update({ invited_at: null })
    .eq("id", r.id);
  if (rErr) throw rErr;
  console.log(
    `${label(r)}: back to unsent. Send it again with: pnpm disclosure invite ${r.id.slice(0, 8)} --send`,
  );
}

/**
 * Deletes a local test round's answers, declines, withdrawals and drafts, so the form starts
 * empty again. Real rounds are refused here and by the database.
 */
async function clearTest() {
  const r = await round(positionals[1]);
  if (!isTestRound(r) || !isLocalDb()) {
    throw new Error("clear-test only works on a test round in the local database");
  }
  const { data, error } = await db.rpc("clear_test_round", { target_round: r.id });
  if (error) throw error;
  const n = data as { answered: number; declined: number; drafts: number };
  console.log(
    `${label(r)}: deleted ${n.answered} answer(s), ${n.declined} decline(s) and ${n.drafts} draft(s).`,
  );
}

async function release() {
  const r = await round(positionals[1]);
  const slug = positionals[2];
  const i = (await invitationsFor(r.id)).find((x) => x.slug === slug);
  if (!i) throw new Error(`${slug} isn't invited in this round`);
  if (i.sentAt || !i.attemptedAt) throw new Error(`${slug} has no unconfirmed send`);
  const wasSent = opts["was-sent"];
  const { error } = await db
    .from("invitations")
    .update(wasSent ? { sent_at: i.attemptedAt, sent_to: i.email } : { send_attempted_at: null })
    .eq("id", i.id);
  if (error) throw error;
  console.log(wasSent ? `${slug}: marked as sent.` : `${slug}: will be sent on the next run.`);
}

async function status() {
  const r = await round(positionals[1]);
  const [{ data: statuses, error }, { data: totals, error: tErr }, invites] = await Promise.all([
    db.from("invitation_status").select("invitation_id, status, version").eq("round_id", r.id),
    db.from("answer_remainder_totals").select("invitation_id, official_cents, not_described_cents"),
    invitationsFor(r.id),
  ]);
  if (error) throw error;
  if (tErr) throw tErr;
  console.log(label(r));
  for (const i of invites) {
    const s = statuses.find((x) => x.invitation_id === i.id);
    const t = totals.find((x) => x.invitation_id === i.id);
    const gap = t
      ? `not described ${formatDollars(Number(t.not_described_cents))} of ${formatDollars(Number(t.official_cents))}`
      : "";
    console.log(`  ${i.slug.padEnd(30)} ${(s?.status ?? "not sent").padEnd(14)} ${gap}`);
  }
}

async function replyTemplate() {
  const r = await round(positionals[1]);
  const slug = positionals[2];
  const i = (await invitationsFor(r.id)).find((x) => x.slug === slug);
  if (!i) throw new Error(`${slug} isn't invited in this round`);
  const blocks: Record<string, unknown> = {};
  for (const b of i.blocks) {
    if (b.group === "reported_separately") continue; // shown, not asked about (ADR-017)
    const line = (part?: string) => ({
      amount_cents: 0,
      purpose: "electorate",
      trips: null,
      nights: null,
      regions: "",
      detail: "",
      ...(b.group === "accommodation_other" ? { arrangement: null } : {}),
      ...(part ? { part } : {}),
    });
    blocks[b.group] = {
      official: formatDollars(b.officialCents),
      ...(b.group === "accommodation_wellington"
        ? { arrangement: null, arrangement_detail: "" }
        : {
            entries: b.parts?.length
              ? b.parts
                  .filter((p) => p.officialCents > 0 && p.part !== VIP_PART)
                  .map((p) => line(p.part))
              : [line()],
            // VIP transport: one description covers the whole amount (no lines).
            ...(b.parts?.some((p) => p.part === VIP_PART && p.officialCents > 0)
              ? { vip_detail: "" }
              : {}),
          }),
      ...(r.source === "executive" && b.group === "travel"
        ? { share_minister: null, share_staff: null, share_spouse: null }
        : {}),
    };
  }
  // Figures below zero: nothing to describe, but the office may say something (optional).
  const refunds = [
    ...i.blocks.flatMap((b) =>
      (b.parts ?? [])
        .filter((p) => p.officialCents < 0)
        .map((p) => ({
          group: b.group,
          part: p.part,
          official: formatDollars(p.officialCents),
          note: "",
        })),
    ),
    ...i.adjustments.map((a) => ({
      group: a.group,
      official: formatDollars(a.officialCents),
      note: "",
    })),
  ];
  const file = `${OUT}/replies/${r.id.slice(0, 8)}-${slug}.json`;
  await mkdir(`${OUT}/replies`, { recursive: true });
  await writeFile(
    file,
    JSON.stringify(
      {
        invitation: i.id,
        mp: slug,
        kind: "answered",
        note: "",
        ...(r.source === "parliament" ? { family_trips: null } : {}),
        blocks,
        ...(refunds.length ? { refunds } : {}),
        _help:
          'kind: answered or declined. purpose: electorate, select_committee, party, parliamentary_other, ministerial (DIA only), other. arrangement (Wellington, and each other-accommodation line): owned, rented, hotel, other; arrangement_detail is needed for other. part (split travel only): domestic or international. vip_detail (travel, only when there is VIP transport): what it was for, up to 300 characters; it covers the whole VIP amount, and VIP transport has no lines. Amounts in cents, never negative. For money paid back or corrected within a figure (a refund or adjustment), add an entry with "refund": true and the amount as a positive number; its purpose is optional (delete it, or the trips, nights and regions, if not given). Delete entries that aren\'t used. refunds: optional words about a figure below zero (a refund or adjustment), up to 300 characters; leave the note blank if they said nothing.',
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`Fill in ${file} from the reply, then:`);
  console.log(`pnpm disclosure enter ${file} --sender-check passed`);
}

/** One invited MP's answer block spec, from the round and its invitation. */
async function blockSpec(): Promise<BlockSpec> {
  const r = await round(positionals[1]);
  const slug = positionals[2];
  if (!slug) throw new Error("Give the MP's slug");
  const i = (await invitationsFor(r.id)).find((x) => x.slug === slug);
  if (!i) throw new Error(`${slug} isn't invited in this round`);
  return {
    slug: i.slug,
    mpName: i.name,
    periodEnd: r.period_end,
    blocks: i.blocks.map((b) => ({
      group: b.group,
      officialCents: b.officialCents,
      ...(b.parts
        ? { parts: b.parts.map((p) => ({ part: p.part, officialCents: p.officialCents })) }
        : {}),
    })),
    adjustments: i.adjustments,
    familyAsked: r.source === "parliament",
    questionSet: r.question_set,
  };
}

async function block() {
  const spec = await blockSpec();
  console.log(
    [
      guideText(emailGuide(spec, "https://paidbyyou.nz/about/answering")),
      renderBlock(spec),
      "TO DECLINE, send this instead:",
      renderActionBlock(spec, "decline"),
    ].join("\n\n"),
  );
}

async function parse() {
  const file = positionals[3];
  if (!file) throw new Error("parse needs <round> <slug> <file>");
  const spec = await blockSpec();
  const raw = await readFile(file);
  let text: string;
  if (file.endsWith(".eml")) {
    const e = await emailText(new Uint8Array(raw));
    if (!e.ok) return console.log(`Would refuse: ${e.message}`);
    console.log(`From: ${e.from ?? "(none)"}  Subject: ${e.subject ?? "(none)"}\n`);
    text = e.text;
  } else text = raw.toString("utf8");
  const result = parseBlock(text, spec);
  if (!result.ok) {
    console.log("Would refuse, and reply:\n");
    return console.log(refusalText(result.lines, result.problems, contactAddress()));
  }
  console.log(`Would ${result.action === "explain" ? "publish" : result.action}:`);
  if (result.action === "explain") {
    console.log(JSON.stringify(result.answer, null, 2));
    for (const o of result.over) {
      console.log(
        `Note: ${o.title} rows add up to ${formatDollars(o.describedCents)}, over the published ${formatDollars(o.officialCents)}.`,
      );
    }
  }
  if (result.action === "withdraw" && result.note) console.log(`Note: ${result.note}`);
}

const contactAddress = () => process.env.DISCLOSURE_CONTACT || "hello@paidbyyou.nz";

async function enter() {
  const file = positionals[1];
  if (!file) throw new Error("enter needs the reply file");
  const check = opts["sender-check"];
  if (check !== "passed" && check !== "confirmed") {
    throw new Error(
      "enter needs --sender-check passed (DKIM and SPF passed for parliament.govt.nz) or --sender-check confirmed (failed, but confirmed with the office)",
    );
  }
  const reply = JSON.parse(await readFile(file, "utf8")) as {
    invitation: string;
    kind: "answered" | "declined";
    note?: string;
    family_trips?: number | null;
    blocks?: Record<string, Record<string, unknown> & { entries?: Record<string, unknown>[] }>;
    refunds?: { group: string; part?: string; note?: string }[];
  };
  // Which round and MP, for the email's numbered choices and the confirmation.
  const { data: invRow, error: invErr } = await db
    .from("invitations")
    .select("id, round_id")
    .eq("id", reply.invitation)
    .single();
  if (invErr) throw new Error(`No invitation ${reply.invitation}`);
  const r = (await rounds()).find((x) => x.id === invRow.round_id)!;
  const inv = (await invitationsFor(r.id)).find((x) => x.id === reply.invitation);
  if (!inv) throw new Error("That invitation isn't open (revoked?)");
  // Fails before anything is recorded if the mail settings are missing.
  const s = sender();

  const blocks: Record<string, unknown> = {};
  for (const [group, b] of Object.entries(fromNumbers(reply.blocks ?? {}, r.source))) {
    const { entries, ...rest } = b;
    delete rest.official;
    const kept = (entries ?? []).filter((e) => Number(e.amount_cents) > 0);
    const notes = Object.fromEntries(
      Object.entries(rest).filter(([, v]) => v !== null && v !== ""),
    );
    if (kept.length || Object.keys(notes).length) blocks[group] = { entries: kept, ...notes };
  }
  const payload = {
    note: reply.note || undefined,
    family_trips: reply.family_trips ?? undefined,
    blocks,
    refunds: (reply.refunds ?? [])
      .filter((x) => x.note?.trim())
      .map((x) => ({ group: x.group, ...(x.part ? { part: x.part } : {}), note: x.note!.trim() })),
  };
  const { data, error } = await db.rpc("record_answer", {
    target_invitation: reply.invitation,
    answer_kind: reply.kind,
    answer_channel: "email",
    payload,
    by_user: null,
    checks: check,
  });
  if (error) throw error;
  console.log(`Entered and published as answer ${data}.`);

  // Tell the office what was entered, so a slip is caught and they can ask for a correction.
  const to = isTestRound(r) ? testAddress(inv.slug) : (inv.sentTo ?? inv.email);
  const msg = answerConfirmationEmail(
    {
      mpName: inv.name,
      periodStart: r.period_start,
      periodEnd: r.period_end,
      kind: reply.kind,
      pageUrl: `${s.siteUrl}/mps/${inv.slug}/${quarterKey(r.period_end)}`,
      answer: payload as EnteredAnswer,
      familyAsked: r.source === "parliament",
    },
    s,
  );
  await mkdir(`${OUT}/replies`, { recursive: true });
  const copy = `${OUT}/replies/${r.id.slice(0, 8)}-${inv.slug}-confirmation.txt`;
  await writeFile(copy, `To: ${to}\nSubject: ${msg.subject}\n\n${msg.text}\n`);
  if (!to) {
    console.log(`No address to confirm to. The confirmation is in ${copy}: send it by hand.`);
    return;
  }
  try {
    await sendMail({ from: s.from, to, replyTo: s.contact, ...msg });
    console.log(`Confirmation sent to ${to} (copy in ${copy}).`);
  } catch (err) {
    console.log(
      `The answer is published, but the confirmation didn't send (${String(err)}). It's in ${copy}: send it by hand.`,
    );
  }
}

const SITE_REASONS = ["third_party_privacy", "safety", "legal"] as const;

/** A site withdrawal (ADR-010). Offices withdraw by email or the withdraw-only link. */
async function withdraw() {
  const r = await round(positionals[1]);
  const slug = positionals[2];
  const category = opts.reason as (typeof SITE_REASONS)[number] | undefined;
  if (!category || !SITE_REASONS.includes(category)) {
    throw new Error(`withdraw needs --reason ${SITE_REASONS.join("|")} (shown publicly)`);
  }
  const i = (await invitationsFor(r.id)).find((x) => x.slug === slug);
  if (!i) throw new Error(`${slug} isn't invited in this round`);
  const { data: current, error } = await db
    .from("current_answers")
    .select("answer_id, version")
    .eq("invitation_id", i.id);
  if (error) throw error;
  if (!current.length) throw new Error(`${slug} has no current answer to withdraw`);
  const { error: wErr } = await db.rpc("withdraw_answer", {
    target_answer: current[0]!.answer_id,
    by_whom: "site",
    note: opts.note ?? null,
    category,
  });
  if (wErr) throw wErr;
  console.log(`${slug}: version ${current[0]!.version} withdrawn by the site (${category}).`);
  console.log(
    "Tell the office why, and that it can send a corrected answer while the quarter is open.",
  );
}

/**
 * Writes the MP's blank answer block to a text file to fill in for a local test of the bot.
 * Then: pnpm disclosure receive <that file>.
 */
async function answerFile() {
  const r = await round(positionals[1]);
  if (!isLocalDb()) throw new Error("answer-file is for local tests only");
  const spec = await blockSpec();
  const dir = `${OUT}/test-answers`;
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${spec.slug}-${quarterKey(r.period_end)}.txt`;
  const exists = await stat(file).then(
    () => true,
    () => false,
  );
  if (exists && !opts.commit) {
    console.log(`${file} already exists (add --commit to start it again blank).`);
  } else {
    await writeFile(file, `${renderBlock(spec)}\n`);
    console.log(`Wrote ${file}`);
  }
  console.log(`Fill it in, save it, then run:\n  pnpm disclosure receive ${file}`);
}

/** The receiving server name `receive --from` writes into its made-up mail check. */
const LOCAL_AUTHSERV = "receive.local.test";

/**
 * A filled block in a text file, as the email the MP's testing address would send, or, with
 * --from, any address (with a made-up mail check, so the bot reads it as passed or failed).
 */
function testEmail(text: string, from?: { address: string; dmarc: "pass" | "fail" }): string {
  const found = findBlock(text);
  const slug = found.ok ? readHeader(found.lines).slug : undefined;
  if (!slug && !from) {
    throw new Error(
      "The file needs the block's \"MP: Name (slug)\" line, so the test knows who it's from.",
    );
  }
  const domain = from?.address.split("@")[1] ?? "";
  return [
    from ? `From: <${from.address}>` : `From: ${slug} test <${testAddress(slug!)}>`,
    ...(from
      ? [`Authentication-Results: ${LOCAL_AUTHSERV}; dmarc=${from.dmarc} header.from=${domain}`]
      : []),
    "To: answers@paidbyyou.nz",
    "Subject: Re: your expenses (local test)",
    `Message-ID: <test-${Date.now()}-${randomBytes(4).toString("hex")}@mailpit.test>`,
    `Date: ${new Date().toUTCString()}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    text.replace(/\r?\n/g, "\r\n"),
  ].join("\r\n");
}

/**
 * The answer bot on one email, against the local database only. Normally in test mode
 * (src/lib/bot/mode.ts). With --from <address>, the email comes from that address and the bot
 * checks the sender as it would live, to show the refusals other senders get; its reply goes
 * to Mailpit (addressed to <address, with @ as _at_>@mailpit.test) and never to the address.
 */
async function receive() {
  const file = positionals[1];
  if (!file) throw new Error("receive needs a .txt file with a filled block, or a .eml email");
  if (botMode() === "live" || !isLocalDb()) {
    throw new Error("receive runs only in test mode, against the local database");
  }
  const contents = await readFile(file, "utf8");
  let from: { address: string; dmarc: "pass" | "fail" } | undefined;
  if (opts.from) {
    if (file.endsWith(".eml"))
      throw new Error("--from is for .txt files; an .eml has its own From");
    const address = opts.from.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address))
      throw new Error(`"${opts.from}" isn't an address`);
    const dmarc = opts.dmarc ?? "pass";
    if (dmarc !== "pass" && dmarc !== "fail") throw new Error("--dmarc is pass or fail");
    from = { address, dmarc };
  } else if (opts.dmarc) {
    throw new Error("--dmarc goes with --from");
  }
  // A .txt file is just the block: it's sent as if from the MP's testing address (or --from).
  const raw = file.endsWith(".eml") ? contents : testEmail(contents, from);
  const deps = botDeps(
    db,
    {
      ...process.env,
      ANSWER_BOT_FROM: process.env.ANSWER_BOT_FROM || "Paid By You <answers@paidbyyou.nz>",
      INBOUND_AUTHSERV_ID: from ? LOCAL_AUTHSERV : process.env.INBOUND_AUTHSERV_ID,
    },
    from ? "live" : "test",
  );
  const deliver = deps.send;
  deps.send = async (m) => {
    // With --from, the reply never goes to the address itself.
    const to = from ? `${m.to.replace("@", "_at_")}@mailpit.test` : m.to;
    if (providerName() !== "mailpit") {
      console.log(
        `--- reply (not sent: EMAIL_PROVIDER isn't mailpit) ---\nTo: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n---`,
      );
      return { id: null };
    }
    if (from) console.log(`Reply to ${m.to} delivered to Mailpit as ${to}.`);
    return deliver({ ...m, to });
  };
  const result = await handleInbound(raw, deps);
  console.log(
    `Message ${result.message}: ${result.outcome}${result.duplicate ? " (already handled)" : ""}` +
      (result.repliedTo ? `, replied to ${result.repliedTo}` : ", no reply sent"),
  );
  for (const p of result.problems ?? [])
    console.log(`  ${p.line ? `line ${p.line}: ` : ""}${p.message}`);
}

async function messages() {
  const m = /^(\d+)([hd])$/.exec(opts.since ?? "2d");
  if (!m) throw new Error("--since takes hours or days, like 12h or 7d");
  const ms = Number(m[1]) * (m[2] === "h" ? 3_600_000 : 86_400_000);
  const { data, error } = await db
    .from("inbound_messages")
    .select(
      "id, received_at, from_address, subject, action, outcome, problems, replied_at, purged_at, auth",
    )
    .gte("received_at", new Date(Date.now() - ms).toISOString())
    .order("id");
  if (error) throw error;
  if (!data.length) return console.log("No messages.");
  for (const r of data) {
    console.log(
      `#${r.id}  ${String(r.received_at).slice(0, 16).replace("T", " ")}  ${String(r.outcome).padEnd(14)}  ${r.action ?? "-"}  ${r.from_address ?? "(purged)"}  ${r.replied_at ? "replied" : "no reply"}`,
    );
    // The receiving server's mail check, as the bot read it (ADR-021). "none read" means no
    // trusted Authentication-Results header: check INBOUND_AUTHSERV_ID.
    const auth = (r.auth ?? {}) as Record<string, string>;
    const checks = Object.entries(auth).map(([k, v]) => `${k}=${v}`);
    console.log(`      mail check: ${checks.length ? checks.join(" ") : "none read"}`);
    for (const p of (r.problems ?? []) as { line?: number; message: string }[]) {
      console.log(`      ${p.line ? `line ${p.line}: ` : ""}${p.message}`);
    }
  }
}

/** Admin's notes as an answer object (JSON) to a filled block, read back to check it. */
async function draftBlock() {
  const file = positionals[3];
  if (!file) throw new Error("draft-block needs <round> <slug> <answer.json>");
  const spec = await blockSpec();
  const answer = answerSchema.parse(JSON.parse(await readFile(file, "utf8")));
  const block = renderBlock(spec, answer);
  const back = parseBlock(block, spec);
  if (!back.ok) {
    console.log(block);
    throw new Error(
      `The block doesn't read back: ${back.problems.map((p) => p.message).join("; ")}`,
    );
  }
  console.log(block);
}

async function syncSenders() {
  const { data, error } = await db.rpc("sync_official_senders");
  if (error) throw error;
  const n = data as { added: number; removed: number; skipped: number };
  console.log(
    `Official addresses: ${n.added} added, ${n.removed} ended, ${n.skipped} skipped (not on parliament.govt.nz).`,
  );
}

/** Admin's staff change. Offices make their own by email (ADR-003). */
async function delegate() {
  const [, action, slug, address] = positionals;
  if (!slug || !address || (action !== "add" && action !== "remove")) {
    throw new Error("delegate add|remove <slug> <address>");
  }
  const { data: mp, error } = await db.from("mps").select("id").eq("slug", slug).single();
  if (error) throw new Error(`No MP ${slug}`);
  const { data: changed, error: rpcErr } = await db.rpc(
    action === "add" ? "add_staff" : "remove_staff",
    { target_mp: mp.id, staff_address: address },
  );
  if (rpcErr) throw rpcErr;
  if (action === "add") {
    console.log(
      changed
        ? `${address} can now answer for ${slug}.`
        : `${address} could already answer for ${slug}.`,
    );
  } else {
    console.log(
      changed ? `${address} removed from ${slug}.` : `${address} had no access to ${slug}.`,
    );
  }
}

async function main() {
  const [command = "list"] = positionals;
  const commands: Record<string, () => Promise<void>> = {
    list,
    prepare,
    emails,
    "set-email": setEmail,
    "import-emails": importEmails,
    invite,
    remind,
    status,
    "reply-template": replyTemplate,
    block,
    parse,
    enter,
    withdraw,
    "sync-senders": syncSenders,
    "answer-file": answerFile,
    receive,
    messages,
    "draft-block": draftBlock,
    delegate,
    release,
    "reset-test": resetTest,
    "clear-test": clearTest,
  };
  const run = commands[command];
  if (!run)
    throw new Error(`Unknown command ${command}. See the top of scripts/disclosure/disclosure.ts.`);
  await run();
}

runScript(main);
