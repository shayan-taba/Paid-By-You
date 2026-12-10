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
    expect(screen.getByRole("group", { name: "Domestic travel, line 1" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Wellington accommodation, line/ })).toBeNull();
    expect(screen.getByText("Giving the arrangement describes the whole figure.")).toBeVisible();
    expect(
      screen.getByText("Other accommodation: nil this quarter, so nothing to explain."),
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

  it("calls them lines", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Add a line" })).toBeInTheDocument();
  });

  it("splits travel into its parts, shows nil parts and inter-parliamentary travel without asking", () => {
    renderForm();
    expect(screen.getByRole("heading", { name: "Domestic travel: $1,240" })).toBeInTheDocument();
    expect(screen.getByText("Nil this quarter, so nothing to explain.")).toBeVisible();
    expect(
      screen.getByText(/Inter-parliamentary travel: \$4,000\. These are official delegations/),
    ).toBeVisible();
    expect(screen.queryByText(/comparison rule|Main reason/)).toBeNull();
    expect(screen.getByRole("navigation", { name: "Your progress" })).toBeInTheDocument();
  });
});
