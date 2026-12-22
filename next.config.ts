import type { NextConfig } from "next";

import { resolveBasePath } from "./base-path";

const basePath = resolveBasePath();

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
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
};

export default nextConfig;
