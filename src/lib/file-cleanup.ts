import fs from "node:fs";
import path from "node:path";
import { createLogger } from "@logger";
import { getDownloadsDir } from "@/lib/paths";

const cleanupLog = createLogger("CLEANUP");

export type DownloadFileRef = {
  id?: string;
  title?: string | null;
  fileName?: string | null;
  filePath?: string | null;
  cookiePath?: string | null;
};

// Titles are not unique. A prefix search can delete another job's completed
// file, including numbered copies and files with the same title in other formats.
export function purgeDownloadFiles(download: DownloadFileRef): void {
  if (download.filePath) deleteFileWithAuxiliary(download.filePath, download.id);
  if (download.cookiePath) {
    try {
      fs.unlinkSync(download.cookiePath);
      cleanupLog.debug("Removed cookie file", {
        id: download.id,
        cookiePath: "present",
      });
    } catch {
      // The worker may have already removed the cookie file.
    }
  }
}

/**
 * Purges all leftover or orphaned files in the downloads directory when clearing the whole queue.
 */
export function purgeAllDownloadsDirFiles(): void {
  const dir = getDownloadsDir();
  if (!fs.existsSync(dir)) return;

  let removed = 0;
  let failed = 0;
  try {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      // Keep directory entries or .gitkeep if any, remove files
      const fullPath = path.join(dir, file);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        } else {
          fs.unlinkSync(fullPath);
        }
        removed += 1;
      } catch (err) {
        failed += 1;
        cleanupLog.warn("Failed removing file during full purge", { path: fullPath }, err);
      }
    }
    cleanupLog.info("Purged downloads directory", { dir, removed, failed });
  } catch (err) {
    cleanupLog.warn("Failed purging all downloads directory", { dir }, err);
  }
}

/**
 * Remove the recorded output and temporary files that use its exact path.
 */
function deleteFileWithAuxiliary(filePath: string, id?: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      cleanupLog.info("Deleted download file", {
        id,
        fileName: path.basename(filePath),
      });
    }
  } catch (e) {
    cleanupLog.warn("Failed unlinking file", { id, path: filePath }, e);
  }

  // Also remove common temporary/partial extensions appended to filePath
  const extensionsToClean = [
    ".part",
    ".ytdl",
    ".aria2",
    ".temp",
    ".tmp",
    ".unconfirmed",
  ];

  for (const ext of extensionsToClean) {
    const tempPath = filePath + ext;
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
        cleanupLog.debug("Deleted auxiliary temp file", {
          id,
          fileName: path.basename(tempPath),
        });
      } catch {
        /* ignore */
      }
    }
  }
}
