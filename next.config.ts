import type { NextConfig } from "next";
import { PHOTO_HOSTS, PHOTO_PATH_PREFIX } from "./src/lib/photo-hosts";

const nextConfig: NextConfig = {
  // Stop `next dev` from writing AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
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
