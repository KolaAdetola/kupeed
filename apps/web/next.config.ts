import type { NextConfig } from "next";

// The marketing site is static: no login, no database calls from the server. The waitlist form talks to a Supabase
// Edge Function straight from the browser.
const nextConfig: NextConfig = {
  // Plain HTML files in `out/`: no Node server. scripts/strip-next-runtime.mjs then takes the framework runtime out of them.
  output: "export",
  images: { unoptimized: true },
  trailingSlash: false,
  transpilePackages: ["@campus/shared"],
  poweredByHeader: false,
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
