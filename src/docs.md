# `src/` Documentation

Next.js App Router source tree for the `m3u8-downloader` web UI, API routes, Prisma client/helpers, Zustand state stores, and TypeScript domain types.

## Main Directories

- `app/`: Next.js App Router pages (`page.tsx` smart analyzer home, `single/page.tsx`, `batch/page.tsx`, `extract/page.tsx`, `all-video-downloader/page.tsx`, `youtube-playlist/page.tsx`, `files/page.tsx`, `files/videos/page.tsx`, `settings/page.tsx`, `offline/page.tsx`), PWA metadata/routes (`manifest.ts`, `pwa-icon/[variant]/route.tsx`, `icon.tsx`, `apple-icon.tsx`), `layout.tsx` (with `Header`, `MobileBottomNav`, `OfflineBanner`, PWA viewport/metadata, basePath-aware manifest & icon links, `data-overlayscrollbars-initialize`, and horizontal overflow protection), `error.tsx`, `global-error.tsx`, `not-found.tsx`, `globals.css` (Tailwind v4 theme + transparent-track button-style OverlayScrollbars theme + View Transition styles), and Node.js API route handlers (`api/health/`, `api/downloads/`, `api/extract/`, `api/probe/`, `api/all-video/`, `api/youtube-playlist/`). See [`app/docs.md`](app/docs.md).
- `components/`: React client UI components organized into `downloads/` (smart URL analyzer, forms, status badges, active-days calendar picker, and smart download list), `files/` (Files media library, YouTube-style `/files/videos` watch page, Video.js 10 player wrapper, rename dialog, and details dialog), `layout/` (`nav-links.ts`, `header.tsx` with `Video Downloader` branding, desktop animated nav, and settings icon next to theme toggle only, `mobile-bottom-nav.tsx` for animated mobile-only bottom navigation, `smooth-scroll.tsx` for Lenis + OverlayScrollbars), `pwa/` (`pwa-manager.tsx`, `offline-banner.tsx`, `offline-view.tsx`), `settings/` (`settings-view.tsx`), `magic-ui/` (`animated-theme-toggler.tsx`, `grid-pattern.tsx`), `ui/` (shadcn/ui Radix primitives plus glassmorphic `error-card.tsx`), and `providers.tsx` (`MotionConfig`, theme, tooltip, smooth scroll, PWA manager, connectivity monitor, and toast providers). See [`components/docs.md`](components/docs.md).
- `lib/`: Server and client utilities including:
  - `all-video.ts`: rate limits and Netscape cookie normalization/saving.
  - `api.ts`: basePath-aware `getAppRootPath` (subpath root without trailing slash matching Next.js `trailingSlash: false`) and `withBasePath` helpers, axios client, `getApiErrorMessage` / `compactToastError` helpers, full-history fetch (`fetchAllDownloads`), `renameDownload`, and download/inline stream URL builders (`fileDownloadUrl`, `fileStreamUrl`).
  - `app-icon.tsx`: shared HLS stream play & download SVG emblem rendered to PNG via `next/og` `ImageResponse` for `icon.tsx`, `apple-icon.tsx`, and PWA manifest icons (`192`, `512`, `maskable-192`, `maskable-512`). Created by extracting the artwork from `src/app/icon.tsx`.
  - `download-utils.ts`: client-safe formatting, local date-key conversion, media format detection (`isAudioFormat`, `isBrowserFriendlyVideo`), filename sanitization preview, date grouping, and `computeSmartRecentDownloads` intelligence helper (today's items when ≥10, otherwise topped up to 10 with latest previous downloads). Created for `DownloadsList` and `/files`.
  - `download-worker.ts`: queue dispatch / fallback runner.
  - `extract-stream.ts`: Python extractor wrapper.
  - `file-cleanup.ts`: physical download/cookie/temp file purging.
  - `paths.ts`: output directory and filename sanitization.
  - `prisma.ts`: `PrismaBetterSqlite3` adapter singleton.
  - `probe-stream.ts`: playlist probe wrapper.
  - `pwa-notifications.ts`: Service Worker-first PWA notification helper (`showPwaNotification`, permission checks, Unicode progress bar builder, cache clearing). Created for download progress and completion alerts.
  - `python-runner.ts`: `spawn` bridge locating `py -3` / `python3`, running scripts in `python/`, logging launches/exits/timeouts via root `logger.js` (`@logger`), and line-buffering stderr to forward formatted Python log lines verbatim while keeping raw stderr clean for error fallbacks.
  - `queue.ts`: Celery/Redis enqueue wrapper with structured dispatch/rejection/requeue logging via `@logger`.
  - Root `../logger.js` (imported via `@logger` alias in `tsconfig.json` and copied into the Docker runner stage alongside `base-path.js` and `server.mjs`): single shared CommonJS terminal logger with JSDoc types providing timestamps, color-coded aligned level/tag badges, durations, byte sizes, secret redaction, URL truncation, HTTP request logging, and formatted-line pass-through detection (`LOG_LEVEL`, `LOG_TZ`, `LOG_COLOR`, `NO_COLOR`, `FORCE_COLOR`). Created to route all Next.js, custom server, and API action logs through one file.
  - `url-intelligence.ts`: Client-safe deterministic URL classifier mirroring `python/classify_media.py` rules (DRM blocking, HLS `.m3u8`, DASH `.mpd`, direct media, known yt-dlp sites, generic pages) plus YouTube playlist/channel/video-in-playlist detection, target metadata, and `?url=` prefill helpers (`buildTargetHref`, `extractInitialUrl`). Created for the intelligent main page and route handoffs.
  - `utils.ts`: `cn` helper.
  - `validations.ts`: Zod schemas (including `renameDownloadSchema` for renaming downloads).
- `store/`:
  - `download-store.ts`: manages WebSocket queue snapshots (latest 100), full-history lazy loading (`loadAll`) merged seamlessly with live updates, reconnection, manual refresh, creation, deletion, retries, and `rename`.
  - `connectivity-store.ts`: tracks browser online/offline state, `/api/health` server reachability with backoff retries, banner dismissal, and WebSocket-aware monitoring (`startConnectivityMonitor`). Created for offline and server-unavailable UI.
  - `pwa-store.ts`: tracks Service Worker registration/update lifecycle, standalone install state, `beforeinstallprompt` event, and cache clearing. Created for PWA management.
  - `settings-store.ts`: persisted Zustand store (`m3u8-downloader-settings-v1`, `skipHydration: true`) holding download notification toggles (`notificationsEnabled`, `notifyProgress`, `notifyCompletion`, `notifyOnlyInBackground`). Created for `/settings`.
- `types/`: Shared TypeScript definitions (`download.ts` with `OUTPUT_FORMATS`, `DownloadStatus`, `DownloadRecord`, and `serializeDownload`; `extract.ts` with `ExtractResult`).
- `generated/`: Auto-generated Prisma client artifacts (`src/generated/prisma/`, gitignored).
