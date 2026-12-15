import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Block } from "@/lib/data/disclosure";
import { AnswerBlocks } from "./AnswerBlocks";

afterEach(cleanup);

const blocks: Block[] = [
  {
    group: "travel",
    officialCents: 300000,
    outlier: false,
    outlierRule: null,
    parts: [
      { part: "domestic", officialCents: -200000, vipCents: 0 },
      { part: "international", officialCents: 500000, vipCents: 0 },
    ],
  },
];

describe("AnswerBlocks with refunds", () => {
  it("shows what the office said about a refund, beside the negative figure", () => {
    render(
      <AnswerBlocks
        blocks={blocks}
        adjustments={[{ group: "accommodation_wellington", officialCents: -1980000 }]}
        answer={{
          blocks: {
            travel: {
              entries: [{ amount_cents: 500000, purpose: "party", part: "international" }],
            },
          },
          refunds: [
            { group: "travel", part: "domestic", note: "A cancelled booking was refunded." },
            { group: "accommodation_wellington", note: "Repaid after moving out." },
          ],
        }}
      />,
    );
    expect(screen.getByText("A cancelled booking was refunded.")).toBeVisible();
    expect(screen.getByText("Repaid after moving out.")).toBeVisible();
    expect(screen.getByText("-$19,800")).toBeVisible();
    expect(screen.queryByText(/more than the figure/)).toBeNull();
  });

  it("leaves a refund with no words out", () => {
    render(
      <AnswerBlocks
        blocks={blocks}
        adjustments={[{ group: "accommodation_wellington", officialCents: -1980000 }]}
        answer={{ blocks: {} }}
      />,
    );
    expect(screen.queryByText("About the refund")).toBeNull();
    expect(screen.queryByText("-$19,800")).toBeNull();
  });
});

describe("AnswerBlocks with refund lines", () => {
  it("shows a refund as its own line, with a minus, and nets it off what's explained", () => {
    render(
      <AnswerBlocks
        blocks={[
          {
            group: "accommodation_other",
            officialCents: 100000,
            outlier: false,
            outlierRule: null,
          },
        ]}
        answer={{
          blocks: {
            accommodation_other: {
              entries: [
                { amount_cents: 100000, purpose: "party" },
                { amount_cents: 20000, refund: true, detail: "Hotel refunded a cancelled night." },
              ],
            },
          },
        }}
      />,
    );
    expect(screen.getByText("Refund or adjustment")).toBeVisible();
    expect(screen.getByText("−$200")).toBeVisible();
    expect(screen.getByText("Hotel refunded a cancelled night.")).toBeVisible();
    expect(screen.getByText(/80% explained/)).toBeVisible();
  });
});

describe("AnswerBlocks with VIP transport", () => {
  const vipBlocks: Block[] = [
    {
      group: "travel",
      officialCents: 240000,
      outlier: false,
      outlierRule: null,
      parts: [
        { part: "domestic", officialCents: 30000, vipCents: 0 },
        { part: "international", officialCents: 200000, vipCents: 0 },
        { part: "vip", officialCents: 10000, vipCents: 0 },
      ],
    },
  ];

  it("shows the office's one description of VIP transport, or Not given", () => {
    render(
      <AnswerBlocks
        blocks={vipBlocks}
        answer={{ blocks: { travel: { entries: [], vip_detail: "Car to official events" } } }}
      />,
    );
    expect(screen.getByText("VIP transport")).toBeVisible();
    expect(screen.getByText("Car to official events")).toBeVisible();
    cleanup();
    render(<AnswerBlocks blocks={vipBlocks} answer={{ blocks: {} }} />);
    expect(screen.getAllByText("Not given").length).toBeGreaterThan(0);
  });
});
