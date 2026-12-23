import fs from "node:fs";
import path from "node:path";
import { createLogger } from "@logger";
import { formatMeta } from "@/types/download";

const pathsLog = createLogger("PATHS");

export function getDownloadsDir() {
  const dir =
    process.env.DOWNLOADS_DIR ??
    path.join(/* turbopackIgnore: true */ process.cwd(), "downloads");
  fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  return dir;
}

/** Keep the user title as the filename — no IDs appended. */
export function sanitizeFileName(title: string) {
  const base = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .replace(/^\.+/, "");

  // Leave room for yt-dlp fragment suffixes on filesystems with 255-byte names.
  let name = "";
  for (const char of base) {
    if (Buffer.byteLength(name + char) > 180) break;
    name += char;
  }
  return name.trimEnd() || "video";
}

/**
 * Build output path using title + format extension only.
 * If the file already exists, append " (1)", " (2)", … before the extension.
 */
export function buildOutputPath(title: string, format: string) {
  const meta = formatMeta(format);
  const base = sanitizeFileName(title);
  const dir = getDownloadsDir();

  let fileName = `${base}.${meta.ext}`;
  let filePath = path.join(dir, fileName);
  let n = 1;
  while (fs.existsSync(filePath)) {
    fileName = `${base} (${n}).${meta.ext}`;
    filePath = path.join(dir, fileName);
    n += 1;
    if (n > 9999) break;
  }

  if (n > 1) {
    pathsLog.debug("Resolved output filename collision", {
      base,
      fileName,
      attempt: n - 1,
    });
  }

  return { fileName, filePath };
}
