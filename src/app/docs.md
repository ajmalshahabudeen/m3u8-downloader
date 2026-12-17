# `src/app/` Documentation

Next.js App Router routes, global layout, icons, error boundaries, and API route handlers for `m3u8-downloader`.

## App Pages & Boundaries

- `layout.tsx`: Root layout configuring `Exo_2` and `JetBrains_Mono` fonts, `GridPattern` background, sticky `Header`, `overflow-x-clip` / `min-w-0` horizontal overflow protection, basePath-aware favicon metadata, and footer. Created with the Next.js App Router setup and updated for subpath deployments and layout overflow safety.
- `globals.css`: Tailwind v4 theme variables and light/dark tokens. Created via shadcn/ui initialization.
- `page.tsx`: Home route rendering `SingleDownloadForm` and `DownloadsList`. Created for single HLS downloads.
- `batch/page.tsx`: Batch route rendering `BatchDownloadForm` and `DownloadsList`. Created for multi-row HLS downloads.
- `extract/page.tsx`: Page extraction route rendering `ExtractForm` and `DownloadsList`. Created for scraping `.m3u8` URLs from video pages.
- `all-video-downloader/page.tsx`: Universal downloader route rendering `AllVideoForm` and `DownloadsList`. Created for `yt-dlp` / HLS / direct link downloads.
- `youtube-playlist/page.tsx`: Dedicated playlist route rendering `YouTubePlaylistForm` and `DownloadsList`. Created for flat-extracted YouTube playlist downloading.
- `error.tsx`: Segment-level React Error Boundary (`'use client'`) displaying Next.js runtime/render errors inside a transparent, blurred red `ErrorCard` with retry (`unstable_retry` / `reset`) and home navigation. Created for resilient App Router error handling.
- `global-error.tsx`: Root-layout fallback Error Boundary (`'use client'`) rendering its own `<html>`/`<body>`, `./globals.css`, and glassmorphic red `ErrorCard` with retry/reload controls. Created for critical root layout recovery.
- `not-found.tsx`: Custom 404 fallback page displaying a glassmorphic red `ErrorCard` and home link. Created for unmatched routes.
- `icon.tsx` & `apple-icon.tsx`: Dynamic PNG app icons generated via `next/og` `ImageResponse`. Created for modern HLS branding.

## API Route Handlers (`api/`)

- `api/downloads/route.ts`, `api/downloads/[id]/route.ts`, `api/downloads/[id]/file/route.ts`: CRUD, retry, physical file cleanup, and local MP4/media file streaming endpoints. Created for SQLite/Prisma job management.
- `api/probe/route.ts`: HLS master playlist variant probing endpoint. Created for resolution selection.
- `api/extract/route.ts`: Server-side Python/Playwright `.m3u8` stream extraction endpoint. Created for `/extract`.
- `api/all-video/analyze/route.ts` & `api/all-video/route.ts`: URL classification, format probing, rate-limited queueing, and cookie persistence endpoints. Created for `/all-video-downloader`.
- `api/youtube-playlist/analyze/route.ts` & `api/youtube-playlist/batch-queue/route.ts`: Flat playlist extraction and sequential batch queueing endpoints. Created for `/youtube-playlist`.
