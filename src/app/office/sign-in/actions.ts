"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { emailSchema, otpSchema } from "@/lib/validation/otp";

export type SignInState =
  { step: "email"; error?: string } | { step: "code"; email: string; error?: string };

// Step 1: send a 6-digit code. Never creates an account (ADR-003).
export async function sendCode(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = emailSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { step: "email", error: parsed.error.issues[0]?.message };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { shouldCreateUser: false },
  });

  // Same response whether or not the address is registered, so the form
  // cannot be used to discover which addresses have accounts.
  if (error && error.status !== 400 && error.status !== 422) {
    return { step: "email", error: "We couldn't send a code just now. Try again in a minute." };
  }
  return { step: "code", email: parsed.data.email };
}

// Step 2: verify the code and start a session.
export async function verifyCode(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = otpSchema.safeParse({
    email: formData.get("email"),
    token: formData.get("token"),
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) {
    return { step: "code", email, error: parsed.error.issues[0]?.message };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.token,
    type: "email",
  });
  if (error) {
    return { step: "code", email, error: "That code is wrong or has expired." };
  }

  const next = String(formData.get("next") ?? "/office");
  redirect(next.startsWith("/office") || next.startsWith("/admin") ? next : "/office");
}
