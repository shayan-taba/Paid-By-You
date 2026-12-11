import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <article className="max-w-2xl">
      <Typography variant="h1" gutterBottom>
        Page not found
      </Typography>
      <Typography className="mb-6">
        There&apos;s no page at this address. If you followed a link to an MP or a quarter, the
        address may have a typo, or the figures may not be published yet.
      </Typography>
      <ul className="flex flex-col gap-2">
        <li>
          <AppLink href="/mps">Find an MP</AppLink>
        </li>
        <li>
          <AppLink href="/mps/former">Former MPs</AppLink>
        </li>
        <li>
          <AppLink href="/responses">Who answered</AppLink>
        </li>
        <li>
          <AppLink href="/">Home</AppLink>
        </li>
      </ul>
    </article>
  );
}
