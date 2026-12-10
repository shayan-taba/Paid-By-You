import type { ReactNode } from "react";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";

/** The MP's office's own statement, set apart from the official figures. */
export function OwnWords({
  children,
  meta,
  label = "In the office's own words",
  className = "",
}: {
  children: ReactNode;
  meta?: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <DisclosurePanel label={label} className={className}>
      {meta && <p className="mt-0 mb-4 text-[0.9375rem] text-[#1B1F24]">{meta}</p>}
      {children}
    </DisclosurePanel>
  );
}
