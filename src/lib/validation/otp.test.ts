import { describe, expect, it } from "vitest";
import { emailSchema, otpSchema } from "./otp";

describe("emailSchema", () => {
  it("normalises case and whitespace", () => {
    expect(emailSchema.parse({ email: "  Jane.MP@Parliament.govt.nz " }).email).toBe(
      "jane.mp@parliament.govt.nz",
    );
  });

  it("rejects a non-email", () => {
    expect(emailSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
  });
});

describe("otpSchema", () => {
  it("accepts exactly six digits", () => {
    expect(otpSchema.safeParse({ email: "a@b.nz", token: "123456" }).success).toBe(true);
  });

  it.each(["12345", "1234567", "12a456", ""])("rejects %j", (token) => {
    expect(otpSchema.safeParse({ email: "a@b.nz", token }).success).toBe(false);
  });
});
