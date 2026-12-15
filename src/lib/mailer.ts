/**
 * Sends one email, plain text with an optional HTML version, through the provider set in EMAIL_PROVIDER (default brevo).
 * Server-side only. Every provider sends from its own servers, so nothing goes out from my
 * own IP address.
 *
 *   EMAIL_PROVIDER=brevo   Brevo's HTTP API (BREVO_API_KEY). Free plan: 300 emails a day.
 *   EMAIL_PROVIDER=ses     Amazon SES over SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS)
 *   EMAIL_PROVIDER=smtp    any other SMTP service (same SMTP_* settings)
 *   EMAIL_PROVIDER=resend  Resend's HTTP API (RESEND_API_KEY)
 *   EMAIL_PROVIDER=mailpit the local Supabase stack's Mailpit (http://127.0.0.1:54324):
 *                          nothing leaves the computer
 *
 * SMTP_PORT defaults to 587 (STARTTLS).
 */
import nodemailer from "nodemailer";

export type Mail = {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  /** Optional HTML version, sent alongside the text (multipart/alternative). */
  html?: string;
  /** Extra headers, such as the answer bot's Auto-Submitted and In-Reply-To (ADR-020). */
  headers?: Record<string, string>;
};
export type Sent = { id: string | null };

/** "Paid By You <hello@example.nz>" -> { name, email }. */
export function parseAddress(raw: string): { name?: string; email: string } {
  const m = raw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1] || undefined, email: m[2]! } : { email: raw.trim() };
}

export function providerName(): string {
  return (process.env.EMAIL_PROVIDER || "brevo").toLowerCase();
}

export async function sendMail(mail: Mail, fetchImpl: typeof fetch = fetch): Promise<Sent> {
  const provider = providerName();
  if (provider === "mailpit") {
    const transport = nodemailer.createTransport({
      host: "127.0.0.1",
      // Not SMTP_PORT: that one is for the real SMTP provider and is usually 587.
      port: Number(process.env.MAILPIT_SMTP_PORT || 54325),
      secure: false,
      ignoreTLS: true,
    });
    const info = await transport.sendMail({
      from: mail.from,
      to: mail.to,
      replyTo: mail.replyTo,
      subject: mail.subject,
      text: mail.text,
      ...(mail.html ? { html: mail.html } : {}),
      ...(mail.headers ? { headers: mail.headers } : {}),
    });
    return { id: info.messageId ?? null };
  }
  if (provider === "ses" || provider === "smtp") {
    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (!host || !user || !pass) throw new Error("Set SMTP_HOST, SMTP_USER and SMTP_PASS");
    const port = Number(process.env.SMTP_PORT ?? 587);
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user, pass },
    });
    const info = await transport.sendMail({
      from: mail.from,
      to: mail.to,
      replyTo: mail.replyTo,
      subject: mail.subject,
      text: mail.text,
      ...(mail.html ? { html: mail.html } : {}),
      ...(mail.headers ? { headers: mail.headers } : {}),
    });
    return { id: info.messageId ?? null };
  }
  if (provider === "brevo") {
    const key = process.env.BREVO_API_KEY;
    if (!key) throw new Error("Set BREVO_API_KEY");
    const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: parseAddress(mail.from),
        to: [{ email: mail.to }],
        replyTo: parseAddress(mail.replyTo),
        subject: mail.subject,
        textContent: mail.text,
        ...(mail.html ? { htmlContent: mail.html } : {}),
        ...(mail.headers ? { headers: mail.headers } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Brevo: ${res.status} ${await res.text()}`);
    const body = (await res.json()) as { messageId?: string };
    return { id: body.messageId ?? null };
  }
  if (provider === "resend") {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("Set RESEND_API_KEY");
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: mail.from,
        to: [mail.to],
        reply_to: mail.replyTo,
        subject: mail.subject,
        text: mail.text,
        ...(mail.html ? { html: mail.html } : {}),
        ...(mail.headers ? { headers: mail.headers } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Resend: ${res.status} ${await res.text()}`);
    const body = (await res.json()) as { id?: string };
    return { id: body.id ?? null };
  }
  throw new Error(`Unknown EMAIL_PROVIDER ${provider}: use brevo, ses, smtp, resend or mailpit`);
}

/**
 * How many emails the scripts may send in a day (EMAIL_DAILY_CAP). The default, 150, covers a
 * full invitation run and keeps half of Brevo's free 300 a day for answer-bot replies, sign-in
 * codes and reports, which go through the same account.
 */
export function dailyCap(): number {
  const cap = Number(process.env.EMAIL_DAILY_CAP ?? 150);
  if (!Number.isInteger(cap) || cap < 1) throw new Error("EMAIL_DAILY_CAP must be a whole number");
  return cap;
}

/** Start of today in New Zealand, as an ISO timestamp, for counting today's sends. */
export function startOfNzDay(now = new Date()): string {
  const day = now.toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" }); // YYYY-MM-DD
  for (const offset of ["+13:00", "+12:00"]) {
    const d = new Date(`${day}T00:00:00${offset}`);
    if (d.toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" }) === day) {
      const before = new Date(d.getTime() - 1);
      if (before.toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" }) !== day) {
        return d.toISOString();
      }
    }
  }
  return new Date(`${day}T00:00:00+12:00`).toISOString();
}
