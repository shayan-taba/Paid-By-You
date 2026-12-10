import { AppLink } from "@/components/AppLink";

/** A small link to the part of /method that explains a derived figure. */
export function MethodLink({
  anchor,
  children = "How we calculate this",
}: {
  anchor: "explained" | "flags" | "responses" | "elections" | "categories";
  children?: string;
}) {
  return (
    <AppLink href={`/method#${anchor}`} className="inline-flex items-center gap-1 text-[0.875rem]">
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
      {children}
    </AppLink>
  );
}
