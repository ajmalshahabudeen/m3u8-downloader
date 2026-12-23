import { NextResponse } from "next/server";
import { createLogger } from "@logger";
import { prisma } from "@/lib/prisma";
import { enqueueDownloads } from "@/lib/download-worker";
import {
  batchDownloadSchema,
  singleDownloadSchema,
} from "@/lib/validations";
import { serializeDownload } from "@/types/download";
import { downloadWithAvailability } from "@/lib/download-file";

import { purgeDownloadFiles, purgeAllDownloadsDirFiles } from "@/lib/file-cleanup";

const apiLog = createLogger("API");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const fetchAll =
    searchParams.get("all") === "1" ||
    searchParams.get("limit") === "all";
  const isInternal = request.headers.get("x-internal-poll") === "1";

  const downloads = await prisma.download.findMany({
    orderBy: { createdAt: "desc" },
    ...(fetchAll ? {} : { take: 100 }),
  });

  if (isInternal) {
    apiLog.debug("Internal queue snapshot query", { count: downloads.length });
  } else {
    apiLog.info("Listed downloads", { count: downloads.length, all: fetchAll });
  }

  return NextResponse.json({
    downloads: await Promise.all(downloads.map(downloadWithAvailability)),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    if (body && Array.isArray(body.items)) {
      const parsed = batchDownloadSchema.safeParse(body);
      if (!parsed.success) {
        apiLog.warn("POST /api/downloads batch validation failed", {
          issues: parsed.error.issues.map((i) => i.path.join(".") || i.message),
        });
        return NextResponse.json(
          { error: "Validation failed", details: parsed.error.flatten() },
          { status: 400 },
        );
      }

      const created = await prisma.$transaction(
        parsed.data.items.map((item) =>
          prisma.download.create({
            data: {
              title: item.title,
              url: item.url,
              referer: item.referer?.trim() || null,
              format: item.format ?? "mp4",
              resolution: item.resolution || null,
              status: "PENDING",
              stage: "queued",
              stageLabel: "Queued",
            },
          }),
        ),
      );

      apiLog.ok("Created batch HLS downloads", {
        count: created.length,
        ids: created.map((c) => c.id),
      });

      enqueueDownloads();
      return NextResponse.json(
        { downloads: created.map(serializeDownload) },
        { status: 201 },
      );
    }

    const parsed = singleDownloadSchema.safeParse(body);
    if (!parsed.success) {
      apiLog.warn("POST /api/downloads validation failed", {
        issues: parsed.error.issues.map((i) => i.path.join(".") || i.message),
      });
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const created = await prisma.download.create({
      data: {
        title: parsed.data.title,
        url: parsed.data.url,
        referer: parsed.data.referer?.trim() || null,
        format: parsed.data.format ?? "mp4",
        resolution: parsed.data.resolution || null,
        status: "PENDING",
        stage: "queued",
        stageLabel: "Queued",
      },
    });

    apiLog.ok("Created single HLS download", {
      id: created.id,
      title: created.title,
      format: created.format,
      resolution: created.resolution || "auto",
      hasReferer: Boolean(created.referer),
      url: created.url,
    });

    enqueueDownloads();
    return NextResponse.json(
      { download: serializeDownload(created) },
      { status: 201 },
    );
  } catch (error) {
    apiLog.error("POST /api/downloads failed", undefined, error);
    const message =
      error instanceof Error ? error.message : "Failed to create download";
    // Surface schema-mismatch hints clearly
    const hint = message.includes("does not exist")
      ? " Database schema is outdated — restart the container so migrations/db push can run (or rebuild with FORCE_BUILD=1)."
      : "";
    return NextResponse.json(
      { error: `Failed to create download.${hint}`, detail: message },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (body && Array.isArray(body.ids) && body.ids.length > 0) {
      const items = await prisma.download.findMany({
        where: { id: { in: body.ids } },
      });
      for (const item of items) {
        purgeDownloadFiles(item);
      }
      const deleted = await prisma.download.deleteMany({
        where: { id: { in: body.ids } },
      });
      apiLog.ok("Batch deleted downloads", {
        requested: body.ids.length,
        deleted: deleted.count,
        ids: body.ids,
      });
    } else {
      const allItems = await prisma.download.findMany({});
      for (const item of allItems) {
        purgeDownloadFiles(item);
      }
      const deleted = await prisma.download.deleteMany({});
      purgeAllDownloadsDirFiles();
      apiLog.ok("Cleared all downloads and purged storage", {
        deleted: deleted.count,
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    apiLog.error("DELETE /api/downloads failed", undefined, error);
    return NextResponse.json(
      { error: "Failed to delete downloads" },
      { status: 500 },
    );
  }
}

