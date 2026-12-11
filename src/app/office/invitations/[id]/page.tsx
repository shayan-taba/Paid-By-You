import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import Typography from "@mui/material/Typography";
import { BackToOffice } from "@/components/disclosure/BackToOffice";
import { AnswerBlocks } from "@/components/disclosure/AnswerBlocks";
import { StatusLine } from "@/components/disclosure/StatusLine";
import { TrustPanel } from "@/components/disclosure/TrustPanel";
import { getInvitation } from "@/lib/data/disclosure";
import { formatNzDate, formatPeriod } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { initialState, type FormState } from "@/lib/validation/answer-form";
import { AnswerForm } from "./AnswerForm";
import { WithdrawForm } from "./WithdrawForm";

export const metadata: Metadata = { title: "Answer form", robots: { index: false } };

async function Invitation({ id }: { id: string }) {
  await connection();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await createClient();
  const inv = await getInvitation(db, id);
  if (!inv) notFound();
  const [{ data: member }, { data: mp }, { data: draft }] = await Promise.all([
    db.rpc("is_office_member", { target_mp: inv.mpId }),
    db.from("mps_public").select("slug, full_name").eq("id", inv.mpId).single(),
    db.from("answer_drafts").select("content, updated_at").eq("invitation_id", id).maybeSingle(),
  ]);
  const period = formatPeriod(inv.round.periodStart, inv.round.periodEnd);

  if (!member) {
    return (
      <>
        <Typography variant="h1" gutterBottom>
          This address can&apos;t answer for {mp?.full_name ?? "this MP"}
        </Typography>
        <Typography className="max-w-2xl">
          Sign in with the MP&apos;s official address, or ask the MP to add you on their office
          page. You can also reply to the invitation email.
        </Typography>
      </>
    );
  }

  const latest = inv.versions[0];
  const latestAnswered = inv.versions.find((v) => v.kind === "answered");
  const draftNewer =
    draft && (!latest || new Date(draft.updated_at as string) > new Date(latest.submittedAt));
  const initial = initialState(
    inv.blocks,
    draftNewer ? (draft!.content as FormState) : (latestAnswered?.answer ?? null),
  );

  return (
    <>
      <BackToOffice className="mb-6" />
      <Typography variant="h1" gutterBottom>
        {mp?.full_name}: {period}
      </Typography>
      <Typography className="mb-1 max-w-2xl">
        <StatusLine inv={inv} />
      </Typography>
      <Typography className="mb-8 max-w-2xl" color="text.secondary">
        {inv.isOpen
          ? `You can answer, or update your answer, until the next quarter's invitations go out.${
              inv.status === "invited" && inv.round.deadlineAt
                ? ` Readers see "No response" after ${formatNzDate(inv.round.deadlineAt)}.`
                : ""
            }${draftNewer ? " Showing your saved draft." : ""}`
          : "This quarter is closed. For a correction, reply to the invitation email."}
      </Typography>

      <div className="flex flex-col gap-10">
        {inv.isOpen ? (
          <AnswerForm
            invitationId={inv.invitationId}
            blocks={inv.blocks}
            info={inv.info}
            adjustments={inv.adjustments}
            parliament={inv.round.source === "parliament"}
            initial={initial}
            hasAnswer={!!latestAnswered}
            closesAt={inv.round.closesAt}
            aside={<TrustPanel />}
          />
        ) : (
          <div className="max-w-xl">
            <TrustPanel />
          </div>
        )}
        <div className="min-w-0 lg:max-w-[calc(100%-20rem)]">
          {inv.versions.length > 0 && (
            <section aria-labelledby="history-heading" className="mt-2">
              <Typography variant="h2" id="history-heading" gutterBottom>
                Published versions
              </Typography>
              <ol className="m-0 flex list-none flex-col gap-6 p-0">
                {inv.versions.map((v, i) => (
                  <li key={v.id} className="rounded border border-[#D5D9DE] p-4">
                    <p className="mt-0 font-semibold">
                      Version {v.version}, {formatNzDate(v.submittedAt)}
                      {v.kind === "declined" && ": declined to answer"}
                      {v.channel === "email" && " (from an emailed reply)"}
                      {v.withdrawnAt &&
                        `. Withdrawn ${formatNzDate(v.withdrawnAt)}: ${v.withdrawnReason}`}
                    </p>
                    {v.kind === "answered" && (
                      <AnswerBlocks
                        blocks={inv.blocks}
                        answer={v.answer}
                        adjustments={inv.adjustments}
                      />
                    )}
                    {i === 0 && v.kind === "answered" && !v.withdrawnAt && inv.isOpen && (
                      <div className="mt-4">
                        <WithdrawForm invitationId={inv.invitationId} answerId={v.id} />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
      <BackToOffice className="mt-12" />
    </>
  );
}

export default function InvitationPage({ params }: PageProps<"/office/invitations/[id]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      {params.then(({ id }) => (
        <Invitation id={id} />
      ))}
    </Suspense>
  );
}
