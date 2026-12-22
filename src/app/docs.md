# `src/app/` Documentation

Next.js App Router routes, global layout, PWA manifest/icons, error boundaries, and API route handlers for `m3u8-downloader`.

## App Pages & Boundaries

- `layout.tsx`: Root layout configuring `Exo_2` and `JetBrains_Mono` fonts, `GridPattern` background, sticky `Header`, mobile-only fixed `MobileBottomNav`, `OfflineBanner`, `viewport` (`themeColor`), PWA metadata (`title: "Video Downloader"`, `applicationName`, `appleWebApp`, basePath-aware `manifest` and icon links), `data-overlayscrollbars-initialize` on `<html>`/`<body>`, `overflow-x-clip` / `min-w-0` horizontal overflow protection, and footer with mobile bottom-nav clearance (`pb-24 md:pb-6`). Created with the Next.js App Router setup and updated for subpath deployments, overflow safety, PWA metadata, offline UI, custom scrollbars, and mobile bottom navigation.
- `globals.css`: Tailwind v4 theme variables, light/dark tokens, custom `.os-scrollbar.os-theme-button` OverlayScrollbars theme (transparent track with floating pill button thumb), `.no-scrollbar` utility (overriding `[data-lenis-prevent]` scrollbars), View Transition rules (`site-header` & `mobile-nav` anchors, `.morph` shared-element blur morph, directional `.nav-forward`/`.nav-back` slides, `.video-switch` crossfade, reduced-motion override), and `.yt-watch-player` sizing for Video.js 10. Created via shadcn/ui initialization and extended for custom scrollbars and view transitions.
- `page.tsx`: Main home route rendering the centered `SmartUrlAnalyzer` (`Video Downloader` hero + intelligent single URL input) with `DownloadsList` (`title="Recent downloads"`) below the fold. Created to detect URL types and guide users to the right workflow.
- `single/page.tsx`: Dedicated single HLS download route (moved from `/`) accepting async `searchParams.url` and rendering `SingleDownloadForm` with `DownloadsList` (`title="Recent downloads"`). Created when `/` became the intelligent analyzer home page.
- `batch/page.tsx`: Batch route rendering `BatchDownloadForm` and `DownloadsList` (`title="Download queue"`). Created for multi-row HLS downloads.
- `extract/page.tsx`: Page extraction route accepting async `searchParams.url` and rendering `ExtractForm` and `DownloadsList` (`title="Recent downloads"`). Created for scraping `.m3u8` URLs from video pages.
- `all-video-downloader/page.tsx`: Universal downloader route accepting async `searchParams.url` and rendering `AllVideoForm` and `DownloadsList` (`title="Recent downloads"`). Created for `yt-dlp` / HLS / direct link downloads.
- `youtube-playlist/page.tsx`: Dedicated playlist route accepting async `searchParams.url` and rendering `YouTubePlaylistForm` and `DownloadsList` (`title="Download Queue & History"`). Created for flat-extracted YouTube playlist downloading.
- `files/page.tsx`: Media library route redirecting legacy `?play=<id>` to `/files/videos?id=<id>` and rendering `FilesLibrary` for searching, filtering, sorting, renaming, downloading, and deleting all downloaded files. Created from the Recent downloads Files button request.
- `files/videos/page.tsx`: Dedicated YouTube-style watch page route accepting async `searchParams.id` (with `?play=` alias fallback) and rendering `VideoWatchPage` with Video.js 10 (`@videojs/react`), Up Next sidebar, Theater mode, and smooth View Transitions to/from `/files`. Created to replace the modal media viewer.
- `settings/page.tsx`: Settings route rendering `SettingsView` for PWA notification toggles, app installation/SW updates, offline cache clearing, and connection status. Created for user-configurable PWA download notifications.
- `offline/page.tsx`: Dedicated offline & server-unavailable fallback route rendering `OfflineView`, precached by `public/sw.js`. Created for resilient offline navigation with retry/reload/navigation actions.
- `manifest.ts`: Next.js Web App Manifest generator using `getAppRootPath()` (no trailing slash on subpaths, matching Next.js `trailingSlash: false` so `start_url`, `id`, `scope`, and `/` shortcut avoid 308 out-of-scope redirects that trigger the Chrome URL bar) plus host-agnostic path-only icon and shortcut URLs (including `/files`). Created for PWA installability.
- `pwa-icon/[variant]/route.tsx`: Static-param PNG route handler using shared `renderAppIcon` (`src/lib/app-icon.tsx`) to serve `192`, `512`, `maskable-192`, and `maskable-512` icons with immutable cache headers. Created from `src/app/icon.tsx` artwork for PWA manifests.
- `error.tsx`: Segment-level React Error Boundary (`'use client'`) displaying Next.js runtime/render errors inside a transparent, blurred red `ErrorCard` with retry (`unstable_retry` / `reset`) and home navigation. Created for resilient App Router error handling.
- `global-error.tsx`: Root-layout fallback Error Boundary (`'use client'`) rendering its own `<html>`/`<body>`, `./globals.css`, and glassmorphic red `ErrorCard` with retry/reload controls. Created for critical root layout recovery.
- `not-found.tsx`: Custom 404 fallback page displaying a glassmorphic red `ErrorCard` and home link. Created for unmatched routes.
- `icon.tsx` & `apple-icon.tsx`: Dynamic PNG app icons generated via shared `renderAppIcon` (`src/lib/app-icon.tsx`). Created for modern HLS branding and unified with PWA manifest icons.

## API Route Handlers (`api/`)

- `api/health/route.ts`: Lightweight `GET`/`HEAD` health probe (`no-store`) used by `connectivity-store.ts` to distinguish network offline from server unreachable (including when WebSockets are blocked by a proxy). Created for offline/server-unavailable detection.
- `api/downloads/route.ts`, `api/downloads/[id]/route.ts`, `api/downloads/[id]/file/route.ts`: CRUD, full-history query (`?all=1`), retry, safe disk + DB rename (`action: "rename"`), physical file cleanup, and local MP4/media file streaming (`?inline=1` inline Content-Disposition with byte-range 206 support alongside attachment downloads). Created for SQLite/Prisma job management.
- `api/probe/route.ts`: HLS master playlist variant probing endpoint. Created for resolution selection.
- `api/extract/route.ts`: Server-side Python/Playwright `.m3u8` stream extraction endpoint. Created for `/extract`.
- `api/all-video/analyze/route.ts` & `api/all-video/route.ts`: URL classification, format probing, rate-limited queueing, and cookie persistence endpoints. Created for `/all-video-downloader`.
- `api/youtube-playlist/analyze/route.ts` & `api/youtube-playlist/batch-queue/route.ts`: Flat playlist extraction and sequential batch queueing endpoints. Created for `/youtube-playlist`.
