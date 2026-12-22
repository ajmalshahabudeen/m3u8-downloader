# `src/` Documentation

Next.js App Router source tree for the `m3u8-downloader` web UI, API routes, Prisma client/helpers, Zustand state store, and TypeScript domain types.

## Main Directories

- `app/`: Next.js App Router pages (`page.tsx`, `batch/page.tsx`, `extract/page.tsx`, `all-video-downloader/page.tsx`, `youtube-playlist/page.tsx`, `layout.tsx` with basePath-aware icon metadata and horizontal overflow protection, `error.tsx`, `global-error.tsx`, `not-found.tsx`, `globals.css`, `icon.tsx`, `apple-icon.tsx`) and Node.js API route handlers (`api/downloads/`, `api/extract/`, `api/probe/`, `api/all-video/`, `api/youtube-playlist/`). See [`app/docs.md`](app/docs.md).
- `components/`: React client UI components organized into `downloads/` (forms, status badges, and download list), `layout/` (`header.tsx`), `magic-ui/` (`animated-theme-toggler.tsx`, `grid-pattern.tsx`), `ui/` (shadcn/ui Radix primitives plus glassmorphic `error-card.tsx`), and `providers.tsx` (theme, tooltip, and toast providers). See [`components/docs.md`](components/docs.md).
- `lib/`: Server and client utilities including `all-video.ts` (rate limits and Netscape cookie normalization/saving), `api.ts` (basePath-aware `withBasePath` helper, axios client, `getApiErrorMessage` / `compactToastError` helpers, and download URL builder), `download-worker.ts` (queue dispatch / fallback runner), `extract-stream.ts` (Python extractor wrapper), `file-cleanup.ts` (physical download/cookie/temp file purging), `paths.ts` (output directory and filename sanitization), `prisma.ts` (`PrismaBetterSqlite3` adapter singleton), `probe-stream.ts` (playlist probe wrapper), `python-runner.ts` (`spawn` bridge locating `py -3` / `python3` and running scripts in `python/`), `queue.ts` (Celery/Redis enqueue wrapper), `utils.ts` (`cn` helper), and `validations.ts` (Zod schemas).
- `store/`: `download-store.ts` manages WebSocket queue snapshots, reconnection, manual refresh, creation, deletion, and retries.
- `types/`: Shared TypeScript definitions (`download.ts` with `OUTPUT_FORMATS`, `DownloadStatus`, `DownloadRecord`, and `serializeDownload`; `extract.ts` with `ExtractResult`).
- `generated/`: Auto-generated Prisma client artifacts (`src/generated/prisma/`, gitignored).
