import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    // An .ics file may be 2 MB, and the ids of the chosen events travel with it. The server
    // refuses larger files itself. Vercel accepts at most 4.5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  logging: {
    browserToTerminal: true
  }
};

export default nextConfig;
