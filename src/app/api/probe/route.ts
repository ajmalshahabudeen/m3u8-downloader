import { NextResponse } from "next/server";
import { createLogger } from "@logger";
import { probeSchema } from "@/lib/validations";
import { probeStreamUrl } from "@/lib/probe-stream";

const apiLog = createLogger("PROBE");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsed = probeSchema.safeParse(json);
    if (!parsed.success) {
      apiLog.warn("POST /api/probe validation failed", {
        issues: parsed.error.issues.map((i) => i.path.join(".") || i.message),
      });
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await probeStreamUrl(
      parsed.data.url,
      parsed.data.referer || null,
    );
    return NextResponse.json({ result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to probe stream";
    apiLog.error("POST /api/probe failed", undefined, error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
