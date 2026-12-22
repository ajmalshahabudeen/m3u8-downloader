import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { enqueueDownloads } from "@/lib/download-worker";
import { getDownloadsDir, sanitizeFileName } from "@/lib/paths";
import { renameDownloadSchema } from "@/lib/validations";
import { formatMeta, serializeDownload } from "@/types/download";
import { downloadWithAvailability, isFileMissing } from "@/lib/download-file";

import { purgeDownloadFiles } from "@/lib/file-cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function isSamePath(a: string, b: string) {
  const left = path.resolve(/* turbopackIgnore: true */ a);
  const right = path.resolve(/* turbopackIgnore: true */ b);
  return process.platform === "win32"
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function isInsideDir(parent: string, target: string) {
  const rel = path.relative(parent, target);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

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

  if (body?.action === "rename") {
    const parsed = renameDownloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    if (download.status !== "COMPLETED" && download.status !== "FAILED") {
      return NextResponse.json(
        { error: "Wait for this download to finish before renaming it." },
        { status: 409 },
      );
    }

    const nextTitle = parsed.data.title;
    let nextFileName = download.fileName;
    let nextFilePath = download.filePath;
    let renamedFrom: string | null = null;
    let renamedTo: string | null = null;

    if (download.status === "COMPLETED" && download.filePath && fs.existsSync(/* turbopackIgnore: true */ download.filePath)) {
      const downloadsRoot = path.resolve(/* turbopackIgnore: true */ getDownloadsDir());
      const currentResolved = path.resolve(/* turbopackIgnore: true */ download.filePath);

      if (isInsideDir(downloadsRoot, currentResolved)) {
        const dir = path.dirname(currentResolved);
        const ext =
          path.extname(download.fileName || currentResolved) ||
          `.${formatMeta(download.format).ext}`;
        const base = sanitizeFileName(nextTitle);

        let candidateName = `${base}${ext}`;
        let candidatePath = path.join(/* turbopackIgnore: true */ dir, candidateName);
        let n = 1;
        while (
          fs.existsSync(/* turbopackIgnore: true */ candidatePath) &&
          !isSamePath(candidatePath, currentResolved)
        ) {
          candidateName = `${base} (${n})${ext}`;
          candidatePath = path.join(/* turbopackIgnore: true */ dir, candidateName);
          n += 1;
          if (n > 9999) break;
        }

        if (path.basename(currentResolved) !== candidateName) {
          try {
            await fs.promises.rename(currentResolved, candidatePath);
            renamedFrom = currentResolved;
            renamedTo = candidatePath;
            nextFileName = candidateName;
            nextFilePath = candidatePath;
          } catch (error) {
            console.error("Failed renaming download file on disk:", error);
            return NextResponse.json(
              { error: "Could not rename the file on server storage." },
              { status: 500 },
            );
          }
        } else {
          nextFileName = candidateName;
          nextFilePath = currentResolved;
        }
      }
    }

    try {
      const updated = await prisma.download.update({
        where: { id },
        data: {
          title: nextTitle,
          fileName: nextFileName,
          filePath: nextFilePath,
        },
      });
      return NextResponse.json({
        download: await downloadWithAvailability(updated),
      });
    } catch (error) {
      if (renamedFrom && renamedTo) {
        await fs.promises.rename(renamedTo, renamedFrom).catch(() => undefined);
      }
      console.error("Failed updating renamed download in DB:", error);
      return NextResponse.json(
        { error: "Could not save the new title." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
