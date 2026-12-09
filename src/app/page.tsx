import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";

export default function Home() {
  return (
    <div className="max-w-2xl">
      <Typography variant="h1" gutterBottom>
        What New Zealand MPs spend on travel and accommodation
      </Typography>
      <Typography className="mb-4">
        Every quarter, the Parliamentary Service publishes each MP&apos;s travel and accommodation
        costs, and the Department of Internal Affairs publishes ministers&apos;. This site shows
        those figures for each MP, quarter by quarter, as they were published.
      </Typography>
      <Typography className="mb-8">
        MPs&apos; offices can add a short explanation alongside their figures. Answering is
        voluntary.
      </Typography>
      <ul className="space-y-2">
        <li>
          <AppLink href="/mps">Browse current MPs</AppLink>
        </li>
        <li>
          <AppLink href="/mps/former">Browse former MPs</AppLink>
        </li>
        <li>
          <AppLink href="/office/sign-in">MP office sign-in</AppLink>
        </li>
      </ul>
    </div>
  );
}
