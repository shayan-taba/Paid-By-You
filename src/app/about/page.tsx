import type { Metadata } from "next";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";

export const metadata: Metadata = { title: "About" };

/** Who runs the site and how answers are used (ADR-002 trust measures). */
export default function AboutPage() {
  const contact = process.env.DISCLOSURE_CONTACT;
  return (
    <article className="max-w-3xl">
      <Typography variant="h1" gutterBottom>
        About Paid By You
      </Typography>
      <Typography className="mb-4">
        Paid By You is an independent site that shows New Zealanders how much public money their MPs
        spend on travel and accommodation, with each MP&apos;s own explanation next to the official
        figures. It isn&apos;t connected to Parliament, any party or any MP.
      </Typography>

      <Typography variant="h2" gutterBottom className="mt-8">
        Where the figures come from
      </Typography>
      <Typography className="mb-4">
        The Parliamentary Service publishes each MP&apos;s expenses every quarter, and the
        Department of Internal Affairs publishes ministers&apos;. Every figure here links to the
        file it came from. We don&apos;t change figures; corrections are dated.
      </Typography>

      <Typography variant="h2" gutterBottom className="mt-8">
        How MPs&apos; answers are used
      </Typography>
      <ul className="mb-4 pl-5 leading-relaxed">
        <li>
          Each quarter, every sitting MP is invited to explain their Parliamentary Service figures.
          Answering is voluntary, and it is not a request under the Official Information Act.
        </li>
        <li>
          Answers are published next to the figures as soon as they&apos;re submitted, labelled as
          the office&apos;s own statement and dated. MPs who haven&apos;t answered within 21 days
          are shown as &quot;No response&quot;.
        </li>
        <li>
          An office can update its answer until the next quarter&apos;s invitations go out. Every
          earlier version stays visible.
        </li>
        <li>
          Any part of a figure the office doesn&apos;t describe is shown as &quot;not described by
          the office&quot;. We never rank MPs or score their answers.
        </li>
        <li>
          Ministers aren&apos;t currently asked about the figures the Department of Internal Affairs
          publishes for them.
        </li>
      </ul>

      <Typography variant="h2" gutterBottom className="mt-8">
        For MP offices
      </Typography>
      <Typography className="mb-4">
        Invitations come from the same sender every quarter, with no attachments. Sign-in uses the
        MP&apos;s official address, or a staff address the MP has added, and a 6-digit code. We
        never ask for a password, payment or bank details.
      </Typography>

      <Typography variant="h2" gutterBottom className="mt-8">
        Contact and source code
      </Typography>
      <Typography>
        {contact && (
          <>
            Write to <Link href={`mailto:${contact}`}>{contact}</Link>.{" "}
          </>
        )}
        The site&apos;s code is open source under the AGPL-3.0 licence.
      </Typography>
    </article>
  );
}
