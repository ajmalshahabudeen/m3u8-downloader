import fs from "node:fs";
import { createLogger, formatBytes, formatDuration } from "@logger";
import { prisma } from "@/lib/prisma";
import { buildOutputPath } from "@/lib/paths";
import { parseJsonStdout, runPython } from "@/lib/python-runner";
import { enqueueDownloadJobs } from "@/lib/queue";
import type { DownloadStatus } from "@/types/download";

const queueLog = createLogger("QUEUE");
const inlineLog = createLogger("INLINE");

const MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT_DOWNLOADS ?? 2);
const DOWNLOAD_TIMEOUT_MS = Number(
  process.env.DOWNLOAD_TIMEOUT_MS ?? 30 * 60 * 1000,
);
const DOWNLOADER_PREF = (process.env.DOWNLOADER ?? "ffmpeg").toLowerCase();
const QUEUE_BACKEND = (process.env.QUEUE_BACKEND ?? "celery").toLowerCase();

let active = 0;
let pumping = false;

type DownloadPyResult =
  | { ok: true; tool: string; output: string; fileSize: number; format?: string }
  | { ok: false; error: string };

const STAGE_TO_STATUS: Record<string, DownloadStatus> = {
  queued: "PENDING",
  probing: "PROBING",
  extracting: "EXTRACTING",
  downloading: "DOWNLOADING",
  combining: "COMBINING",
  converting: "CONVERTING",
  finalizing: "FINALIZING",
  completed: "COMPLETED",
  failed: "FAILED",
};

async function setStage(
  id: string,
  stage: string,
  stageLabel: string,
  progress?: number,
) {
  const status = STAGE_TO_STATUS[stage] ?? "DOWNLOADING";
  // Child Python scripts already log formatted STAGE lines; record DB update at debug.
  inlineLog.debug("Updated inline stage in DB", { id, stage, status, progress });
  await prisma.download.update({
    where: { id },
    data: {
      status,
      stage,
      stageLabel,
      ...(typeof progress === "number" ? { progress } : {}),
    },
  });
}

async function processHlsInline(id: string) {
  const download = await prisma.download.findUnique({ where: { id } });
  if (!download) {
    inlineLog.warn("HLS inline job missing from DB", { id });
    return;
  }

  const stopTimer = inlineLog.timer();
  const { fileName, filePath } = buildOutputPath(
    download.title,
    download.format || "mp4",
  );

  inlineLog.info("Starting inline HLS download", {
    id,
    title: download.title,
    format: download.format || "mp4",
    fileName,
    url: download.url,
    hasReferer: Boolean(download.referer?.trim()),
  });

  await prisma.download.update({
    where: { id },
    data: {
      status: "PROBING",
      stage: "probing",
      stageLabel: "Probing stream (inline)",
      progress: 1,
      fileName,
      filePath,
      error: null,
    },
  });

  try {
    let lastProgress = 1;
    let lastLoggedPct = 0;
    const prefer =
      DOWNLOADER_PREF === "downloadm3u8" ? "downloadm3u8" : "ffmpeg";
    const pyArgs = [
      "--url",
      download.url,
      "--output",
      filePath,
      "--format",
      download.format || "mp4",
      "--prefer",
      prefer,
      "--timeout",
      String(Math.max(60, Math.floor(DOWNLOAD_TIMEOUT_MS / 1000))),
    ];
    if (download.referer?.trim()) {
      pyArgs.push("--referer", download.referer.trim());
    }

    const { code, stdout, stderr } = await runPython(
      "download_stream.py",
      pyArgs,
      {
        timeoutMs: DOWNLOAD_TIMEOUT_MS + 15_000,
        onStderrLine: (line) => {
          const stageMatch = line.match(/^STAGE\s+(\S+)\s+(.+)$/i);
          if (stageMatch) {
            void setStage(id, stageMatch[1].toLowerCase(), stageMatch[2].trim());
            return;
          }
          const m = line.match(/^PROGRESS\s+(\d+)/i);
          if (!m) return;
          const next = Number(m[1]);
          if (!Number.isFinite(next) || next <= lastProgress) return;
          lastProgress = next;
          if (next - lastLoggedPct >= 10 || next >= 99) {
            lastLoggedPct = next;
            inlineLog.debug(`Updated inline HLS progress ${next}%`, { id });
          }
          void prisma.download
            .update({ where: { id }, data: { progress: next } })
            .catch(() => undefined);
        },
      },
    );

    let result: DownloadPyResult;
    try {
      result = parseJsonStdout<DownloadPyResult>(stdout);
    } catch {
      throw new Error(
        stderr.trim() || `download_stream.py invalid JSON (exit ${code})`,
      );
    }
    if (!result.ok) throw new Error(result.error || "Download failed");
    if (!fs.existsSync(filePath)) {
      throw new Error("Download finished but output file was not created");
    }
    const stats = fs.statSync(filePath);
    if (stats.size <= 0) throw new Error("Empty output file");

    const fileSize = result.fileSize || stats.size;
    await prisma.download.update({
      where: { id },
      data: {
        status: "COMPLETED",
        stage: "completed",
        stageLabel: "Completed",
        progress: 100,
        fileName,
        filePath,
        fileSize,
        error: null,
      },
    });
    inlineLog.ok("Inline HLS download completed", {
      id,
      tool: result.tool,
      fileName,
      size: formatBytes(fileSize),
      duration: formatDuration(stopTimer()),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown download error";
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        /* ignore */
      }
    }
    await prisma.download.update({
      where: { id },
      data: {
        status: "FAILED",
        stage: "failed",
        stageLabel: "Failed",
        progress: 0,
        error: message,
      },
    });
    inlineLog.error("Inline HLS download failed", {
      id,
      title: download.title,
      duration: formatDuration(stopTimer()),
      err: message,
    });
  }
}

