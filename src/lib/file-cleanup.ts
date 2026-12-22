import fs from "node:fs";
import path from "node:path";
import { getDownloadsDir } from "@/lib/paths";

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
  if (download.filePath) deleteFileWithAuxiliary(download.filePath);
  if (download.cookiePath) {
    try {
      fs.unlinkSync(download.cookiePath);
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
      } catch (err) {
        console.warn("Failed removing file in purgeAllDownloadsDirFiles:", fullPath, err);
      }
    }
  } catch (err) {
    console.warn("Failed purging all downloads directory:", err);
  }
}

/**
 * Remove the recorded output and temporary files that use its exact path.
 */
function deleteFileWithAuxiliary(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    console.warn("Failed unlinking file:", filePath, e);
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
      } catch {
        /* ignore */
      }
    }
  }
}
