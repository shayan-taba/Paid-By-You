import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import Typography from "@mui/material/Typography";
import { BackToOffice } from "@/components/disclosure/BackToOffice";
import { formatNzDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AddStaffForm, RemoveStaffButton } from "./TeamForms";

export const metadata: Metadata = { title: "Staff who can answer", robots: { index: false } };

/** Delegation on one page (ADR-003, design rule 4): the MP adds or removes staff. */
async function Team({ mpId }: { mpId: string }) {
  await connection();
  if (!/^[0-9a-f-]{36}$/.test(mpId)) notFound();
  const db = await createClient();
  const [{ data: isMp }, { data: mp }, { data: members }] = await Promise.all([
    db.rpc("is_mp_self", { target_mp: mpId }),
    db.from("mps_public").select("full_name").eq("id", mpId).maybeSingle(),
    db
      .from("office_members")
      .select("user_id, role, display_name, email, created_at")
      .eq("mp_id", mpId)
      .is("revoked_at", null)
      .order("created_at"),
  ]);
  if (!mp) notFound();
  const staff = (members ?? []).filter((m) => m.role === "staff");

  return (
    <>
      <BackToOffice className="mb-6" />
      <Typography variant="h1" gutterBottom>
        Staff who can answer for {mp.full_name}
      </Typography>
      <Typography className="mb-8 max-w-2xl" color="text.secondary">
        Staff sign in with their own address and a 6-digit code, and can save and submit answers.
        Public pages say answers were submitted by the MP&apos;s office, never by whom.
      </Typography>

      {staff.length ? (
        <ul className="m-0 mb-10 flex max-w-2xl list-none flex-col gap-3 p-0">
          {staff.map((s) => (
            <li
              key={s.user_id as string}
              className="flex items-center justify-between gap-4 rounded border border-[#D5D9DE] p-4"
            >
              <span>
                <span className="block font-semibold">{s.display_name ?? s.email}</span>
                <span className="block text-[0.9375rem] text-[#4A525C]">
                  {s.email} · added {formatNzDate(s.created_at as string)}
                </span>
              </span>
              {isMp && (
                <RemoveStaffButton
                  mpId={mpId}
                  userId={s.user_id as string}
                  name={(s.display_name ?? s.email) as string}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Typography className="mb-10">No staff added yet.</Typography>
      )}

      {isMp ? (
        <section aria-labelledby="add-heading">
          <Typography variant="h2" id="add-heading" gutterBottom>
            Add someone
          </Typography>
          <Typography className="mb-4 max-w-2xl" color="text.secondary">
            We&apos;ll email them to say you&apos;ve added them and how to sign in.
          </Typography>
          <AddStaffForm mpId={mpId} />
        </section>
      ) : (
        <Typography>Only the MP can add or remove staff.</Typography>
      )}
    </>
  );
}

export default function TeamPage({ params }: PageProps<"/office/team/[mpId]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      {params.then(({ mpId }) => (
        <Team mpId={mpId} />
      ))}
    </Suspense>
  );
}
