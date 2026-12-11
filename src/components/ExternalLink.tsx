import Link, { type LinkProps } from "@mui/material/Link";

/** True for a link that leaves the site (http or https on another host). */
export function isExternal(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

/**
 * A link to another site: opens in a new tab, so the reader keeps their place here. Shows a
 * small arrow, and tells screen readers it opens a new tab.
 */
export function ExternalLink({ children, ...props }: LinkProps & { href: string }) {
  return (
    <Link target="_blank" rel="noopener noreferrer" {...props}>
      {children} <span className="sr-only">(opens in a new tab)</span>
      <span aria-hidden="true" className="inline-block text-[0.8em]">
        ↗
      </span>
    </Link>
  );
}
