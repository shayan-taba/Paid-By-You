import { Suspense } from "react";
import { redirect } from "next/navigation";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import { createClient } from "@/lib/supabase/server";

async function OfficeHome() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/office/sign-in");

  return (
    <Typography>
      Signed in as {String(data.claims.email)}. The answer form is coming soon.
    </Typography>
  );
}

export default function OfficePage() {
  return (
    <Container maxWidth="md" className="py-12">
      <Typography variant="h4" component="h1" gutterBottom>
        MP office portal
      </Typography>
      <Suspense fallback={<Typography>Loading…</Typography>}>
        <OfficeHome />
      </Suspense>
    </Container>
  );
}
