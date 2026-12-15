/**
 * The answer bot (ADR-003, ADR-020, ADR-021): one email in, at most one reply out.
 *
 *  1. Store the raw message once (a retry gets the stored row back and does nothing twice).
 *  2. Ignore automatic mail (bounces, auto-replies, lists, our own) without replying.
 *  3. Per-sender limits: 20 an hour, 60 a day, with one notice an hour.
 *  4. Find the block and the MP it names, then check the sender for that MP. Senders that
 *     fail get one short reply a day (only after a DMARC pass), with nothing about the block:
 *     just which MPs the address can answer for, or how staff get added.
 *  5. Staff changes, or the quarter's answer, decline or withdrawal, through the database's
 *     own checks (record_answer, withdraw_answer), which take the message id so it can
 *     publish only once.
 *  6. Reply: published, recorded, or not published with each problem marked.
 *
 * Test mode (src/lib/bot/mode.ts) accepts only <slug>@mailpit.test senders and replies only
 * to @mailpit.test addresses.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailText } from "@/lib/answer-block/email";
import { findBlock, parseBlock, readHeader, type Problem } from "@/lib/answer-block/parse";
import { quarterKey } from "@/lib/data/public-model";
import type { Mail, Sent } from "@/lib/mailer";
import { authResults, loopReason, senderAuthenticated, type AuthResults } from "./headers";
import { findInvitation, findMp, type FoundInvitation, type Mp } from "./invitation";
import { isTestAddress, isTestRound, mayReplyTo, testAddress, type BotMode } from "./mode";
import {
  DAILY_LIMIT,
  HOURLY_LIMIT,
  declinedReply,
  overLimitReply,
  publishedReply,
  quarterClosedReply,
  refusedReply,
  senderRefusedReply,
  type SenderHint,
  staffReply,
  staffWelcome,
  withdrawnReply,
  type Reply,
} from "./replies";
import { parseStaffAddress, staffAction } from "./staff";

export type Outcome =
  | "received"
  | "accepted"
  | "refused"
  | "sender_refused"
  | "over_limit"
  | "quarter_closed"
  | "ignored";

export type BotDeps = {
  /** A client with the server key. */
  db: SupabaseClient;
  mode: BotMode;
  /** The receiving server's authserv-id, whose Authentication-Results are trusted. */
  authservId?: string;
  send: (mail: Mail) => Promise<Sent>;
  /** The bot's own From, e.g. "Paid By You <answers@paidbyyou.nz>". */
  from: string;
  /** hello@, for questions and answers in plain words. */
  contact: string;
  siteUrl: string;
  now?: () => Date;
};

