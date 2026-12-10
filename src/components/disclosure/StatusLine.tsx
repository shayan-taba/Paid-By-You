import type { ReactNode } from "react";
import { StatusBadge } from "@/components/disclosure/StatusBadge";
import { statusDetail } from "@/components/disclosure/statusText";
import type { InvitationView } from "@/lib/data/disclosure";

/** A status badge, with the date and any detail on the line below it. */
export function StatusLine({ inv, children }: { inv: InvitationView; children?: ReactNode }) {
  return (
    <>
      <span className="block">
        <StatusBadge state={inv.status} />
      </span>
      <span className="mt-1.5 block">
        {statusDetail(inv)}.{children}
      </span>
    </>
  );
}
