import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import Typography from "@mui/material/Typography";
import { signOut } from "@/app/office/actions";
import { SignInForm } from "@/app/office/sign-in/SignInForm";
import { LinkButton } from "@/components/LinkButton";
import { QuestionPreview } from "@/components/disclosure/QuestionPreview";
import { statusText } from "@/components/disclosure/statusText";
import { TrustPanel } from "@/components/disclosure/TrustPanel";
import { getInvitationForToken } from "@/lib/data/disclosure";
import { formatNzDate, formatPeriod } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// The link token is a secret: keep it out of search engines and other sites' logs.
export const metadata: Metadata = {
  title: "Questions about your expenses",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function Invitation({ token }: { token: string }) {
  await connection();
  const inv = await getInvitationForToken(token);
  if (!inv) {
    return (
      <>
        <Typography variant="h1" gutterBottom>
          This link no longer works
        </Typography>
        <Typography className="max-w-2xl">
          Invitation links work until the next quarter&apos;s invitations go out. If your office
          still wants to answer or correct an answer, reply to the invitation email and we&apos;ll
          help.
        </Typography>
      </>
    );
  }

  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  const email = claims?.claims?.email ? String(claims.claims.email) : null;
  const { data: member } = claims?.claims
    ? await db.rpc("is_office_member", { target_mp: inv.mpId })
    : { data: false };
  const period = formatPeriod(inv.round.periodStart, inv.round.periodEnd);
  const formUrl = `/office/invitations/${inv.invitationId}`;

  return (
    <>
      <Typography variant="h1" gutterBottom>
        {inv.mp.full_name}: your {period} expenses
      </Typography>
      <Typography className="mb-2 max-w-2xl">
        Parliament has published these figures, and they&apos;re on the site. You&apos;re invited to
        explain them in your own words, beside the official figures.
      </Typography>
      <Typography className="mb-8 max-w-2xl" color="text.secondary">
        {statusText(inv)}.
        {inv.round.deadlineAt &&
          inv.status === "invited" &&
          ` Readers see "No response" after ${formatNzDate(inv.round.deadlineAt)}.`}
      </Typography>

      <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="questions-heading">
          <Typography variant="h2" id="questions-heading" gutterBottom>
            Your figures and the questions
          </Typography>
          <QuestionPreview
            blocks={inv.blocks}
            info={inv.info}
            adjustments={inv.adjustments}
            parliament={inv.round.source === "parliament"}
          />
        </section>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="answer-heading" className="rounded bg-[#F4F5F7] p-5">
            <Typography variant="h3" component="h2" id="answer-heading" gutterBottom>
              Answer online
            </Typography>
            {email && (
              <form action={signOut} className="mb-4 text-[0.9375rem]">
                {member
                  ? `You're already signed in as ${email}, so there's no code to enter.`
                  : `You're signed in as ${email}, which can't answer for this MP.`}{" "}
                <button
                  type="submit"
                  className="cursor-pointer border-0 bg-transparent p-0 text-[#1D4F73] underline"
                >
                  Not you? Sign out
                </button>
              </form>
            )}
            {member ? (
              <LinkButton href={formUrl} variant="contained" fullWidth>
                Open the answer form
              </LinkButton>
            ) : (
              <>
                <Typography variant="body2" className="mb-4">
                  To save or submit, use the MP&apos;s official address or a staff address the MP
                  has added. We&apos;ll email a 6-digit code. There&apos;s no account or password.
                </Typography>
                <SignInForm next={formUrl} />
              </>
            )}
          </section>
          <TrustPanel />
        </div>
      </div>
    </>
  );
}

export default function RespondPage({ params }: PageProps<"/respond/[token]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      {params.then(({ token }) => (
        <Invitation token={token} />
      ))}
    </Suspense>
  );
}
