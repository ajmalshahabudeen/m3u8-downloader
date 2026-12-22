import { renderAppIcon } from "@/lib/app-icon";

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
    return new Response("Not found", { status: 404 });
  }

  const response = renderAppIcon({
    size: spec.size,
    maskable: spec.maskable,
    idPrefix: `pwa-${variant}`,
  });

  response.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return response;
}
