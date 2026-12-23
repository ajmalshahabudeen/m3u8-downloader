import type { NextConfig } from "next";

import { resolveBasePath } from "./base-path";

const basePath = resolveBasePath();
const parsedBuildCpus = Number.parseInt(process.env.NEXT_BUILD_CPUS ?? "", 10);
const buildCpus =
  Number.isFinite(parsedBuildCpus) && parsedBuildCpus > 0
    ? parsedBuildCpus
    : undefined;

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  logging: {
    incomingRequests: false,
  },
  experimental: {
    viewTransition: true,
    ...(buildCpus ? { cpus: buildCpus } : {}),
  },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath ?? "",
  },
  serverExternalPackages: [
    "@prisma/client",
    "@prisma/adapter-better-sqlite3",
    "better-sqlite3",
  ],
  outputFileTracingIncludes: {
    "/api/**/*": ["./prisma/**/*", "./src/generated/**/*"],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Service-Worker-Allowed",
            value: basePath || "/",
          },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
