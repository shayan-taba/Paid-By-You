import type { ReactNode } from "react";
import { AppLink } from "@/components/AppLink";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";

/** Line icons for the points, drawn like the disclosure icon (24px grid, 2px stroke). */
const ICONS = {
  // A balance: independent and even-handed.
  independent: (
    <path d="M12 4v16M8 20h8M5 7h14M5 7l-2.5 6a2.5 2.5 0 0 0 5 0L5 7zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0L19 7z" />
  ),
  // A circle with a line: declining, shown as it is.
  decline: <path d="M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM8 12h8" />,
  // A page with lines: published as written.
  published: (
    <path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v4h4M9 12h6M9 16h6" />
  ),
  // An envelope.
  email: (
    <path d="M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM3 7l9 6 9-6" />
  ),
  // A padlock.
  safe: (
    <path d="M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V8a4 4 0 0 1 8 0v3" />
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
} as const;

function Icon({
  name,
  size = 20,
  className,
}: {
  name: keyof typeof ICONS;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap="round"
      className={`shrink-0 ${className ?? ""}`}
    >
      {ICONS[name]}
    </svg>
  );
}

function Point({
  icon,
  label,
  children,
}: {
  icon: keyof typeof ICONS;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <Icon name={icon} className="mt-0.5 text-[#5B3A84]" />
      <div>
        <dt className="font-semibold text-[#1F2328]">{label}</dt>
        <dd className="m-0 text-[#4A525C]">{children}</dd>
      </div>
    </div>
  );
}

const LINK_ROW =
  "flex min-h-11 items-center justify-between gap-3 px-4 py-2 font-semibold !text-[#5B3A84] !no-underline hover:bg-[#F5F1FA] hover:!underline focus-visible:bg-[#F5F1FA]";

/**
 * Who runs the site and what happens to answers, on every page an office uses (design rule 5).
 * Short labelled points to scan, then each link as its own row, so nothing hides mid-sentence.
 */
export function TrustPanel() {
  const contact = process.env.DISCLOSURE_CONTACT;
  return (
    <aside
      aria-labelledby="about-request-heading"
      className="overflow-hidden rounded-lg border border-[#8E79B0] bg-white text-[0.9375rem] leading-snug shadow-[0_1px_3px_rgba(91,58,132,0.12)]"
    >
      <p
        id="about-request-heading"
        className="m-0 flex items-center gap-2 bg-gradient-to-r from-[#5B3A84] to-[#6E4C99] px-4 py-2.5 font-semibold text-white"
      >
        <DisclosureIcon glyph="invited" size={22} />
        About this request
      </p>

      <dl className="m-0 flex flex-col gap-4 bg-[#F5F1FA] p-4">
        <Point icon="independent" label="Independent">
          Not part of Parliament or any party. Every MP gets the same questions.
        </Point>
        <Point icon="decline" label="Declining">
          You can decline instead. The MP&apos;s page then shows &ldquo;Declined&rdquo; for this
          quarter.
        </Point>
        <Point icon="published" label="Published as written">
          Your answer appears next to the figures as soon as you submit. We never edit it.
        </Point>
        <Point icon="email" label="Email works too">
          You can reply to the invitation email instead of using the form.
        </Point>
        <Point icon="safe" label="Nothing sensitive">
          We never ask for a password, payment or bank details.
        </Point>
      </dl>

      <ul className="m-0 list-none border-t border-[#D9CFE8] p-0">
        <li>
          <AppLink href="/office/terms" className={LINK_ROW}>
            Terms for offices
            <Icon name="arrow" size={16} />
          </AppLink>
        </li>
        <li className="border-t border-[#EEE8F5]">
          <AppLink href="/about" className={LINK_ROW}>
            Who runs the site
            <Icon name="arrow" size={16} />
          </AppLink>
        </li>
        {contact && (
          <li className="border-t border-[#EEE8F5]">
            <a href={`mailto:${contact}`} className={LINK_ROW}>
              <span className="min-w-0 break-words">
                <span className="block text-[0.8125rem] font-normal text-[#4A525C]">
                  Questions? Email us
                </span>
                {contact}
              </span>
              <Icon name="arrow" size={16} />
            </a>
          </li>
        )}
      </ul>
    </aside>
  );
}
