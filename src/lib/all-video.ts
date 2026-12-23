import fs from "node:fs";
import path from "node:path";
import { createLogger } from "@logger";
import { prisma } from "@/lib/prisma";

const allVideoLog = createLogger("ALL-VIDEO");
const cookiesLog = createLogger("COOKIES");

const cwd = /* turbopackIgnore: true */ process.cwd();

export function allVideoEnabled() {
  return (process.env.ALL_VIDEO_ENABLED ?? "1") !== "0";
}

export function maxAllVideoConcurrent() {
  return Math.max(1, Number(process.env.ALL_VIDEO_MAX_CONCURRENT ?? 3));
}

export function maxAllVideoPerHour() {
  return Math.max(1, Number(process.env.ALL_VIDEO_MAX_PER_HOUR ?? 30));
}

export function cookiesDir() {
  const dir =
    process.env.COOKIES_DIR ??
    path.join(cwd, "data", "cookies");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Returns error message if rate-limited, else null. */
export async function checkAllVideoRateLimits(): Promise<string | null> {
  const maxConcurrent = maxAllVideoConcurrent();
  const concurrent = await prisma.download.count({
    where: {
      jobType: "all_video",
      status: {
        in: [
          "PENDING",
          "PROBING",
          "EXTRACTING",
          "DOWNLOADING",
          "COMBINING",
          "CONVERTING",
          "FINALIZING",
        ],
      },
    },
  });
  if (concurrent >= maxConcurrent) {
    allVideoLog.warn("Rate limit hit (concurrent jobs)", {
      concurrent,
      maxConcurrent,
    });
    return `Too many active all-video jobs (max ${maxConcurrent}). Wait for some to finish.`;
  }

  const maxPerHour = maxAllVideoPerHour();
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const lastHour = await prisma.download.count({
    where: {
      jobType: "all_video",
      createdAt: { gte: since },
    },
  });
  if (lastHour >= maxPerHour) {
    allVideoLog.warn("Rate limit hit (hourly cap)", {
      lastHour,
      maxPerHour,
    });
    return `Hourly all-video limit reached (max ${maxPerHour}/hour). Try later.`;
  }
  return null;
}

export function normalizeCookiesContent(content: string): string {
  let clean = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  if (!clean) return "";
  if (!clean.startsWith("# Netscape")) {
    clean = `# Netscape HTTP Cookie File\n${clean}`;
  }
  return clean;
}

export function saveCookiesFile(jobId: string, content: string): string {
  const clean = normalizeCookiesContent(content);
  const dataLines = clean
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (!clean || dataLines.length === 0) {
    cookiesLog.warn("Rejected invalid cookies.txt payload", { id: jobId });
    throw new Error("Empty or invalid Netscape cookies format");
  }
  const filePath = path.join(cookiesDir(), `${jobId}.txt`);
  fs.writeFileSync(filePath, clean, "utf8");
  cookiesLog.info("Saved cookies.txt for job", {
    id: jobId,
    cookieLines: dataLines.length,
  });
  return filePath;
}
