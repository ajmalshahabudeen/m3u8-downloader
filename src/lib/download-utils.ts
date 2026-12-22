import type { DownloadRecord, DownloadStatus } from "@/types/download";

const AUDIO_FORMATS = new Set(["mp3", "m4a", "aac", "ogg", "wav", "flac", "opus"]);
const BROWSER_NATIVE_VIDEO_FORMATS = new Set(["mp4", "webm", "mov", "m4v"]);

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function toLocalDateKey(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function fromDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function formatDateKeyLabel(
  dateKey: string,
  now: Date = new Date(),
): string {
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  if (dateKey === todayKey) return "Today";
  if (dateKey === yesterdayKey) return "Yesterday";

  const date = fromDateKey(dateKey);
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function formatFullDateKey(dateKey: string): string {
  const date = fromDateKey(dateKey);
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatTime(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDateTime(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function isActiveDownload(status: DownloadStatus): boolean {
  return status !== "COMPLETED" && status !== "FAILED";
}

export function isPlayableDownload(item: DownloadRecord): boolean {
  return item.status === "COMPLETED" && !item.fileMissing;
}

export function getMediaExtension(
  format: string,
  fileName?: string | null,
): string {
  if (fileName) {
    const idx = fileName.lastIndexOf(".");
    if (idx > -1 && idx < fileName.length - 1) {
      return fileName.slice(idx + 1).toLowerCase();
    }
  }
  return format.toLowerCase();
}

export function isAudioFormat(
  format: string,
  fileName?: string | null,
): boolean {
  return AUDIO_FORMATS.has(getMediaExtension(format, fileName));
}

export function isBrowserFriendlyVideo(
  format: string,
  fileName?: string | null,
): boolean {
  return BROWSER_NATIVE_VIDEO_FORMATS.has(getMediaExtension(format, fileName));
}

/** Client-safe preview of the server's sanitizeFileName logic (src/lib/paths.ts). */
export function previewSanitizedFileName(
  title: string,
  currentFileName: string | null,
  format: string,
): string {
  const ext = `.${getMediaExtension(format, currentFileName)}`;
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .replace(/^\.+/, "");

  const encoder = new TextEncoder();
  let name = "";
  for (const char of cleaned) {
    if (encoder.encode(name + char).length > 180) break;
    name += char;
  }
  return `${name.trimEnd() || "video"}${ext}`;
}

export interface DateGroup {
  dateKey: string;
  label: string;
  items: DownloadRecord[];
}

export function buildDownloadsByDate(
  downloads: DownloadRecord[],
): Map<string, DownloadRecord[]> {
  const map = new Map<string, DownloadRecord[]>();
  for (const item of downloads) {
    const key = toLocalDateKey(item.createdAt);
    const list = map.get(key);
    if (list) {
      list.push(item);
    } else {
      map.set(key, [item]);
    }
  }
  return map;
}

export function groupDownloadsByDate(
  downloads: DownloadRecord[],
  now: Date = new Date(),
): DateGroup[] {
  const map = buildDownloadsByDate(downloads);
  return Array.from(map.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, items]) => ({
      dateKey,
      label: formatDateKeyLabel(dateKey, now),
      items,
    }));
}

export interface SmartRecentResult {
  visible: DownloadRecord[];
  hiddenCount: number;
  todayCount: number;
  shownFromToday: number;
  shownFromEarlier: number;
  usedTodayOnly: boolean;
}

/**
 * Shows today's downloads if there are at least `threshold` (10) today;
 * otherwise fills up to `threshold` with the most recent previous downloads
 * (always keeping any actively running jobs visible). Remaining older items
 * are tucked behind the date history calendar and full history toggle.
 */
export function computeSmartRecentDownloads(
  downloads: DownloadRecord[],
  now: Date = new Date(),
  threshold = 10,
): SmartRecentResult {
  const todayKey = toLocalDateKey(now);
  const sorted = [...downloads].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const todayItems = sorted.filter((item) => toLocalDateKey(item.createdAt) === todayKey);
  const activeIds = new Set(
    sorted.filter((item) => isActiveDownload(item.status)).map((item) => item.id),
  );

  let visible: DownloadRecord[];
  let usedTodayOnly = false;

  if (todayItems.length >= threshold) {
    usedTodayOnly = true;
    const todayIds = new Set(todayItems.map((item) => item.id));
    const olderActive = sorted.filter(
      (item) => activeIds.has(item.id) && !todayIds.has(item.id),
    );
    visible = [...todayItems, ...olderActive];
  } else {
    const initial = sorted.slice(0, threshold);
    const initialIds = new Set(initial.map((item) => item.id));
    const extraActive = sorted.filter(
      (item) => activeIds.has(item.id) && !initialIds.has(item.id),
    );
    visible = [...initial, ...extraActive];
  }

  const shownFromToday = visible.filter(
    (item) => toLocalDateKey(item.createdAt) === todayKey,
  ).length;
  const shownFromEarlier = visible.length - shownFromToday;

  return {
    visible,
    hiddenCount: Math.max(0, sorted.length - visible.length),
    todayCount: todayItems.length,
    shownFromToday,
    shownFromEarlier,
    usedTodayOnly,
  };
}
