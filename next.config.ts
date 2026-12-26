import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  // No other site may show the app in a frame, where it could trick someone into clicking.
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  // Browsers must not guess a file's type from its content.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites that the app links to don't see which page the link was on.
  { key: "Referrer-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    // An .ics file may be 2 MB, and the ids of the chosen events travel with it. The server
    // refuses larger files itself. Vercel accepts at most 4.5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: SECURITY_HEADERS }],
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
