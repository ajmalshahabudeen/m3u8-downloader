import { NextResponse } from "next/server";
import { createLogger } from "@logger";

const healthLog = createLogger("HEALTH");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function GET() {
  healthLog.debug("Health probe GET ok");
  return NextResponse.json(
    {
      ok: true,
      timestamp: new Date().toISOString(),
    },
    { headers: NO_STORE_HEADERS },
  );
}

export async function HEAD() {
  healthLog.debug("Health probe HEAD ok");
  return new Response(null, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
