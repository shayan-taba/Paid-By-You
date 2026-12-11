import { Suspense } from "react";
import { connection } from "next/server";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { ContinueAs, type SignedInAccount } from "./ContinueAs";
import { SignInForm } from "./SignInForm";

export const metadata = { title: "Sign in: MP offices" };

/** Who is signed in already, if anyone: their name and the offices they answer for. */
async function signedInAccount(): Promise<SignedInAccount | null> {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) return null;

  const { data: memberships } = await db
    .from("office_members")
    .select("mp_id, role, display_name")
    .eq("user_id", data.claims.sub)
    .is("revoked_at", null);
  const mpIds = (memberships ?? []).map((m) => m.mp_id as string);
  const { data: mps } = mpIds.length
    ? await db.from("mps_public").select("id, full_name").in("id", mpIds)
    : { data: [] };
  const mpName = (id: unknown): string | null =>
    (mps?.find((x) => x.id === id)?.full_name as string | undefined) ?? null;

  // The MP's own name for the MP; the name the MP gave for staff.
  const self = memberships?.find((m) => m.role === "mp");
  const name =
    (self ? mpName(self.mp_id) : null) ??
    ((memberships?.find((m) => m.display_name)?.display_name as string | undefined) || null);
  return {
    name,
    email: String(data.claims.email ?? ""),
    offices: (memberships ?? [])
      .map((m) => mpName(m.mp_id))
      .filter((n): n is string => !!n)
      .map((n) => `${n}'s office`),
  };
}

async function Form({ searchParams }: PageProps<"/office/sign-in">) {
  await connection();
  const next = safeNext((await searchParams).next);
  const account = await signedInAccount();
  if (account) return <ContinueAs account={account} next={next} />;
  return (
    <>
      <Typography className="mb-6" color="text.secondary">
        Use the MP&apos;s official address or a staff address the MP has delegated.
      </Typography>
      <SignInForm next={next} />
    </>
  );
}

export default function SignInPage(props: PageProps<"/office/sign-in">) {
  return (
    <Container maxWidth="sm" className="py-12">
      <Typography variant="h4" component="h1" gutterBottom>
        Sign in for MP offices
      </Typography>
      <Suspense>
        <Form {...props} />
      </Suspense>
      <Typography className="mt-6" variant="body2" color="text.secondary">
        Your answers are published exactly as written, and you can update them until the next
        quarter&apos;s questions go out. <AppLink href="/office/terms">Terms for offices</AppLink>
      </Typography>
    </Container>
  );
}
