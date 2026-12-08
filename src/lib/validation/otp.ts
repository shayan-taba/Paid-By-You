import { z } from "zod";

// ADR-003: offices sign in with their email address and a 6-digit code.
export const emailSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
});

export const otpSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from your email"),
});

export type EmailInput = z.infer<typeof emailSchema>;
export type OtpInput = z.infer<typeof otpSchema>;