async function processAllVideoInline(id: string) {
  const download = await prisma.download.findUnique({ where: { id } });
  if (!download) {
    inlineLog.warn("All-video inline job missing from DB", { id });
    return;
  }

  const stopTimer = inlineLog.timer();
  const { fileName, filePath } = buildOutputPath(
    download.title,
    download.format || "mp4",
  );

  inlineLog.info("Starting inline all-video download", {
    id,
    title: download.title,
    format: download.format || "mp4",
    quality: download.resolution || "best",
    engine: download.engine || "auto",
    playlist: Boolean(download.playlist),
    cookies: download.cookiePath ? "present" : "none",
    url: download.url,
  });

  await prisma.download.update({
    where: { id },
    data: {
      status: "PROBING",
      stage: "probing",
      stageLabel: "Analyzing media (inline)",
      progress: 1,
      fileName,
      filePath,
      error: null,
    },
  });

  try {
    let lastProgress = 1;
    let lastLoggedPct = 0;
    const pyArgs = [
      "--mode",
      "download",
      "--url",
      download.url,
      "--output",
      filePath,
      "--format",
      download.format || "mp4",
      "--quality",
      download.resolution || "best",
      "--engine",
      download.engine || "auto",
      "--timeout",
      String(Math.max(60, Math.floor(DOWNLOAD_TIMEOUT_MS / 1000))),
      "--no-ai",
    ];
    if (download.referer?.trim()) pyArgs.push("--referer", download.referer.trim());
    if (download.cookiePath?.trim())
      pyArgs.push("--cookies", download.cookiePath.trim());
    if (download.playlist) pyArgs.push("--playlist");
    if (download.ytdlpFormat?.trim())
      pyArgs.push("--ytdlp-format", download.ytdlpFormat.trim());

    const { code, stdout, stderr } = await runPython(
      "all_video_download.py",
      pyArgs,
      {
        timeoutMs: DOWNLOAD_TIMEOUT_MS + 30_000,
        onStderrLine: (line) => {
          const stageMatch = line.match(/^STAGE\s+(\S+)\s+(.+)$/i);
          if (stageMatch) {
            void setStage(id, stageMatch[1].toLowerCase(), stageMatch[2].trim());
            return;
          }
          const m = line.match(/^PROGRESS\s+(\d+)/i);
          if (!m) return;
          const next = Number(m[1]);
          if (!Number.isFinite(next) || next <= lastProgress) return;
          lastProgress = next;
          if (next - lastLoggedPct >= 10 || next >= 99) {
            lastLoggedPct = next;
            inlineLog.debug(`Updated inline all-video progress ${next}%`, { id });
          }
          void prisma.download
            .update({ where: { id }, data: { progress: next } })
            .catch(() => undefined);
        },
      },
    );

    type AllRes = {
      ok: boolean;
      error?: string;
      output?: string;
      fileSize?: number;
      engine?: string;
      extractor?: string;
      title?: string;
    };
    let result: AllRes;
    try {
      result = parseJsonStdout<AllRes>(stdout);
    } catch {
      throw new Error(
        stderr.trim() || `all_video_download.py invalid JSON (exit ${code})`,
      );
    }
    if (!result.ok) throw new Error(result.error || "Download failed");

    const outPath = result.output || filePath;
    if (!fs.existsSync(outPath)) {
      throw new Error("Output file missing");
    }
    const stats = fs.statSync(outPath);
    const fileSize = result.fileSize || stats.size;
    const finalName = outPath.split(/[/\\]/).pop() || fileName;
    await prisma.download.update({
      where: { id },
      data: {
        status: "COMPLETED",
        stage: "completed",
        stageLabel: "Completed",
        progress: 100,
        fileName: finalName,
        filePath: outPath,
        fileSize,
        engine: result.engine || download.engine,
        extractor: result.extractor || download.extractor,
        error: null,
      },
    });
    inlineLog.ok("Inline all-video download completed", {
      id,
      engine: result.engine || download.engine,
      extractor: result.extractor || undefined,
      fileName: finalName,
      size: formatBytes(fileSize),
      duration: formatDuration(stopTimer()),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown download error";
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        /* ignore */
      }
    }
    await prisma.download.update({
      where: { id },
      data: {
        status: "FAILED",
        stage: "failed",
        stageLabel: "Failed",
        progress: 0,
        error: message,
      },
    });
    inlineLog.error("Inline all-video download failed", {
      id,
      title: download.title,
      duration: formatDuration(stopTimer()),
      err: message,
    });
  }
}

