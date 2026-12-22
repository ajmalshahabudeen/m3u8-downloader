import { open } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { prisma } from "@/lib/prisma";
import { formatMeta } from "@/types/download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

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

function byteRange(header: string | null, size: number) {
  // Ignore unsupported units and multipart requests, returning the whole file.
  const match = header?.match(/^bytes=(\d*)-(\d*)$/i);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return { start, end };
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
  const meta = formatMeta(path.extname(name).slice(1).toLowerCase() || download.format);
  let file;
  try {
    file = await open(download.filePath, "r");
    const { size } = await file.stat();
    if (!size) return fail(410, "The saved file is empty. Queue the video again.");

    const range = head || request.headers.has("if-range")
      ? null
      : byteRange(request.headers.get("range"), size);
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
      "Cache-Control": "private, no-store, no-transform",
    });
    if (head) return new Response(null, { headers });
    if (range) {
      headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    }

    // The stream owns the handle, including cancellation by the browser.
    // Limit the adapter's queue to one chunk for large files on slow links.
    const body = Readable.toWeb(file.createReadStream(range ?? {}), {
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
