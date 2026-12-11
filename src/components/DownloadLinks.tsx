import type { ReactNode } from "react";
import Link from "@mui/material/Link";
import { AppLink } from "@/components/AppLink";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";

/** A tray with a down arrow: "download". */
export function DownloadIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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
      <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
    </svg>
  );
}

export type DownloadLink = {
  href: string;
  label: string;
  /** An office's own words: marked with the disclosure's icon and colour (ADR-007). */
  voice?: boolean;
  /** A page, not a file. */
  page?: true;
};

/**
 * One line of CSV downloads (charter J1). Files are plain links with the download attribute,
 * so they never prefetch and work without JavaScript.
 */
export function DownloadLinks({
  lead,
  links,
  className = "",
}: {
  lead: ReactNode;
  links: DownloadLink[];
  className?: string;
}) {
  return (
    <p
      className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem] text-[#4A525C] ${className}`}
    >
      <DownloadIcon />
      <span>{lead}</span>
      {links.map((l, i) => (
        <span key={l.href} className="inline-flex items-center gap-1">
          {l.page ? (
            <AppLink href={l.href}>{l.label}</AppLink>
          ) : (
            <Link
              href={l.href}
              download
              className={l.voice ? "inline-flex items-center gap-1 text-[#5B3A84]" : undefined}
              sx={l.voice ? { color: "#5B3A84" } : undefined}
            >
              {l.voice && <DisclosureIcon size={14} />}
              {l.label}
            </Link>
          )}
          {i < links.length - 1 && <span aria-hidden="true">·</span>}
        </span>
      ))}
    </p>
  );
}
