import { createLogger } from "@logger";
import { renderAppIcon } from "@/lib/app-icon";

const iconLog = createLogger("ICON");

const VARIANTS: Record<string, { size: number; maskable: boolean }> = {
  "192": { size: 192, maskable: false },
  "512": { size: 512, maskable: false },
  "maskable-192": { size: 192, maskable: true },
  "maskable-512": { size: 512, maskable: true },
};

export function generateStaticParams() {
  return Object.keys(VARIANTS).map((variant) => ({ variant }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ variant: string }> },
) {
  const { variant } = await params;
  const spec = VARIANTS[variant];
  if (!spec) {
    iconLog.warn("Unknown PWA icon variant requested", { variant });
    return new Response("Not found", { status: 404 });
  }

  iconLog.debug("Rendering PWA icon", {
    variant,
    size: spec.size,
    maskable: spec.maskable,
  });

  const response = renderAppIcon({
    size: spec.size,
    maskable: spec.maskable,
    idPrefix: `pwa-${variant}`,
  });

  response.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return response;
}
