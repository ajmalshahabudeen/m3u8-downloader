// Shared by the Next.js build and the WebSocket upgrade handler.
function normalizeBasePath(value) {
  const raw = value?.trim();
  if (!raw || raw === "/") return undefined;
  return (raw.startsWith("/") ? raw : "/" + raw).replace(/\/+$/, "") || undefined;
}

exports.resolveBasePath = function resolveBasePath() {
  const explicit = (process.env.NEXT_PUBLIC_BASE_PATH ?? process.env.BASE_PATH)?.trim();
  if (explicit) return normalizeBasePath(explicit);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL)?.trim();
  if (!appUrl) return undefined;
  try {
    return normalizeBasePath(new URL(appUrl).pathname);
  } catch {
    return normalizeBasePath(appUrl);
  }
};
