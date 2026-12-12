import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { startTransition, Suspense, use, useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ComparePicker, type PickerOption } from "./ComparePicker";

// Stands in for the Next router: push starts a navigation that the test finishes by hand, the
// way the real router keeps its transition pending until the server sends the new page.
const router: { navigate: (href: string) => void } = { navigate: () => {} };
const push = vi.fn((href: string) => router.navigate(href));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

/** One load per address, finished by the test calling done(). */
const loads = new Map<string, { promise: Promise<void>; done: () => void }>();
function loadOf(href: string) {
  if (!loads.has(href)) {
    let done = () => {};
    const promise = href === "/compare" ? Promise.resolve() : new Promise<void>((r) => (done = r));
    loads.set(href, { promise, done });
  }
  return loads.get(href)!;
}

const OPTIONS: PickerOption[] = [
  { slug: "jane-doe", name: "Jane Doe", detail: "Labour · Wellington Central", former: false },
  { slug: "sam-roe", name: "Sam Roe", detail: "National · List MP", former: false },
];
const QUARTERS = [
  { key: "2026-07-01", label: "July to September 2026" },
  { key: "2026-04-01", label: "April to June 2026" },
];

/** The compare page in miniature: the picker, and figures that load from the address. */
function Page() {
  const [href, setHref] = useState("/compare");
  useEffect(() => {
    router.navigate = (h) => startTransition(() => setHref(h));
  }, []);
  const chosen = new URL(href, "http://x").searchParams.getAll("mp");
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <ComparePicker options={OPTIONS} chosen={chosen} quarter={null} quarters={QUARTERS} />
      <Figures promise={loadOf(href).promise} chosen={chosen} />
    </Suspense>
  );
}

function Figures({ promise, chosen }: { promise: Promise<void>; chosen: string[] }) {
  use(promise);
  return <p>Figures for {chosen.join(", ") || "nobody"}</p>;
}

afterEach(cleanup);

describe("ComparePicker", () => {
  it("shows the chosen MP at once, says what's loading, then settles on the new page", async () => {
    await act(async () => {
      render(<Page />);
    });
    expect(screen.getByText("Figures for nobody")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("");

    const input = screen.getByRole("combobox", { name: /Add an MP/ });
    await act(async () => {
      fireEvent.mouseDown(input);
      fireEvent.click(await screen.findByText("Jane Doe"));
    });

    expect(push).toHaveBeenLastCalledWith("/compare?mp=jane-doe", { scroll: false });
    // The server hasn't answered yet: the old figures stay, but the name is already chosen.
    expect(screen.getByText("Figures for nobody")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Jane Doe" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Loading figures for Jane Doe…");
    expect(document.querySelector("[data-pending]")).not.toBeNull();

    await act(async () => {
      loadOf("/compare?mp=jane-doe").done();
    });
    expect(screen.getByText("Figures for jane-doe")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Jane Doe" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("");
    expect(document.querySelector("[data-pending]")).toBeNull();
  });
});
