import { z } from "zod";

// Validated public env. Checked when first used, not when a module loads, so `next build`
// can collect route configuration without real values (CI builds with none). A missing
// value still fails loudly, at the first request that needs the database.
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

type PublicEnv = z.infer<typeof publicEnvSchema>;

let parsed: PublicEnv | null = null;

function load(): PublicEnv {
  // Written out in full so Next.js inlines them into browser code.
  parsed ??= publicEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return parsed;
}

export const publicEnv: PublicEnv = {
  get NEXT_PUBLIC_SUPABASE_URL() {
    return load().NEXT_PUBLIC_SUPABASE_URL;
  },
  get NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY() {
    return load().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  },
};
