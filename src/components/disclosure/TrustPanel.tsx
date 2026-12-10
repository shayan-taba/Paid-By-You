import { AppLink } from "@/components/AppLink";

/** Who runs the site and what happens to answers, on every page an office uses (design rule 5). */
export function TrustPanel() {
  const contact = process.env.DISCLOSURE_CONTACT;
  return (
    <aside
      aria-label="About this request"
      className="rounded border border-[#D5D9DE] p-5 text-[0.9375rem] leading-relaxed"
    >
      <p className="mt-0 font-semibold">About this request</p>
      <p>
        Paid By You is an independent site that publishes MPs&apos; official expense figures next to
        MPs&apos; own explanations.{" "}
        <AppLink href="/about">Who runs it and how answers are used</AppLink>.
      </p>
      <p>
        Answers are published next to the figures as soon as they&apos;re submitted. Answering is
        voluntary, and this is not a request under the Official Information Act.
      </p>
      <p>
        You can also simply reply to the invitation email instead.
        {contact && (
          <>
            {" "}
            Questions: <a href={`mailto:${contact}`}>{contact}</a>.
          </>
        )}
      </p>
      <p className="mb-0">We never ask for a password, payment or bank details.</p>
    </aside>
  );
}
