import type { NextConfig } from "next";
import { PHOTO_HOSTS, PHOTO_PATH_PREFIX } from "./src/lib/photo-hosts";
import { CANONICAL_HOST, REDIRECT_HOSTS } from "./src/lib/site";

const nextConfig: NextConfig = {
  // Stop `next dev` from writing AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Local Supabase sends sign-in links to http://127.0.0.1:3000. Without this, `next dev`
  // blocks its own scripts on that address, so nothing on the page responds to clicks.
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // Official MP photos, shown only with the global switch on and the MP's permission.
  images: {
    remotePatterns: PHOTO_HOSTS.map((hostname) => ({
      protocol: "https" as const,
      hostname,
      pathname: `${PHOTO_PATH_PREFIX}**`,
    })),
  },
  // The other domains we hold, and www, go to the one address, keeping the path. Vercel's
  // domain settings should do this too (docs/setup.md, "Domains"); this is the backstop.
  async redirects() {
    return REDIRECT_HOSTS.map((host) => ({
      source: "/:path*",
      has: [{ type: "host" as const, value: host }],
      destination: `https://${CANONICAL_HOST}/:path*`,
      permanent: true,
    }));
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
