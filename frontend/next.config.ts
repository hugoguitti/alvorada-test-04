import type { NextConfig } from "next";

const isPlaywrightBuild = process.env.PLAYWRIGHT_TEST === "1";
const backendUrl = process.env.BACKEND_URL?.replace(/\/$/, "");

const config: NextConfig = {
  ...(isPlaywrightBuild
    ? { distDir: ".next/playwright" }
    : { output: "standalone" }),
  ...(backendUrl
    ? {
        async rewrites() {
          return [{ source: "/api/:path*", destination: `${backendUrl}/:path*` }];
        },
      }
    : {}),
};

export default config;
