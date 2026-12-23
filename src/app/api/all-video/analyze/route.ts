import { NextResponse } from "next/server";
import { z } from "zod";
import { createLogger, formatDuration } from "@logger";
import { parseJsonStdout, runPython } from "@/lib/python-runner";
import { allVideoEnabled, normalizeCookiesContent } from "@/lib/all-video";
import type { AllVideoAnalyzeResult } from "@/types/download";

const apiLog = createLogger("ALL-VIDEO");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const bodySchema = z.object({
  url: z.string().trim().url("Enter a valid URL"),
  referer: z.string().trim().url().optional().nullable().or(z.literal("")),
  cookies: z.string().optional().nullable(),
  useAi: z.boolean().optional().default(true),
});

export async function POST(request: Request) {
  if (!allVideoEnabled()) {
    apiLog.warn("Rejected POST /api/all-video/analyze (disabled)");
    return NextResponse.json(
      { error: "All-video downloader is disabled (ALL_VIDEO_ENABLED=0)" },
      { status: 403 },
    );
  }

  const stopTimer = apiLog.timer();
  try {
    const body = await request.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      apiLog.warn("POST /api/all-video/analyze validation failed", {
        issues: parsed.error.issues.map((i) => i.path.join(".") || i.message),
      });
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const args = [
      "--mode",
      "analyze",
      "--url",
      parsed.data.url,
    ];
    if (parsed.data.referer?.trim()) {
      args.push("--referer", parsed.data.referer.trim());
    }
    if (!parsed.data.useAi) {
      args.push("--no-ai");
    }

    const hasCookies = Boolean(parsed.data.cookies?.trim());
    // Temp cookies for analyze only
    let cookiePath: string | undefined;
    if (parsed.data.cookies?.trim()) {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const dir =
        process.env.COOKIES_DIR ||
        path.join(/* turbopackIgnore: true */ process.cwd(), "data", "cookies");
      fs.mkdirSync(dir, { recursive: true });
      cookiePath = path.join(dir, `analyze-${Date.now()}.txt`);
      const normalizedCookies = normalizeCookiesContent(parsed.data.cookies);
      fs.writeFileSync(cookiePath, normalizedCookies, "utf8");
      args.push("--cookies", cookiePath);
    }

    apiLog.info("Analyzing URL", {
      url: parsed.data.url,
      useAi: parsed.data.useAi,
      cookies: hasCookies ? "temp" : "none",
      hasReferer: Boolean(parsed.data.referer?.trim()),
    });

    const { code, stdout, stderr } = await runPython(
      "all_video_download.py",
      args,
      { timeoutMs: 120_000 },
    );

    if (cookiePath) {
      try {
        const fs = await import("node:fs");
        fs.unlinkSync(cookiePath);
        apiLog.debug("Removed temp analyze cookies file");
      } catch {
        /* ignore */
      }
    }

    let result: AllVideoAnalyzeResult;
    try {
      result = parseJsonStdout<AllVideoAnalyzeResult>(stdout);
    } catch {
      const detail = stderr.trim() || `Invalid JSON (exit ${code})`;
      apiLog.error("Analyze returned invalid JSON", {
        url: parsed.data.url,
        code,
        duration: formatDuration(stopTimer()),
        err: detail,
      });
      return NextResponse.json(
        { error: "Analyze failed", detail },
        { status: 500 },
      );
    }

    if (result.ok) {
      apiLog.ok("Analyze complete", {
        engine: result.engine,
        title: result.title,
        isPlaylist: Boolean(result.isPlaylist),
        formats: Array.isArray(result.formats) ? result.formats.length : 0,
        warnings: Array.isArray(result.warnings) ? result.warnings.length : 0,
        duration: formatDuration(stopTimer()),
      });
    } else {
      apiLog.warn("Analyze returned non-ok result", {
        url: parsed.data.url,
        errorCode: result.error_code,
        duration: formatDuration(stopTimer()),
        err: result.error,
      });
    }

    return NextResponse.json({ result });
  } catch (error) {
    apiLog.error(
      "POST /api/all-video/analyze failed",
      { duration: formatDuration(stopTimer()) },
      error,
    );
    return NextResponse.json(
      {
        error: "Analyze failed",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
