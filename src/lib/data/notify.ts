/**
 * Emails a report to me through the configured provider (src/lib/mailer.ts, Brevo by
 * default). Without REPORT_EMAIL, or without the provider's settings, it only logs, so local
 * runs and forks work without an account.
 */
import { sendMail } from "../mailer";

export type Report = { subject: string; text: string };

export async function sendReport(
  report: Report,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const to = process.env.REPORT_EMAIL;
  const from = process.env.REPORT_FROM || process.env.DISCLOSURE_FROM;
  if (!to || !from) {
    console.warn(
      `[report not emailed: REPORT_EMAIL or REPORT_FROM unset]\n${report.subject}\n${report.text}`,
    );
    return false;
  }
  try {
    await sendMail(
      { from, to, replyTo: to, subject: `[Paid By You] ${report.subject}`, text: report.text },
      fetchImpl,
    );
    return true;
  } catch (err) {
    console.error(`Report email failed: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}
