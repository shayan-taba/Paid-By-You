import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

// Read-only client for public pages: the publishable key, no cookies, no session. It sees
// only what row level security lets anyone see, so it's safe inside cached functions.
export function createPublicClient() {
  return createClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
