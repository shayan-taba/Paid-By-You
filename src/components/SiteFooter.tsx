import { ExternalLink } from "@/components/ExternalLink";
import { AppLink } from "@/components/AppLink";
import { donateUrl, sourceCodeUrl } from "@/lib/source-url";

type FooterLink = { label: string; href: string };
type FooterGroup = { id: string; heading: string; links: FooterLink[] };

/** The licence the Member Terms data is published under. */
export const CC_BY_URL = "https://creativecommons.org/licenses/by/4.0/";

/**
 * The footer's link groups. Optional links (donations, source code) are left out when their
 * setting is blank, so a group never shows a dead link.
 */
export function footerGroups(opts: {
  donate: string | null;
  source: string | null;
}): FooterGroup[] {
  return [
    {
      id: "about",
      heading: "About",
      links: [
        { label: "How it works", href: "/about" },
        { label: "Method", href: "/method" },
        { label: "Corrections", href: "/corrections" },
        { label: "Who runs it", href: "/about#who" },
      ],
    },
    {
      id: "data",
      heading: "Data",
      links: [
        { label: "Download the data", href: "/data" },
        { label: "Who answered", href: "/responses" },
        { label: "Compare MPs", href: "/compare" },
        { label: "Sources and licences", href: "/method#sources" },
      ],
    },
    {
      id: "offices",
      heading: "For MP offices",
      links: [
        { label: "Sign in", href: "/office/sign-in" },
        { label: "How answering works", href: "/about#offices" },
        { label: "Terms for offices", href: "/office/terms" },
      ],
    },
    {
      id: "support",
      heading: "Support",
      links: [
        ...(opts.donate ? [{ label: "Buy me a coffee", href: opts.donate }] : []),
        { label: "How it's funded", href: "/about#funding" },
        ...(opts.source ? [{ label: "Source code", href: opts.source }] : []),
      ],
    },
  ];
}

/** A small envelope, drawn like the site's other line icons. */
function MailIcon() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

export function SiteFooter() {
  const groups = footerGroups({ donate: donateUrl(), source: sourceCodeUrl() });
  const contact = process.env.DISCLOSURE_CONTACT;
  return (
    <footer className="mt-16 border-t border-[#D5D9DE] bg-[#F4F5F7]">
      <div className="mx-auto max-w-5xl px-4 py-8 text-sm text-[#4A525C]">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div className="col-span-2 md:col-span-1">
            <p className="mt-0 mb-1 font-semibold text-[#1B1F24]">Paid By You</p>
            <p className="m-0 max-w-xs">
              Independent. Not affiliated with Parliament, any party or any MP.
            </p>
            {contact && (
              <p className="mt-3 mb-0">
                <AppLink
                  href={`mailto:${contact}`}
                  underline="hover"
                  color="inherit"
                  className="inline-flex items-center gap-1.5 break-all"
                >
                  <MailIcon />
                  {contact}
                </AppLink>
              </p>
            )}
          </div>
          <nav aria-label="Footer" className="contents">
            {groups.map((g) => (
              <div key={g.id}>
                <h2
                  id={`footer-${g.id}`}
                  className="mt-0 mb-2 text-[0.8125rem] font-semibold tracking-wide text-[#1B1F24] uppercase"
                >
                  {g.heading}
                </h2>
                <ul
                  aria-labelledby={`footer-${g.id}`}
                  className="m-0 flex list-none flex-col gap-1.5 p-0"
                >
                  {g.links.map((l) => (
                    <li key={l.label}>
                      <AppLink href={l.href} underline="hover" color="inherit">
                        {l.label}
                      </AppLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <p className="mt-8 mb-0 border-t border-[#D5D9DE] pt-4 text-[0.8125rem]">
          Expense figures are from the Parliamentary Service and the Department of Internal Affairs,
          shown as published. Member records use Parliamentary Service data, licensed{" "}
          <span className="whitespace-nowrap">
            <ExternalLink href={CC_BY_URL}>CC BY 4.0</ExternalLink>.
          </span>{" "}
          <AppLink href="/method#sources">All sources and licences</AppLink>
        </p>
      </div>
    </footer>
  );
}
