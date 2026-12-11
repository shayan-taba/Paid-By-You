import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { LinkButton } from "@/components/LinkButton";
import { StatusLine } from "@/components/disclosure/StatusLine";
import { TrustPanel } from "@/components/disclosure/TrustPanel";
import { getInvitation, type InvitationView } from "@/lib/data/disclosure";
import { formatPeriod } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "Your office", robots: { index: false } };

async function OfficeHome() {
  await connection();
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) redirect("/office/sign-in");
  const me = data.claims.sub;

  const { data: memberships } = await db
    .from("office_members")
    .select("mp_id, role")
    .eq("user_id", me)
    .is("revoked_at", null);
  const mpIds = (memberships ?? []).map((m) => m.mp_id as string);
  const [{ data: mps }, { data: rows }] = await Promise.all([
    db.from("mps_public").select("id, slug, full_name").in("id", mpIds),
    db
      .from("invitation_status")
      .select("invitation_id, mp_id, period_start")
      .in("mp_id", mpIds)
      .order("period_start", { ascending: false })
      .limit(40),
  ]);
  const invitations = (
    await Promise.all((rows ?? []).map((r) => getInvitation(db, r.invitation_id as string)))
  ).filter((v): v is InvitationView => !!v);

  return (
    <>
      <Typography className="mb-8" color="text.secondary">
        Signed in as {String(data.claims.email)}.
      </Typography>
      {!mpIds.length && (
        <Typography className="mb-8 max-w-2xl">
          This address isn&apos;t set up to answer for an MP. Sign in with the MP&apos;s official
          address, or ask the MP to add you.
        </Typography>
      )}
      {(memberships ?? []).map((m) => {
        const mp = mps?.find((x) => x.id === m.mp_id);
        const mine = invitations.filter((i) => i.mpId === m.mp_id);
        return (
          <section key={m.mp_id as string} className="mb-10" aria-labelledby={`office-${m.mp_id}`}>
            <Typography variant="h2" id={`office-${m.mp_id}`} gutterBottom>
              {mp?.full_name}&apos;s office
            </Typography>
            {mine.length ? (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {mine.map((i) => (
                  <li
                    key={i.invitationId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#D5D9DE] p-4"
                  >
                    <div>
                      <p className="m-0 font-semibold">
                        {formatPeriod(i.round.periodStart, i.round.periodEnd)}
                      </p>
                      <p className="m-0 text-[0.9375rem] text-[#4A525C]">
                        <StatusLine inv={i}>
                          {!i.isOpen && " Closed: to correct it, reply to the invitation email."}
                        </StatusLine>
                      </p>
                    </div>
                    <AppLink href={`/office/invitations/${i.invitationId}`}>
                      {i.isOpen
                        ? i.versions.some((v) => v.kind === "answered")
                          ? "View or update"
                          : "Answer"
                        : "View"}
                    </AppLink>
                  </li>
                ))}
              </ul>
            ) : (
              <Typography>No invitations yet.</Typography>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {m.role === "mp" && (
                <LinkButton
                  href={`/office/team/${m.mp_id}`}
                  variant="outlined"
                  className="min-h-11"
                >
                  Staff who can answer for you
                </LinkButton>
              )}
              {mp && (
                <LinkButton href={`/mps/${mp.slug}`} variant="outlined" className="min-h-11">
                  View public page
                </LinkButton>
              )}
            </div>
            {m.role !== "mp" && (
              <p className="mt-3 mb-0 text-[0.9375rem] text-[#4A525C]">
                You were added by the MP. They can remove your access at any time.
              </p>
            )}
          </section>
        );
      })}
      <form action={signOut}>
        <Button type="submit" variant="outlined" className="min-h-11">
          Sign out
        </Button>
      </form>
    </>
  );
}

export default function OfficePage() {
  return (
    <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <Typography variant="h1" gutterBottom>
          Your office
        </Typography>
        <Suspense fallback={<Typography>Loading…</Typography>}>
          <OfficeHome />
        </Suspense>
      </div>
      <TrustPanel />
    </div>
  );
}
