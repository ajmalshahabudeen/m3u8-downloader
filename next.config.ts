import type { NextConfig } from "next";

function normalizeBasePath(value?: string): string | undefined {
  const raw = value?.trim();
  if (!raw || raw === "/") return undefined;
  const withLeading = raw.startsWith("/") ? raw : `/${raw}`;
  const trimmed = withLeading.replace(/\/+$/, "");
  return trimmed || undefined;
}

function resolveBasePath(): string | undefined {
  const explicit = (
    process.env.NEXT_PUBLIC_BASE_PATH ?? process.env.BASE_PATH
  )?.trim();
  if (explicit === "/") return undefined;
  if (explicit) return normalizeBasePath(explicit);

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL
  )?.trim();
  if (!appUrl) return undefined;
  try {
    return normalizeBasePath(new URL(appUrl).pathname);
  } catch {
    return normalizeBasePath(appUrl);
  }
}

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
