import { stat } from "node:fs/promises";
import { serializeDownload } from "@/types/download";

type Download = Parameters<typeof serializeDownload>[0];

// A completed record can outlive its file. Keep the history intact and only
// offer a new source download for a confirmed missing or empty file.
export async function isFileMissing(download: Download) {
  if (download.status !== "COMPLETED") return false;
  if (!download.filePath) return true;
  try {
    return (await stat(download.filePath)).size === 0;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

export async function downloadWithAvailability(download: Download) {
  return { ...serializeDownload(download), fileMissing: await isFileMissing(download) };
}
