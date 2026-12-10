import type { ReactNode } from "react";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";

/**
 * The disclosure's signature: a solid plum header with the speech-bubble icon, over a plum
 * tinted panel. Everything that is about MPs explaining their figures sits in one of these,
 * so readers learn to spot it anywhere on the site.
 */
export function DisclosurePanel({
  label,
  aside,
  children,
  className = "",
  id,
}: {
  label: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={`overflow-hidden rounded-lg border border-[#8E79B0] shadow-[0_1px_3px_rgba(91,58,132,0.12)] ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-gradient-to-r from-[#5B3A84] to-[#6E4C99] px-4 py-2.5 text-white">
        <span className="flex items-center gap-2 font-semibold">
          <DisclosureIcon size={24} />
          {label}
        </span>
        {aside && <span className="text-[0.875rem]">{aside}</span>}
      </div>
      <div className="bg-[#F5F1FA] p-4 sm:p-5">{children}</div>
    </div>
  );
}
