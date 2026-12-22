import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { enqueueDownloads } from "@/lib/download-worker";
import { serializeDownload } from "@/types/download";
import { downloadWithAvailability, isFileMissing } from "@/lib/download-file";

import { purgeDownloadFiles } from "@/lib/file-cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const download = await prisma.download.findUnique({ where: { id } });
  if (!download) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ download: await downloadWithAvailability(download) });
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const download = await prisma.download.findUnique({ where: { id } });
  if (!download) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  purgeDownloadFiles(download);

  await prisma.download.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const download = await prisma.download.findUnique({ where: { id } });
  if (!download) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));

  if (body?.action === "retry") {
    if (download.status !== "FAILED" && !(await isFileMissing(download))) {
      return NextResponse.json(
        { error: "Only failed downloads or missing files can be retried." },
        { status: 400 },
      );
    }

    const result = await prisma.download.updateMany({
      where: { id, status: download.status, filePath: download.filePath },
      data: {
        status: "PENDING",
        stage: "queued",
        stageLabel: "Queued",
        progress: 0,
        error: null,
        fileName: null,
        filePath: null,
        fileSize: null,
      },
    });

    if (!result.count) {
      return NextResponse.json({ error: "The queue has already changed." }, { status: 409 });
    }
    const updated = await prisma.download.findUniqueOrThrow({ where: { id } });
    enqueueDownloads();
    return NextResponse.json({ download: serializeDownload(updated) });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
