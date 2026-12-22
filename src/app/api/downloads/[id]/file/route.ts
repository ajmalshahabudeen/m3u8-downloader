import { open } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { prisma } from "@/lib/prisma";
import { formatMeta } from "@/types/download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Cap inline streaming ranges to 2 MiB per 206 response so large files stream
// smoothly in small chunks instead of flooding mobile RAM/buffers in one blast.
const INLINE_STREAM_CHUNK_BYTES = 2 * 1024 * 1024;
const INLINE_READ_WATER_MARK = 64 * 1024;

// HTTP headers must be byte strings. Keep the original UTF-8 name in filename*
// and supply an ASCII fallback for clients that only understand filename.
function contentDisposition(name: string, inline: boolean) {
  const clean = name.replace(/[\x00-\x1f\x7f"\\/]/g, "_");
  const fallback = clean.replace(/[^\x20-\x7e]|%/gu, "_");
  const encoded = encodeURIComponent(clean).replace(
    /['()*]/g,
    (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  const type = inline ? "inline" : "attachment";
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function byteRange(
  header: string | null,
  size: number,
  maxChunkBytes?: number,
) {
  // Ignore unsupported units and multipart requests, returning the whole file.
  const match = header?.match(/^bytes=(\d*)-(\d*)$/i);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  let end =
    match[1] && match[2]
      ? Math.min(Number(match[2]), size - 1)
      : size - 1;
  if (
    maxChunkBytes &&
    match[1] &&
    end - start + 1 > maxChunkBytes
  ) {
    end = Math.min(start + maxChunkBytes - 1, size - 1);
  }
  return { start, end };
}

function matchesIfRange(
  ifRange: string | null,
  etag: string,
  lastModified: string,
) {
  if (!ifRange) return true;
  const trimmed = ifRange.trim();
  if (trimmed.startsWith('"') || trimmed.startsWith('W/"')) {
    return trimmed === etag || trimmed.replace(/^W\//, "") === etag;
  }
  const parsedIfRange = Date.parse(trimmed);
  const parsedLastMod = Date.parse(lastModified);
  if (Number.isNaN(parsedIfRange) || Number.isNaN(parsedLastMod)) return false;
  return parsedLastMod <= parsedIfRange;
}

async function serveFile(request: Request, { params }: Params) {
  const { id } = await params;
  const head = request.method === "HEAD";
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  const fail = (status: number, error: string) =>
    head ? new Response(null, { status }) : Response.json({ error }, { status });

  const download = await prisma.download.findUnique({
    where: { id },
    select: { status: true, filePath: true, fileName: true, format: true },
  });
  if (!download) return fail(404, "This download is no longer in the queue.");
  if (download.status !== "COMPLETED" || !download.filePath) {
    return fail(409, "The file is still being prepared.");
  }

  const name = download.fileName || path.basename(download.filePath);
  const meta = formatMeta(
    path.extname(name).slice(1).toLowerCase() || download.format,
  );
  let file;
  try {
    file = await open(download.filePath, "r");
    const stats = await file.stat();
    const { size, mtimeMs, mtime } = stats;
    if (!size) {
      return fail(410, "The saved file is empty. Queue the video again.");
    }

    const etag = `"${size.toString(16)}-${Math.trunc(mtimeMs).toString(16)}"`;
    const lastModified = mtime.toUTCString();
    const ifRange = request.headers.get("if-range");
    const allowRange =
      !head && matchesIfRange(ifRange, etag, lastModified);
    const range = allowRange
      ? byteRange(
          request.headers.get("range"),
          size,
          inline ? INLINE_STREAM_CHUNK_BYTES : undefined,
        )
      : null;

    if (range && range.start > range.end) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${size}` },
      });
    }

    const headers = new Headers({
      "Content-Type": meta.mime,
      "Content-Length": String(range ? range.end - range.start + 1 : size),
      "Content-Disposition": contentDisposition(name, inline),
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Last-Modified": lastModified,
      // Prevent reverse proxies (e.g. nginx/tailscale) from buffering huge videos.
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": inline
        ? "private, max-age=0, must-revalidate, no-transform"
        : "private, no-store, no-transform",
    });

    if (head) return new Response(null, { headers });
    if (range) {
      headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    }

    // Stream small chunks directly from disk and destroy immediately on abort
    // (seek, video switch, or closed mobile tab) so descriptors never leak.
    const nodeStream = file.createReadStream({
      ...(range ?? {}),
      highWaterMark: INLINE_READ_WATER_MARK,
    });
    const onAbort = () => {
      nodeStream.destroy();
    };
    if (request.signal.aborted) {
      nodeStream.destroy();
    } else {
      request.signal.addEventListener("abort", onAbort, { once: true });
      nodeStream.once("close", () => {
        request.signal.removeEventListener("abort", onAbort);
      });
    }

    const body = Readable.toWeb(nodeStream, {
      strategy: { highWaterMark: 1 },
    }) as ReadableStream<Uint8Array>;
    file = undefined;
    return new Response(body, { status: range ? 206 : 200, headers });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return fail(410, "The saved file is missing. Queue the video again.");
    }
    console.error("Could not serve download", id, error);
    return fail(500, "Could not read the saved file from server storage.");
  } finally {
    await file?.close();
  }
}

export { serveFile as GET, serveFile as HEAD };
