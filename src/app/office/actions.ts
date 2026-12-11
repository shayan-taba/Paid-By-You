"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { z } from "zod";
import { sendMail } from "@/lib/mailer";
import { safeNext } from "@/lib/safe-next";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { answerSchema, tidyAnswer } from "@/lib/validation/answer";
import { emailSchema } from "@/lib/validation/otp";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const uuid = z.uuid();

/** The database's own messages for rule breaks are written for people; others aren't. */
function failure(err: unknown): ActionResult {
  const e = err as { code?: string; message?: string };
  if (e?.code === "P0001" || e?.code === "23514") {
    return { ok: false, error: e.message ?? "That answer couldn't be saved." };
  }
  if (e?.code === "42501") {
    return {
      ok: false,
      error: "This quarter is closed, or this address can't answer for this MP.",
    };
  }
  return { ok: false, error: "Something went wrong saving. Your work is still on the page." };
}

async function clearCaches(db: Awaited<ReturnType<typeof createClient>>, invitationId: string) {
  const { data } = await db.from("invitations").select("mp_id").eq("id", invitationId).single();
  updateTag("answers");
  if (data) updateTag(`answers:${data.mp_id}`);
}

function parseAnswer(raw: unknown) {
  const parsed = answerSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the highlighted fields." };
  }
  return { answer: tidyAnswer(parsed.data) };
}

/** Saves work in progress. Private to the office (ADR-003). */
export async function saveDraft(invitationId: string, raw: unknown): Promise<ActionResult> {
  if (!uuid.safeParse(invitationId).success) return { ok: false, error: "Unknown invitation." };
  const db = await createClient();
  const { data: user } = await db.auth.getClaims();
  const { error } = await db.from("answer_drafts").upsert({
    invitation_id: invitationId,
    content: raw,
    updated_by: user?.claims.sub,
    updated_at: new Date().toISOString(),
  });
  if (error) return failure(error);
  return { ok: true, message: "Draft saved. Only your office can see it." };
}

/** Publishes a new version at once (ADR-006). Earlier versions stay in the history (M5). */
export async function submitAnswer(invitationId: string, raw: unknown): Promise<ActionResult> {
  if (!uuid.safeParse(invitationId).success) return { ok: false, error: "Unknown invitation." };
  const { answer, error: invalid } = parseAnswer(raw);
  if (!answer) return { ok: false, error: invalid! };
  const db = await createClient();
  const { error } = await db.rpc("submit_answer", {
    target_invitation: invitationId,
    payload: answer,
  });
  if (error) return failure(error);
  await clearCaches(db, invitationId);
  return { ok: true, message: "Published. It now shows on the MP's page." };
}

export async function declineInvitation(invitationId: string): Promise<ActionResult> {
  if (!uuid.safeParse(invitationId).success) return { ok: false, error: "Unknown invitation." };
  const db = await createClient();
  const { error } = await db.rpc("decline_invitation", { target_invitation: invitationId });
  if (error) return failure(error);
  await clearCaches(db, invitationId);
  return {
    ok: true,
    message: "Recorded as declined. You can still answer while the quarter is open.",
  };
}

export async function withdrawAnswer(
  invitationId: string,
  answerId: number,
  reason: string,
): Promise<ActionResult> {
  const why = reason.trim();
  if (!why || why.length > 300) return { ok: false, error: "Give a reason, up to 300 characters." };
  const db = await createClient();
  const { error } = await db.rpc("withdraw_answer", { target_answer: answerId, why });
  if (error) return failure(error);
  await clearCaches(db, invitationId);
  return {
    ok: true,
    message: "Withdrawn. The page shows that it was withdrawn, with your reason.",
  };
}

const staffSchema = z.object({
  name: z.string().trim().min(1, "Enter their name").max(100),
  email: emailSchema.shape.email,
});

/**
 * The MP adds a staff member, who then signs in with their own address and a code (ADR-003,
 * design rule 4). Creating their sign-in needs the secret key, so this checks first that the
 * caller is the MP, then inserts the membership with the MP's own session, under RLS.
 */
export async function addStaff(mpId: string, form: FormData): Promise<ActionResult> {
  const parsed = staffSchema.safeParse({ name: form.get("name"), email: form.get("email") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const db = await createClient();
  const { data: isMp } = await db.rpc("is_mp_self", { target_mp: mpId });
  if (!isMp) return { ok: false, error: "Only the MP can add staff." };
  const { data: me } = await db.auth.getClaims();

  const admin = createAdminClient();
  let userId: string | undefined;
  const created = await admin.auth.admin.createUser({
    email: parsed.data.email,
    email_confirm: true,
  });
  if (created.data.user) userId = created.data.user.id;
  else {
    for (let page = 1; page < 50 && !userId; page++) {
      const { data: list } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      userId = list?.users.find((u) => u.email?.toLowerCase() === parsed.data.email)?.id;
      if (!list || list.users.length < 200) break;
    }
  }
  if (!userId) return { ok: false, error: "That address couldn't be added. Try again later." };

  const { error } = await db.from("office_members").insert({
    user_id: userId,
    mp_id: mpId,
    role: "staff",
    email: parsed.data.email,
    display_name: parsed.data.name,
    added_by: me?.claims.sub,
  });
  if (error) {
    return error.code === "23505"
      ? {
          ok: false,
          error: "That person already has access, or had it before. Contact us to restore it.",
        }
      : failure(error);
  }

  const site = process.env.SITE_URL?.replace(/\/$/, "");
  const from = process.env.DISCLOSURE_FROM;
  const contact = process.env.DISCLOSURE_CONTACT;
  if (site && from && contact) {
    try {
      await sendMail({
        from,
        to: parsed.data.email,
        replyTo: contact,
        subject: "You can now answer for your MP's office on Paid By You",
        text: [
          `Kia ora ${parsed.data.name},`,
          "",
          `${String(me?.claims.email)} has added you to their office on Paid By You, so you can answer the quarterly questions about their published expenses.`,
          "",
          `To sign in, go to ${site}/office/sign-in and enter this address. We'll email you a 6-digit code. There's no password.`,
          "",
          `If you weren't expecting this, write to ${contact}.`,
          "",
          "Ngā mihi,",
          "The Paid By You team",
        ].join("\n"),
      });
    } catch {
      // The access works without the notice; the MP can tell them.
    }
  }
  return { ok: true, message: `${parsed.data.name} can now sign in with ${parsed.data.email}.` };
}

export async function removeStaff(mpId: string, userId: string): Promise<ActionResult> {
  if (!uuid.safeParse(mpId).success || !uuid.safeParse(userId).success) {
    return { ok: false, error: "Unknown staff member." };
  }
  const db = await createClient();
  const { data, error } = await db
    .from("office_members")
    .update({ revoked_at: new Date().toISOString() })
    .eq("mp_id", mpId)
    .eq("user_id", userId)
    .eq("role", "staff")
    .is("revoked_at", null)
    .select("user_id");
  if (error) return failure(error);
  if (!data.length) return { ok: false, error: "Only the MP can remove staff." };
  return { ok: true, message: "Access removed." };
}

/** Signs out, then back to sign-in. "Use a different account" keeps where they were going. */
export async function signOut(form?: FormData) {
  const db = await createClient();
  await db.auth.signOut();
  const next = form?.get("next");
  redirect(
    typeof next === "string" && next
      ? `/office/sign-in?next=${encodeURIComponent(safeNext(next))}`
      : "/office/sign-in",
  );
}
