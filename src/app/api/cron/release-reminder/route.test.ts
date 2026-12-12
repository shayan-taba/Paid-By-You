import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendReport = vi.fn<(report: { subject: string; text: string }) => Promise<boolean>>(
  async () => true,
);
vi.mock("@/lib/data/notify", () => ({ sendReport }));

const { GET } = await import("./route");

const secret = "s".repeat(40);
const call = (auth = `Bearer ${secret}`) =>
  GET(new Request("https://x/api/cron/release-reminder", { headers: { authorization: auth } }));

describe("release reminder cron", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", secret);
    sendReport.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("refuses calls without the secret", async () => {
    expect((await call("Bearer nope")).status).toBe(401);
  });

  it("emails on the expected NZ day", async () => {
    vi.useFakeTimers({ now: new Date("2027-02-24T19:00:00Z"), toFake: ["Date"] });
    const body = await (await call()).json();
    expect(body).toMatchObject({ today: "2027-02-25", sent: true });
    expect(sendReport).toHaveBeenCalledOnce();
    expect(sendReport.mock.calls[0]![0].subject).toContain("October to December 2026");
  });

  it("stays quiet on other days", async () => {
    vi.useFakeTimers({ now: new Date("2027-02-23T19:00:00Z"), toFake: ["Date"] });
    const body = await (await call()).json();
    expect(body).toEqual({ today: "2027-02-24", sent: false, next: "2027-02-25" });
    expect(sendReport).not.toHaveBeenCalled();
  });
});
