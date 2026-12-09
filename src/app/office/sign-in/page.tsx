import { Suspense } from "react";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import { SignInForm } from "./SignInForm";

export const metadata = { title: "Sign in: MP offices" };

async function Form({ searchParams }: PageProps<"/office/sign-in">) {
  const { next } = await searchParams;
  return <SignInForm next={typeof next === "string" ? next : "/office"} />;
}

export default function SignInPage(props: PageProps<"/office/sign-in">) {
  return (
    <Container maxWidth="sm" className="py-12">
      <Typography variant="h4" component="h1" gutterBottom>
        Sign in for MP offices
      </Typography>
      <Typography className="mb-6" color="text.secondary">
        Use the MP&apos;s official address or a staff address the MP has delegated.
      </Typography>
      <Suspense>
        <Form {...props} />
      </Suspense>
    </Container>
  );
}
