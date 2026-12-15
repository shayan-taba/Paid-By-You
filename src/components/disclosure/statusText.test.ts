import { describe, expect, it } from "vitest";
import type { InvitationView } from "@/lib/data/disclosure";
import { statusDetail, statusText } from "./statusText";

const view = (over: Partial<InvitationView>): InvitationView =>
  ({
    invitationId: "i",
    mpId: "m",
    round: { deadlineAt: "2027-05-20T11:59:59Z" },
    status: "withdrawn",
    isOpen: true,
    blocks: [],
    info: [],
    adjustments: [],
    versions: [],
    ...over,
  }) as InvitationView;

describe("withdrawn statuses", () => {
  it("shows the office's note, when it gave one, with no answer left in public", () => {
    const v = view({
      withdrawal: {
        at: "2027-05-05T00:00:00Z",
        note: "A corrected one follows.",
        bySite: false,
        siteReason: null,
      },
    });
    expect(statusText(v)).toBe("Answer withdrawn on 5 May 2027: A corrected one follows.");
    expect(statusDetail(v)).toBe("On 5 May 2027: A corrected one follows.");
  });

  it("needs no note from the office", () => {
    const v = view({
      withdrawal: { at: "2027-05-05T00:00:00Z", note: null, bySite: false, siteReason: null },
    });
    expect(statusText(v)).toBe("Answer withdrawn on 5 May 2027");
  });

  it("gives the site's reason category", () => {
    const v = view({
      status: "withdrawn_by_site",
      withdrawal: {
        at: "2027-05-05T00:00:00Z",
        note: null,
        bySite: true,
        siteReason: "third_party_privacy",
      },
    });
    expect(statusText(v)).toBe(
      "Answer withdrawn by the site on 5 May 2027, for a third party's private information",
    );
  });
});