export type BotResult = {
  message: number;
  outcome: Outcome;
  duplicate?: boolean;
  /** Where the reply went, if one was sent. */
  repliedTo?: string;
  problems?: Problem[];
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Postgres errors raised by the database's own checks, which the office can fix. */
const OFFICE_FIXABLE = new Set(["P0001", "23514", "22P02", "23502"]);

export async function handleInbound(raw: string, deps: BotDeps): Promise<BotResult> {
  const { db, mode } = deps;
  const test = mode === "test";
  const now = deps.now ?? (() => new Date());
  const mail = await emailText(raw);
  const from = mail.from ?? "";
  const auth: AuthResults = authResults(mail.headers, deps.authservId);
  const to = mail.headers.find((h) => h.key === "to")?.value ?? null;

  const { data: stored, error: storeErr } = await db.rpc("store_inbound_message", {
    raw_message: raw,
    header_message_id: mail.messageId ?? null,
    from_address: from || null,
    to_address: to,
    subject: mail.subject ?? null,
    auth,
  });
  if (storeErr) throw storeErr;
  const row = (stored as { message: number; duplicate: boolean; outcome: Outcome }[])[0]!;
  const id = row.message;
  if (row.duplicate && row.outcome !== "received") {
    return { message: id, outcome: row.outcome, duplicate: true };
  }

  const update = async (fields: Record<string, unknown>) => {
    const { error } = await db.from("inbound_messages").update(fields).eq("id", id);
    if (error) throw error;
  };
  const done = async (
    outcome: Outcome,
    problems: Problem[] = [],
    extra: Record<string, unknown> = {},
  ) => {
    await update({ outcome, problems, processed_at: now().toISOString(), ...extra });
  };

  /** Sends a reply unless the mode forbids the address, or one like it went out recently. */
  const reply = async (
    r: Reply,
    throttle?: { outcome: Outcome; withinMs: number },
    toAddress = from,
  ): Promise<string | undefined> => {
    if (!toAddress || !mayReplyTo(toAddress, mode)) return undefined;
    if (throttle) {
      const { count, error } = await db
        .from("inbound_messages")
        .select("id", { count: "exact", head: true })
        .eq("from_address", toAddress)
        .eq("outcome", throttle.outcome)
        .neq("id", id)
        .gte("replied_at", new Date(now().getTime() - throttle.withinMs).toISOString());
      if (error) throw error;
      if ((count ?? 0) > 0) return undefined;
    }
    try {
      await deps.send({
        from: deps.from,
        to: toAddress,
        replyTo: deps.contact,
        subject: r.subject,
        text: r.text,
        headers: {
          "Auto-Submitted": "auto-replied",
          "X-Auto-Response-Suppress": "All",
          "X-PaidByYou": "bot",
          ...(mail.messageId && toAddress === from
            ? {
                "In-Reply-To": mail.messageId,
                References: [mail.references, mail.messageId].filter(Boolean).join(" "),
              }
            : {}),
        },
      });
    } catch (err) {
      // The outcome stands (an answer may already be published); the daily summary lists it.
      const { data } = await db.from("inbound_messages").select("problems").eq("id", id).single();
      await update({
        problems: [
          ...((data?.problems as Problem[]) ?? []),
          { message: `Reply to ${toAddress} failed: ${String(err)}` },
        ],
      });
      return undefined;
    }
    if (toAddress === from) await update({ replied_at: now().toISOString() });
    return toAddress;
  };

  // 2. Automatic mail: logged, never answered.
  const loop = loopReason(mail.headers);
  if (loop || !from) {
    await done("ignored", [{ message: loop ?? "no From address" }]);
    return { message: id, outcome: "ignored" };
  }

  // 3. Limits per sender.
  const since = (ms: number) => new Date(now().getTime() - ms).toISOString();
  const countSince = async (ms: number) => {
    const { count, error } = await db
      .from("inbound_messages")
      .select("id", { count: "exact", head: true })
      .eq("from_address", from)
      .gte("received_at", since(ms));
    if (error) throw error;
    return count ?? 0;
  };
  if ((await countSince(HOUR)) > HOURLY_LIMIT || (await countSince(DAY)) > DAILY_LIMIT) {
    await done("over_limit");
    const repliedTo = await reply(overLimitReply({ contact: deps.contact, test }), {
      outcome: "over_limit",
      withinMs: HOUR,
    });
    return { message: id, outcome: "over_limit", repliedTo };
  }

  // Before the MP is known: is this a sender we'd answer at all?
  const knownSender = async () => {
    if (test) return isTestAddress(from);
    if (isTestAddress(from) || !senderAuthenticated(auth, from)) return false;
    const { count, error } = await db
      .from("allowed_senders")
      .select("id", { count: "exact", head: true })
      .eq("address", from)
      .is("removed_at", null);
    if (error) throw error;
    return (count ?? 0) > 0;
  };
  /** What a refused sender can be told (live only: test mode keeps the plain reply). */
  const senderHint = async (target?: Mp): Promise<SenderHint | undefined> => {
    if (test || auth.dmarc !== "pass") return undefined;
    const address = from.toLowerCase();
    if (!address.endsWith("@parliament.govt.nz")) return { kind: "not_parliament" };
    const { data: rows, error } = await db
      .from("allowed_senders")
      .select("mp_id")
      .eq("address", address)
      .is("removed_at", null);
    if (error) throw error;
    const ids = [...new Set((rows as { mp_id: string }[]).map((r) => r.mp_id))];
    if (!ids.length || !target) return { kind: "not_added", target: target?.name };
    const { data: mps, error: mpErr } = await db
      .from("mps")
      .select("full_name")
      .in("id", ids)
      .order("full_name");
    if (mpErr) throw mpErr;
    return {
      kind: "other_mps",
      allowedFor: (mps as { full_name: string }[]).map((m) => m.full_name),
      target: target.name,
    };
  };
  const refuseSender = async (
    problems: Problem[],
    extra: Record<string, unknown> = {},
    hint?: SenderHint,
  ) => {
    await done("sender_refused", problems, extra);
    // Only to a sender whose own domain vouched for this email, so forged From addresses
    // never get mail from us (test mode has no mail check). At most once a day.
    const repliedTo =
      test || auth.dmarc === "pass"
        ? await reply(senderRefusedReply({ contact: deps.contact, test, hint }), {
            outcome: "sender_refused",
            withinMs: DAY,
          })
        : undefined;
    return { message: id, outcome: "sender_refused" as const, repliedTo, problems };
  };
  const refuse = async (
    problems: Problem[],
    quarter: FoundInvitation | null,
    lines?: string[],
    extra: Record<string, unknown> = {},
  ): Promise<BotResult> => {
    await done("refused", problems, extra);
    // Every refusal to a checked sender gets its reply; the per-sender limits cap the volume.
    const repliedTo = await reply(
      refusedReply({ quarter, lines, problems, contact: deps.contact, test }),
    );
    return { message: id, outcome: "refused", repliedTo, problems };
  };
  const earlyRefusal = async (problems: Problem[], lines?: string[]) =>
    (await knownSender())
      ? refuse(problems, null, lines)
      : refuseSender([{ message: "Unknown sender" }, ...problems], {}, await senderHint());

  // 4. The block, and whose it is.
  if (!mail.ok) return earlyRefusal([{ message: mail.message }]);
  const found = findBlock(mail.text);
  if (!found.ok) return earlyRefusal([found.problem]);
  const header = readHeader(found.lines);
  const mp: Mp | null = await findMp(db, header);
  if (!mp) {
    return earlyRefusal(
      [
        {
          line: 2,
          message: header.mp
            ? `"${header.mp}" isn't an MP we know. Keep the MP line exactly as it was in the invitation.`
            : "The MP line is missing. Keep the MP line exactly as it was in the invitation.",
        },
      ],
      found.lines,
    );
  }

  // The sender check for this MP (ADR-003). In test mode, only the MP's testing address.
  let kind: "official" | "staff" | null = null;
  if (test) {
    kind = from === testAddress(mp.slug) ? "official" : null;
  } else if (!isTestAddress(from)) {
    const { data, error } = await db.rpc("sender_kind_for", { sender: from, target_mp: mp.id });
    if (error) throw error;
    kind = (data as "official" | "staff" | null) ?? null;
  }
  const authenticated = test || senderAuthenticated(auth, from);
  const senderOk = kind !== null && authenticated;
  await update({ sender_ok: senderOk, sender_mp: mp.id });
  if (!senderOk) {
    const hint = kind === null ? await senderHint(mp) : undefined;
    return refuseSender(
      [
        {
          message:
            kind === null
              ? test
                ? `Test mode: only ${testAddress(mp.slug)} can answer for ${mp.slug}`
                : `Not an allowed sender for ${mp.slug}`
              : // Right address, failed check: flagged in the daily summary (ADR-003).
                `Allowed sender for ${mp.slug} failed the mail check (${JSON.stringify(auth)})`,
        },
      ],
      {},
      hint,
    );
  }

  // 5a. Staff changes.
  const staff = staffAction(header.action);
  if (staff) {
    if (kind !== "official") {
      return refuse(
        [{ message: "Only the MP's own address can add or remove staff." }],
        null,
        found.lines,
      );
    }
    const parsed = parseStaffAddress(found.lines);
    if (!parsed.ok) return refuse(parsed.problems, null, found.lines);
    const domainOk = test
      ? isTestAddress(parsed.address)
      : parsed.address.endsWith("@parliament.govt.nz");
    if (!domainOk) {
      return refuse(
        [
          {
            message: test
              ? "Test mode: staff addresses must end in @mailpit.test."
              : "Staff addresses must be on parliament.govt.nz.",
          },
        ],
        null,
        found.lines,
      );
    }
    let changed = true;
    if (test) {
      await done("accepted", [{ message: "Test mode: staff change checked, not stored" }], {
        action: staff,
      });
    } else {
      const { data, error } = await db.rpc(staff === "add-staff" ? "add_staff" : "remove_staff", {
        target_mp: mp.id,
        staff_address: parsed.address,
        from_address: from,
        from_message: id,
      });
      if (error) throw error;
      changed = Boolean(data);
      await done("accepted", [], { action: staff });
    }
    const repliedTo = await reply(
      staffReply({
        mpName: mp.name,
        action: staff,
        address: parsed.address,
        changed,
        contact: deps.contact,
        test,
      }),
    );
    if (!test && staff === "add-staff" && changed) {
      await reply(
        staffWelcome({ mpName: mp.name, contact: deps.contact, test }),
        undefined,
        parsed.address,
      );
    }
    return { message: id, outcome: "accepted", repliedTo };
  }

  // 5b. The quarter's answer.
  const quarterText = header.quarter;
  let inv = quarterText ? await findInvitation(db, mp, quarterText) : null;
  // Live, test rounds don't exist.
  if (inv && !test && isTestRound(inv.periodStart)) inv = null;
  if (!inv) {
    return refuse(
      [
        {
          message: quarterText
            ? `${mp.name} wasn't asked about ${quarterText}. Keep the Quarter line exactly as it was in the invitation.`
            : "The Quarter line is missing. Keep it exactly as it was in the invitation.",
        },
      ],
      null,
      found.lines,
    );
  }
  await update({ invitation_id: inv.invitationId });
  const quarter = { periodStart: inv.periodStart, periodEnd: inv.periodEnd };
  if (!inv.isOpen) {
    await done("quarter_closed");
    const repliedTo = await reply(quarterClosedReply({ quarter, contact: deps.contact, test }));
    return { message: id, outcome: "quarter_closed", repliedTo };
  }

  const result = parseBlock(mail.text, inv.spec);
  if (!result.ok) return refuse(result.problems, inv, result.lines ?? found.lines);

  const pageUrl = `${deps.siteUrl}/mps/${mp.slug}/${quarterKey(inv.periodEnd)}`;
  /** A rule the database refused, as a problem for the office; anything else is ours. */
  const dbRefusal = (error: { code?: string; message: string }) =>
    error.code && OFFICE_FIXABLE.has(error.code)
      ? refuse([{ message: `This couldn't be recorded: ${error.message}` }], inv, result.lines)
      : null;

  if (result.action === "withdraw") {
    const { data: current, error } = await db
      .from("current_answers")
      .select("answer_id, kind")
      .eq("invitation_id", inv.invitationId)
      .maybeSingle();
    if (error) throw error;
    if (!current || current.kind !== "answered") {
      return refuse(
        [{ message: "There's no published answer to withdraw for this quarter." }],
        inv,
        result.lines,
      );
    }
    const { error: wErr } = await db.rpc("withdraw_answer", {
      target_answer: current.answer_id,
      by_whom: "office",
      note: result.note ?? null,
      category: null,
      how: "email",
      from_message: id,
    });
    if (wErr) {
      const r = dbRefusal(wErr);
      if (r) return r;
      throw wErr;
    }
    const repliedTo = await reply(
      withdrawnReply({
        spec: inv.spec,
        quarter,
        note: result.note,
        pageUrl,
        contact: deps.contact,
        test,
      }),
    );
    return { message: id, outcome: "accepted", repliedTo };
  }

  const { data: answerId, error: recErr } = await db.rpc("record_answer", {
    target_invitation: inv.invitationId,
    answer_kind: result.action === "decline" ? "declined" : "answered",
    answer_channel: "email",
    payload: result.action === "explain" ? result.answer : {},
    by_user: null,
    checks: null,
    from_message: id,
  });
  if (recErr) {
    // Another delivery of the same message got there first.
    if (recErr.code === "23505") return { message: id, outcome: "accepted", duplicate: true };
    const r = dbRefusal(recErr);
    if (r) return r;
    throw recErr;
  }

  if (result.action === "decline") {
    const repliedTo = await reply(
      declinedReply({ spec: inv.spec, quarter, pageUrl, contact: deps.contact, test }),
    );
    return { message: id, outcome: "accepted", repliedTo };
  }

  const { data: token, error: linkErr } = await db.rpc("create_withdraw_link", {
    target_answer: answerId,
  });
  if (linkErr) throw linkErr;
  const repliedTo = await reply(
    publishedReply({
      spec: inv.spec,
      quarter,
      answer: result.answer,
      over: result.over,
      pageUrl,
      withdrawUrl: `${deps.siteUrl}/withdraw/${token as string}`,
      contact: deps.contact,
      test,
    }),
  );
  return { message: id, outcome: "accepted", repliedTo };
}
