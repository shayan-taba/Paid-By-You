import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

// Supabase client with the secret key. Bypasses RLS, so only use it in route handlers that
// check CRON_SECRET first, or in a server action that has already checked the caller's
// permission with their own session (addStaff). Never in pages or components.
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
