import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@/lib/data/disclosure";
import { initialState } from "@/lib/validation/answer-form";
import { AnswerForm } from "./AnswerForm";

vi.mock("@/app/office/actions", () => ({
  saveDraft: vi.fn(),
  submitAnswer: vi.fn(),
  declineInvitation: vi.fn(),
}));

const blocks: Block[] = [
  {
    group: "travel",
    officialCents: 124000,
    outlier: true,
    outlierRule: "More than twice the median",
    parts: [
      { part: "domestic", officialCents: 124000, vipCents: 0 },
      { part: "international", officialCents: 0, vipCents: 0 },
    ],
  },
  { group: "accommodation_wellington", officialCents: 90000, outlier: false, outlierRule: null },
];

function renderForm() {
  return render(
    <AnswerForm
      invitationId="i"
      blocks={blocks}
      info={[
        { group: "reported_separately", officialCents: 400000, outlier: false, outlierRule: null },
      ]}
      parliament
      initial={initialState(blocks)}
      hasAnswer={false}
      closesAt={null}
    />,
  );
}

afterEach(cleanup);

describe("AnswerForm", () => {
  it("asks Wellington accommodation for the arrangement only, and lists nil figures", () => {
    renderForm();
    expect(screen.getByRole("group", { name: "Domestic travel, expense 1" })).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: /Wellington accommodation, (expense|refund)/ }),
    ).toBeNull();
    expect(screen.getByText(/One answer covers the whole figure\./)).toBeVisible();
    expect(screen.getByLabelText("Where did the MP stay in Wellington?")).toBeInTheDocument();
    expect(
      screen.getByText("Nil this quarter, so nothing to explain: Other accommodation."),
    ).toBeVisible();
    expect(screen.getByText(/reply to the invitation email to correct it/)).toBeVisible();
  });

  it("shows the example until the office starts typing, and keeps what's typed in counts", () => {
    renderForm();
    expect(screen.getByText(/Flights to Kaitaia/)).toBeVisible();
    const trips = screen.getByLabelText("Number of trips");
    fireEvent.change(trips, { target: { value: "six" } });
    expect(trips).toHaveValue("six");
    expect(screen.queryByText(/Flights to Kaitaia/)).toBeNull();
  });

  it("marks nothing until submit, then clears a field as soon as it's fixed", () => {
    renderForm();
    const amount = screen.getAllByLabelText("Amount ($)")[0]!;
    fireEvent.change(amount, { target: { value: "abc" } });
    expect(amount).toHaveAttribute("aria-invalid", "false");
    fireEvent.click(screen.getByRole("button", { name: "Submit and publish" }));
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveFocus();
    expect(screen.getByText(/need(s)? fixing/)).toBeVisible();
    fireEvent.change(amount, { target: { value: "120" } });
    expect(amount).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByLabelText("Type of work")).toBeInTheDocument();
  });

  it("adds expenses, and refunds as their own quieter choice", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Add an expense" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a refund or adjustment" })).toBeInTheDocument();
  });

  it("takes a refund off what's explained, with a fixed minus sign", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Amount ($)"), { target: { value: "1000" } });
    expect(screen.getByText("81% explained")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add a refund or adjustment" }));
    const refund = screen.getByRole("group", { name: "Domestic travel, refund or adjustment 1" });
    expect(refund).toHaveTextContent("−$");
    expect(screen.getByLabelText("Type of work (optional)")).toBeInTheDocument();
    expect(screen.queryAllByLabelText("Number of trips")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText(/Amount taken off/), { target: { value: "200" } });
    expect(screen.getByText("65% explained")).toBeInTheDocument();
  });

  it("explains a negative amount typed on an expense", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Amount ($)"), { target: { value: "-50" } });
    expect(screen.getByText(/use “Add a refund or adjustment”/)).toBeInTheDocument();
  });

  it("splits travel into its parts, shows nil parts and inter-parliamentary travel without asking", () => {
    renderForm();
    expect(screen.getByRole("heading", { name: "Domestic travel: $1,240" })).toBeInTheDocument();
    expect(screen.getByText("Nil, so nothing to explain.")).toBeVisible();
    expect(
      screen.getByText(/Inter-parliamentary travel: \$4,000\. These are official delegations/),
    ).toBeVisible();
    expect(screen.queryByText(/comparison rule|Main reason/)).toBeNull();
    expect(screen.getByRole("navigation", { name: "Your progress" })).toBeInTheDocument();
  });

  it("shows negative figures as refunds or adjustments, without asking about them", () => {
    const negative: Block[] = [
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
    render(
      <AnswerForm
        invitationId="i"
        blocks={negative}
        info={[]}
        adjustments={[{ group: "accommodation_wellington", officialCents: -1980000 }]}
        parliament
        initial={initialState(negative)}
        hasAnswer={false}
        closesAt={null}
      />,
    );
    expect(screen.getAllByText("A refund or adjustment.")).toHaveLength(1);
    expect(screen.getByText("Nothing to explain.")).toBeVisible();
    expect(screen.queryByRole("group", { name: /Domestic travel, (expense|refund)/ })).toBeNull();
    expect(
      screen.getByRole("group", { name: "International travel, expense 1" }),
    ).toBeInTheDocument();
    // Numbered at the same level as the figures, and the sections after it number on.
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "2. Wellington accommodation: -$19,800 (a refund or adjustment)",
      }),
    ).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "3. Family travel" })).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 2, name: "4. A note for readers (optional)" }),
    ).toBeVisible();
    expect(screen.queryByText(/expenses add up to/)).toBeNull();
    const boxes = screen.getAllByLabelText("Anything worth knowing about this refund? (optional)");
    expect(boxes).toHaveLength(2);
    fireEvent.change(boxes[1]!, { target: { value: "Repaid after moving out." } });
    expect(boxes[1]).toHaveValue("Repaid after moving out.");
  });

  it("says plainly that a partial answer can be submitted, and what readers then see", () => {
    render(
      <AnswerForm
        invitationId="i"
        blocks={blocks}
        info={[]}
        parliament
        initial={initialState(blocks)}
        hasAnswer={false}
        closesAt={null}
      />,
    );
    expect(
      screen.getByText(
        /You can submit without answering every question or explaining every dollar/,
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Number of trips family members took")).toBeInTheDocument();
  });

  it("asks for one description of VIP transport, which fills its bar", () => {
    const vip: Block[] = [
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
    render(
      <AnswerForm
        invitationId="i"
        blocks={vip}
        info={[]}
        parliament
        initial={initialState(vip)}
        hasAnswer={false}
        closesAt={null}
      />,
    );
    expect(screen.queryByRole("group", { name: /VIP transport, expense/ })).toBeNull();
    const box = screen.getByLabelText("What was the VIP transport for? (optional)");
    fireEvent.change(box, { target: { value: "Car to official events" } });
    const section = document.getElementById("q-travel-vip")!;
    expect(section).toHaveTextContent("100% explained");
  });
});
