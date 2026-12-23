import { NextResponse } from "next/server";
import { z } from "zod";
import { createLogger, formatDuration } from "@logger";
import { parseJsonStdout, runPython } from "@/lib/python-runner";
import { allVideoEnabled, normalizeCookiesContent } from "@/lib/all-video";

const apiLog = createLogger("PLAYLIST");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const bodySchema = z.object({
  url: z.string().trim().url("Enter a valid URL"),
  referer: z.string().trim().url().optional().nullable().or(z.literal("")),
  cookies: z.string().optional().nullable(),
});

export type YouTubePlaylistItem = {
  index: number;
  id: string | null;
  title: string;
  url: string;
  duration?: number | null;
  uploader?: string | null;
  thumbnail?: string | null;
};

export type YouTubePlaylistAnalyzeResult = {
  ok: boolean;
  error?: string;
  title?: string;
  uploader?: string;
  playlistCount?: number;
  webpageUrl?: string;
  videos?: YouTubePlaylistItem[];
};

export async function POST(request: Request) {
  if (!allVideoEnabled()) {
    apiLog.warn("Rejected POST /api/youtube-playlist/analyze (disabled)");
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
      apiLog.warn("POST /api/youtube-playlist/analyze validation failed", {
        issues: parsed.error.issues.map((i) => i.path.join(".") || i.message),
      });
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const args = [
      "--mode",
      "playlist_analyze",
      "--url",
      parsed.data.url,
    ];

    if (parsed.data.referer?.trim()) {
      args.push("--referer", parsed.data.referer.trim());
    }

    const hasCookies = Boolean(parsed.data.cookies?.trim());
    let cookiePath: string | undefined;
    if (parsed.data.cookies?.trim()) {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const dir =
        process.env.COOKIES_DIR ||
        path.join(/* turbopackIgnore: true */ process.cwd(), "data", "cookies");
      fs.mkdirSync(dir, { recursive: true });
      cookiePath = path.join(dir, `analyze-playlist-${Date.now()}.txt`);
      const normalizedCookies = normalizeCookiesContent(parsed.data.cookies);
      fs.writeFileSync(cookiePath, normalizedCookies, "utf8");
      args.push("--cookies", cookiePath);
    }

    apiLog.info("Analyzing YouTube playlist", {
      url: parsed.data.url,
      cookies: hasCookies ? "temp" : "none",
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
        apiLog.debug("Removed temp playlist analyze cookies file");
      } catch {
        /* ignore */
      }
    }

    let result: YouTubePlaylistAnalyzeResult;
    try {
      result = parseJsonStdout<YouTubePlaylistAnalyzeResult>(stdout);
    } catch {
      const detail = stderr.trim() || `Invalid JSON (exit ${code})`;
      apiLog.error("Playlist analyze returned invalid JSON", {
        url: parsed.data.url,
        code,
        duration: formatDuration(stopTimer()),
        err: detail,
      });
      return NextResponse.json(
        { error: "Playlist analysis failed", detail },
        { status: 500 },
      );
    }

    if (!result.ok) {
      apiLog.warn("Playlist analyze failed", {
        url: parsed.data.url,
        duration: formatDuration(stopTimer()),
        err: result.error,
      });
      return NextResponse.json(
        { error: result.error || "Failed to analyze playlist" },
        { status: 400 },
      );
    }

    apiLog.ok("Playlist analyze complete", {
      title: result.title,
      uploader: result.uploader || undefined,
      videos: result.playlistCount ?? result.videos?.length ?? 0,
      duration: formatDuration(stopTimer()),
    });

    return NextResponse.json({ result });
  } catch (error) {
    apiLog.error(
      "POST /api/youtube-playlist/analyze failed",
      { duration: formatDuration(stopTimer()) },
      error,
    );
    return NextResponse.json(
      {
        error: "Playlist analysis failed",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
