import { AppLink } from "@/components/AppLink";

/** Where a source's rules are published, for readers who want to know what MPs can claim. */
export function RulesLink({ rules }: { rules: { href: string; label: string } }) {
  return (
    <AppLink href={rules.href} className="inline-flex items-center gap-1 text-[0.875rem]">
      <svg
        width={14}
        height={14}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6M12 7.5v.5" />
      </svg>
      {rules.label}
    </AppLink>
  );
}
