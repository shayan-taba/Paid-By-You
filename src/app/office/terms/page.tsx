import type { ReactNode } from "react";
import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { LinkButton } from "@/components/LinkButton";
import { pageMeta } from "@/lib/seo/meta";

export const metadata: Metadata = pageMeta({
  title: "Terms for MPs' offices",
  description: "How answers are published, changed and kept, in plain words.",
  path: "/office/terms",
});

const SECTIONS: { id: string; heading: string; points: ReactNode[] }[] = [
  {
    id: "publish",
    heading: "What we publish",
    points: [
      "Your answer exactly as you wrote it. We don't edit, shorten, summarise or add comment.",
      "It's shown next to the official figures and labelled as your office's own words.",
      "Online answers go live the moment you submit them. Emailed replies are entered by hand, so they can take a few days.",
      "Any amount you don't describe is shown as “not described by the office”, without comment.",
    ],
  },
  {
    id: "yours",
    heading: "Your words, your call",
    points: [
      "What you include is up to you, and your office is responsible for it.",
      "Readers look for specifics, so the more detail you give, the more your answer explains.",
      "Leave out anything that could put someone's safety or security at risk, such as upcoming travel, home addresses, or the names of family or staff.",
      <>
        In rare cases, such as a legal risk or someone else&apos;s private information, we may
        withdraw an answer. We never edit it instead. The withdrawal and its reason are shown
        publicly in the <AppLink href="/corrections">corrections log</AppLink>.
      </>,
    ],
  },
  {
    id: "changes",
    heading: "Changing your answer",
    points: [
      "You can update your answer as often as you like until the next quarter's questions go out. Each update becomes a new version, and earlier versions stay visible.",
      "Until then you can also withdraw it, with a short reason that's shown publicly.",
      "After that the quarter is closed. To fix a mistake, reply to the invitation email.",
      "Answers to past quarters stay published, with their full history.",
    ],
  },
  {
    id: "declining",
    heading: "Declining or not answering",
    points: [
      "You can decline instead of answering. The figures then show “Declined” for that quarter.",
      "If there's no answer by the deadline, they show “No response”.",
      "Both are shown plainly, without comment from us.",
      "You can still answer after the deadline. The answer is then marked as after the deadline.",
    ],
  },
  {
    id: "independent",
    heading: "Independent and even-handed",
    points: [
      "The site isn't connected to Parliament, the Parliamentary Service, any party or any MP.",
      "Every MP is asked the same questions, at the same time, under the same rules.",
      "The figures are published as the source publishes them. Corrections are dated and logged.",
    ],
  },
  {
    id: "data",
    heading: "Signing in and your data",
    points: [
      "Sign in with the MP's official address, or a staff address the MP has added, and a 6-digit code. There are no passwords.",
      "We never ask for a password, payment or bank details, and invitations never have attachments.",
      "The MP can add or remove staff at any time.",
      "Unsubmitted drafts are never published, and are deleted 90 days after a quarter closes. For staff we keep only their work email address, deleted 90 days after their access ends. Sign-in records are kept for 12 months.",
    ],
  },
];

/** The terms offices answer under, short enough to read before answering. */
export default function OfficeTermsPage() {
  return (
    <article className="max-w-3xl">
      <Typography variant="h1" gutterBottom>
        Terms for MPs&apos; offices
      </Typography>
      <Typography className="mb-6" color="text.secondary">
        How your answers are published, changed and kept. Last updated 11 December 2026.
      </Typography>

      <DisclosurePanel label="In short" className="mb-10">
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
          <li>Your answer is published exactly as written, labelled as your own words.</li>
          <li>You can update or withdraw it until the next quarter&apos;s questions go out.</li>
          <li>If you decline or don&apos;t answer, the page says so plainly, without comment.</li>
        </ul>
      </DisclosurePanel>

      <div className="flex flex-col gap-8">
        {SECTIONS.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-heading`} className="scroll-mt-6">
            <Typography variant="h2" id={`${s.id}-heading`} gutterBottom>
              {s.heading}
            </Typography>
            <ul className="m-0 flex list-disc flex-col gap-2 pl-5">
              {s.points.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section aria-labelledby="questions-heading" className="mt-10">
        <Typography variant="h2" id="questions-heading" gutterBottom>
          Questions
        </Typography>
        <Typography className="mb-4">
          Reply to the invitation email, or see{" "}
          <AppLink href="/about#who">who runs the site</AppLink>.
        </Typography>
        <LinkButton href="/office" variant="contained" className="min-h-11">
          Go to your office page
        </LinkButton>
      </section>
    </article>
  );
}
