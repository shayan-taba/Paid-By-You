import { afterEach, describe, expect, it, vi } from "vitest";
import { parseAddress, sendMail, startOfNzDay } from "./mailer";

const mail = {
  from: "Paid By You <hello@example.nz>",
  to: "mp@parliament.govt.nz",
  replyTo: "hello@example.nz",
  subject: "Hi",
  text: "Body",
};

afterEach(() => vi.unstubAllEnvs());

describe("mailer", () => {
  it("reads a display-name address", () => {
    expect(parseAddress(mail.from)).toEqual({
      name: "Paid By You",
      email: "hello@example.nz",
    });
    expect(parseAddress("a@b.nz")).toEqual({ email: "a@b.nz" });
  });

  it("sends plain text through Brevo's API", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "k");
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ messageId: "m1" })));
    const sent = await sendMail(mail, fetchImpl as unknown as typeof fetch);
    expect(sent.id).toBe("m1");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    const body = JSON.parse(init.body as string);
    expect(body.sender).toEqual({ name: "Paid By You", email: "hello@example.nz" });
    expect(body.textContent).toBe("Body");
    expect(body.htmlContent).toBeUndefined();
  });

  it("sends the HTML version alongside the text when there is one", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "k");
    const brevo = vi.fn(async () => new Response(JSON.stringify({ messageId: "m2" })));
    await sendMail({ ...mail, html: "<p>Body</p>" }, brevo as unknown as typeof fetch);
    const b = JSON.parse(
      (brevo.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(b).toMatchObject({ textContent: "Body", htmlContent: "<p>Body</p>" });

    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "k");
    const resend = vi.fn(async () => new Response(JSON.stringify({ id: "r2" })));
    await sendMail({ ...mail, html: "<p>Body</p>" }, resend as unknown as typeof fetch);
    const r = JSON.parse(
      (resend.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(r).toMatchObject({ text: "Body", html: "<p>Body</p>" });
  });

  it("sends through Resend's API", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "k");
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: "r1" })));
    expect((await sendMail(mail, fetchImpl as unknown as typeof fetch)).id).toBe("r1");
  });

  it("refuses an unknown provider and missing settings", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "pigeon");
    await expect(sendMail(mail)).rejects.toThrow(/Unknown EMAIL_PROVIDER/);
    vi.stubEnv("EMAIL_PROVIDER", "ses");
    vi.stubEnv("SMTP_HOST", "");
    await expect(sendMail(mail)).rejects.toThrow(/SMTP_HOST/);
  });

  it("counts the day in New Zealand time", () => {
    // 9 Dec 2026, 10:00 UTC is 23:00 NZDT, still 9 Dec in NZ.
    expect(startOfNzDay(new Date("2026-12-09T10:00:00Z"))).toBe("2026-12-08T11:00:00.000Z");
    // 9 Dec 2026, 12:00 UTC is 1:00 on 10 Dec in NZ.
    expect(startOfNzDay(new Date("2026-12-09T12:00:00Z"))).toBe("2026-12-09T11:00:00.000Z");
    // Winter (NZST, +12).
    expect(startOfNzDay(new Date("2027-06-15T05:00:00Z"))).toBe("2027-06-14T12:00:00.000Z");
  });
});
