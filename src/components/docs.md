# `src/components/` Documentation

Client UI components for `m3u8-downloader`, built with React, Tailwind CSS v4, Motion, Lenis, OverlayScrollbars, and Radix/shadcn primitives.

## Subdirectories

- `ui/`: Reusable design-system primitives (`alert-dialog.tsx`, `badge.tsx`, `button.tsx`, `calendar.tsx`, `card.tsx`, `checkbox.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `input.tsx`, `label.tsx`, `popover.tsx`, `progress.tsx`, `select.tsx`, `separator.tsx`, `skeleton.tsx`, `sonner.tsx`, `switch.tsx`, `table.tsx`, `tabs.tsx`, `textarea.tsx`, `tooltip.tsx`) plus `error-card.tsx` (transparent, blurred red glassmorphic `ErrorCard` with strict `wrap-anywhere` wrapping, optional collapse/expand, copy-to-clipboard, dismiss, and retry actions so long error strings never trigger horizontal scrollbars). Created with shadcn/ui and custom component authoring.
- `downloads/`: Feature workflows and queue table:
  - `smart-url-analyzer.tsx`: Centered `Video Downloader` hero with a single intelligent URL input, live pre-flight URL classification chip, server-backed analysis routing (`/probe`, `/youtube-playlist/analyze`, `/all-video/analyze`), inline quick-download/queue controls, DRM/error cards, and prefilled next-step links to the specialized download pages. Created as the main `/` landing workflow.
  - `downloads-list.tsx`: Responsive live queue with optional integrated title, smart recent-view intelligence (shows today's downloads if ≥10, otherwise tops up to 10 with latest prior downloads), day-grouped headers, active-days `HistoryDatePicker` calendar popover with prev/next active-day stepper, Full history toggle button (loading >100 items via `loadAll`), Files library icon link button, visible-scoped selection, batch saves, inline Play links to `/files?play=<id>`, removal dialogs, and expandable error details.
  - `history-date-picker.tsx`: Reusable popover calendar built on `ui/calendar.tsx` (`react-day-picker` v10) that enables only active download days (with dot indicators and download count tooltips), disables empty days, defaults to the latest active month, and provides recent active-day quick-jump pills. Created for Recent downloads date history and `/files` date filtering.
  - `single-download-form.tsx`: Single `.m3u8` download form with optional `initialUrl` prefill, auto-probing, and inline `ErrorCard` feedback.
  - `batch-download-form.tsx`: Multi-row `.m3u8` batch table form with wrapped validation messages and inline `ErrorCard` feedback.
  - `extract-form.tsx`: Video page stream scraper form with optional `initialUrl` prefill, progress feedback, and inline `ErrorCard` error cards.
  - `all-video-form.tsx`: Universal `yt-dlp`/HLS/direct analyzer & queue form with optional `initialUrl` prefill displaying blocked/failed analysis and request errors via `ErrorCard`.
  - `youtube-playlist-form.tsx`: YouTube playlist analyzer, filterable selector, and queue form with optional `initialUrl` prefill and separate analyze/queue `ErrorCard` feedback.
  - `format-resolution-fields.tsx`: Output format selector, `useStreamProbe` hook, and `ResolutionPicker` with wrapped translucent red probe error notices.
  - `status-badge.tsx`: Color-coded status badges for download stages.
- `files/`: Dedicated `/files` media library components (created for searching, filtering, sorting, inline playback, and file actions):
  - `files-library.tsx`: Main client view for `/files` displaying KPI stats, search input, multi-facet Filter popover (status, media type, format, engine, active-days calendar date picker), Sort dropdown, Grid/List layout toggle, active filter chips, and per-item action bars/overflow menus (Watch/Listen, Download, Rename, Retry, Copy URL/stream link, Open source, Details, Delete). Supports `?play=<id>` auto-open.
  - `media-viewer-dialog.tsx`: Cinema dark dialog streaming videos (`<video controls>`) and audio (`<audio controls>`) inline via `/api/downloads/[id]/file?inline=1` with byte-range seeking, Prev/Next queue navigation, unsupported-codec `ErrorCard` fallback, and Rename/Download/Copy/Source/Delete actions.
  - `rename-dialog.tsx`: Dialog for renaming completed/failed downloads with Zod-matched validation and live sanitized filename preview preserving file extension.
  - `file-details-dialog.tsx`: Read-only metadata inspection dialog for a download record (status, format, size, filename, engine, extractor, timestamps, copyable URL/referer, and error card).
- `layout/`:
  - `nav-links.ts`: Shared `NAV_LINKS` definitions (desktop & compact mobile labels, icons) and `isNavLinkActive` helper used by `Header` and `MobileBottomNav`. Created to keep desktop and mobile navigation in sync.
  - `header.tsx`: Sticky header displaying the `Video Downloader` brand on mobile and desktop, desktop/tablet animated nav (`hidden md:flex` with Motion `layoutId` active pill), Settings icon button placed next to the theme toggle only (not in main nav), and `AnimatedThemeToggler`.
  - `mobile-bottom-nav.tsx`: Fixed floating frosted-glass bottom navigation bar rendered on mobile screens only (`md:hidden`) with Motion entrance spring, shared-element `layoutId` sliding active pill & top accent bar, active icon lift, and `whileTap` feedback. Created to move top nav to bottom nav on mobile.
  - `smooth-scroll.tsx`: Client controller initializing `OverlayScrollbars` (with `ClickScrollPlugin` and `os-theme-button` theme) on `document.body` and pairing it with `Lenis` smooth scrolling (respecting `prefers-reduced-motion`, nested scrollables, Radix scroll locks, and route changes). Created for smooth scrolling and custom button-like overlay scrollbars without a track background.
- `pwa/`:
  - `pwa-manager.tsx`: Root client manager rehydrating persisted settings, registering `public/sw.js` with `getAppRootPath()` scope (matching `Service-Worker-Allowed` header and removing superseded trailing-slash subpath registrations), capturing `beforeinstallprompt`, and subscribing to `useDownloadStore` to send throttled PWA progress, completion (with Save action), and failure notifications. Created for PWA lifecycle and download notifications.
  - `offline-banner.tsx`: Global dismissible amber/red glassmorphic status banner shown beneath `Header` when device network is offline or the server is unreachable, with Retry connection, Reload page, and Settings actions. Created for in-app offline/server-down recovery.
  - `offline-view.tsx`: Full-page offline/server-unavailable/recovered card used by `/offline` displaying live network & server badges and Try again, Reload, Home, and Settings actions. Created for offline fallback navigation.
- `settings/`:
  - `settings-view.tsx`: Client UI for `/settings` with master and sub-toggles for PWA download notifications, permission status & test button, PWA install/update/cache controls, and live connection diagnostics. Created for user settings management.
- `magic-ui/`: `animated-theme-toggler.tsx` and `grid-pattern.tsx` visual effects.
- `providers.tsx`: Client context wrapper (`MotionConfig` with `reducedMotion="user"`, `ThemeProvider`, `TooltipProvider`, `SmoothScroll`, `PwaManager`, `connectDownloads`, `startConnectivityMonitor`, and Sonner `Toaster`).
