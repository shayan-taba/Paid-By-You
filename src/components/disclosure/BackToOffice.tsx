import { LinkButton } from "@/components/LinkButton";

/** A clear way back to the office's list of quarters, at the top and foot of long pages. */
export function BackToOffice({ className }: { className?: string }) {
  return (
    <div className={className}>
      <LinkButton href="/office" variant="outlined" className="min-h-11">
        ← Back to your office
      </LinkButton>
    </div>
  );
}
