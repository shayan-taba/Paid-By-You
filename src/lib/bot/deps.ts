/** The bot's settings from the environment, shared by the webhook, the daily job and the scripts. */
import { sendMail } from "@/lib/mailer";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BotDeps } from "./handle";
import { botMode, type BotMode } from "./mode";

export function botDeps(
  db: SupabaseClient,
  env: Record<string, string | undefined> = process.env,
  mode: BotMode = botMode(env),
): BotDeps {
  const siteUrl = (env.SITE_URL ?? env.NEXT_PUBLIC_SITE_URL)?.replace(/\/$/, "");
  const from = env.ANSWER_BOT_FROM;
  const contact = env.DISCLOSURE_CONTACT;
  if (!siteUrl || !from || !contact) {
    throw new Error("Set SITE_URL, ANSWER_BOT_FROM and DISCLOSURE_CONTACT for the answer bot");
  }
  return {
    db,
    mode,
    authservId: env.INBOUND_AUTHSERV_ID || undefined,
    send: sendMail,
    from,
    contact,
    siteUrl,
  };
}