async function pumpInlineQueue() {
  if (pumping) return;
  pumping = true;
  try {
    while (true) {
      if (active >= MAX_CONCURRENT) {
        inlineLog.debug("Inline queue at max concurrency", {
          active,
          max: MAX_CONCURRENT,
        });
        break;
      }
      const next = await prisma.download.findFirst({
        where: { status: "PENDING" },
        orderBy: { createdAt: "asc" },
      });
      if (!next) break;

      const claimed = await prisma.download.updateMany({
        where: { id: next.id, status: "PENDING" },
        data: {
          status: "PROBING",
          stage: "probing",
          stageLabel: "Starting (inline)…",
          progress: 1,
        },
      });
      if (claimed.count === 0) continue;

      active += 1;
      inlineLog.info("Claimed inline job", {
        id: next.id,
        jobType: next.jobType,
        active,
        max: MAX_CONCURRENT,
      });
      const job =
        next.jobType === "all_video"
          ? processAllVideoInline(next.id)
          : processHlsInline(next.id);
      void job
        .catch((err) => inlineLog.error("Inline worker error", { id: next.id }, err))
        .finally(() => {
          active -= 1;
          inlineLog.debug("Released inline slot", {
            id: next.id,
            active,
            max: MAX_CONCURRENT,
          });
          void pumpInlineQueue();
        });
    }
  } finally {
    pumping = false;
  }
}

export async function pumpDownloadQueue() {
  if (QUEUE_BACKEND === "inline") {
    inlineLog.debug("Pumping inline queue (QUEUE_BACKEND=inline)");
    await pumpInlineQueue();
    return;
  }

  const pending = await prisma.download.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, jobType: true },
  });
  if (pending.length === 0) {
    queueLog.debug("No pending jobs to pump");
    return;
  }

  const hlsIds = pending.filter((p) => p.jobType !== "all_video").map((p) => p.id);
  const allIds = pending.filter((p) => p.jobType === "all_video").map((p) => p.id);

  let anyOk = false;
  if (hlsIds.length) {
    const r = await enqueueDownloadJobs(hlsIds, "download");
    if (r.ok) {
      anyOk = true;
      await prisma.download.updateMany({
        where: { id: { in: hlsIds }, status: "PENDING" },
        data: { stage: "queued", stageLabel: "Queued on worker…" },
      });
      queueLog.ok(`Enqueued ${hlsIds.length} HLS job(s)`, { ids: hlsIds });
    } else {
      queueLog.warn("HLS enqueue failed", { ids: hlsIds, err: r.error });
    }
  }
  if (allIds.length) {
    const r = await enqueueDownloadJobs(allIds, "all-video");
    if (r.ok) {
      anyOk = true;
      await prisma.download.updateMany({
        where: { id: { in: allIds }, status: "PENDING" },
        data: { stage: "queued", stageLabel: "Queued on worker…" },
      });
      queueLog.ok(`Enqueued ${allIds.length} all-video job(s)`, { ids: allIds });
    } else {
      queueLog.warn("All-video enqueue failed", { ids: allIds, err: r.error });
    }
  }

  if (!anyOk) {
    queueLog.warn("Celery unavailable — falling back to inline worker");
    await pumpInlineQueue();
  }
}

export function enqueueDownloads() {
  void pumpDownloadQueue().catch((err) => {
    queueLog.error("Queue pump failed", undefined, err);
  });
}
