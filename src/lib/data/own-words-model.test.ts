import { describe, expect, it } from "vitest";
import type { InvitationView } from "@/lib/data/disclosure";
import { explainedShare, highlights, latestAsked, lineCount } from "./own-words-model";
import type { Answer } from "@/lib/validation/answer";

const inv = (periodEnd: string, source: "parliament" | "executive" = "parliament") =>
  ({
    invitationId: periodEnd + source,
    round: { source, periodStart: "2026-07-01", periodEnd },
    status: "answered",
    blocks: [
      { group: "travel", officialCents: 100000, outlier: false, outlierRule: null },
      {
        group: "accommodation_wellington",
        officialCents: 50000,
        outlier: false,
        outlierRule: null,
      },
      { group: "accommodation_other", officialCents: -2000, outlier: false, outlierRule: null },
    ],
    versions: [],
  }) as unknown as InvitationView;

const answer: Answer = {
  blocks: {
    travel: {
      entries: [
        { amount_cents: 60000, purpose: "electorate" },
        { amount_cents: 10000, purpose: "select_committee", detail: "Hearings in Dunedin" },
      ],
    },
    accommodation_wellington: { entries: [], arrangement: "owned" },
  },
};

describe("own words preview", () => {
  it("picks the newest Parliament quarter", () => {
    const list = [inv("2026-09-30"), inv("2026-12-31", "executive"), inv("2026-06-30")];
    expect(latestAsked(list)?.round.periodEnd).toBe("2026-09-30");
    expect(latestAsked([])).toBeUndefined();
  });

  it("measures what's explained against the positive figures only", () => {
    expect(explainedShare(inv("2026-09-30"), answer)).toEqual({
      official: 150000,
      explained: 120000,
      percent: 80,
    });
  });

  it("puts lines in their own words first, then the largest", () => {
    const h = highlights(answer);
    expect(h.map((x) => x.kind)).toEqual([
      "Select committee",
      "Electorate or constituency work",
      "Own home",
    ]);
    expect(h[0]!.words).toBe("Hearings in Dunedin");
    expect(lineCount(answer)).toBe(3);
  });
});
