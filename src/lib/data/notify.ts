/**
 * Emails a report to me through Resend's HTTP API (free tier: 3,000 emails a month,
 * 100 a day). Without RESEND_API_KEY and REPORT_EMAIL it only logs, so local runs and
 * forks work without an account.
 *
 * Until a domain is verified in Resend, the sender must be onboarding@resend.dev and
 * Resend only delivers to the address the account was created with, which is all I need.
 */
export type Report = { subject: string; text: string };

export async function sendReport(
  report: Report,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.REPORT_EMAIL;
  const from = process.env.REPORT_FROM ?? "Paid For You <onboarding@resend.dev>";
  if (!key || !to) {
    console.warn(
      `[report not emailed: RESEND_API_KEY or REPORT_EMAIL unset]\n${report.subject}\n${report.text}`,
    );
    return false;
  }
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `[Paid For You] ${report.subject}`,
      text: report.text,
    }),
  });
  if (!res.ok) {
    console.error(`Report email failed: ${res.status} ${await res.text()}`);
    return false;
  }
  return true;
}
