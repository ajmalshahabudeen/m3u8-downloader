import { stat } from "node:fs/promises";
import { createLogger } from "@logger";
import { serializeDownload } from "@/types/download";

const fileLog = createLogger("FILE");

type Download = Parameters<typeof serializeDownload>[0];

// A completed record can outlive its file. Keep the history intact and only
// offer a new source download for a confirmed missing or empty file.
export async function isFileMissing(download: Download) {
  if (download.status !== "COMPLETED") return false;
  if (!download.filePath) {
    fileLog.debug("Completed download has no recorded filePath", {
      id: download.id,
    });
    return true;
  }
  try {
    const empty = (await stat(download.filePath)).size === 0;
    if (empty) {
      fileLog.warn("Completed download file is empty on disk", {
        id: download.id,
        fileName: download.fileName,
      });
    }
    return empty;
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    if (missing) {
      fileLog.debug("Completed download file missing on disk", {
        id: download.id,
        fileName: download.fileName,
      });
    }
    return missing;
  }
}

export async function downloadWithAvailability(download: Download) {
  return { ...serializeDownload(download), fileMissing: await isFileMissing(download) };
}
