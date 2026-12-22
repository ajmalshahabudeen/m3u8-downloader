# `src/components/` Documentation

Client UI components for `m3u8-downloader`, built with React, Tailwind CSS v4, Motion, Lenis, OverlayScrollbars, and Radix/shadcn primitives.

## Subdirectories

- `ui/`: Reusable design-system primitives (`alert-dialog.tsx`, `badge.tsx`, `button.tsx`, `card.tsx`, `checkbox.tsx`, `dropdown-menu.tsx`, `input.tsx`, `label.tsx`, `progress.tsx`, `select.tsx`, `separator.tsx`, `skeleton.tsx`, `sonner.tsx`, `switch.tsx`, `table.tsx`, `tabs.tsx`, `textarea.tsx`, `tooltip.tsx`) plus `error-card.tsx` (transparent, blurred red glassmorphic `ErrorCard` with strict `[overflow-wrap:anywhere]` wrapping, optional collapse/expand, copy-to-clipboard, dismiss, and retry actions so long error strings never trigger horizontal scrollbars). Created with shadcn/ui and custom component authoring.
- `downloads/`: Feature workflows and queue table:
  - `downloads-list.tsx`: Responsive live queue with selection, file availability checks, batch saves, removal dialogs and expandable error details.
  - `single-download-form.tsx`: Single `.m3u8` download form with auto-probing and inline `ErrorCard` feedback.
  - `batch-download-form.tsx`: Multi-row `.m3u8` batch table form with wrapped validation messages and inline `ErrorCard` feedback.
  - `extract-form.tsx`: Video page stream scraper form with progress feedback and inline `ErrorCard` error cards.
  - `all-video-form.tsx`: Universal `yt-dlp`/HLS/direct analyzer & queue form displaying blocked/failed analysis and request errors via `ErrorCard`.
  - `youtube-playlist-form.tsx`: YouTube playlist analyzer, filterable selector, and queue form with separate analyze/queue `ErrorCard` feedback.
  - `format-resolution-fields.tsx`: Output format selector, `useStreamProbe` hook, and `ResolutionPicker` with wrapped translucent red probe error notices.
  - `status-badge.tsx`: Color-coded status badges for download stages.
- `layout/`:
  - `header.tsx`: Sticky navigation bar with active route highlight, Settings icon button placed next to the theme toggle only (not in main nav), and `AnimatedThemeToggler`.
  - `smooth-scroll.tsx`: Client controller initializing `OverlayScrollbars` (with `ClickScrollPlugin` and `os-theme-button` theme) on `document.body` and pairing it with `Lenis` smooth scrolling (respecting `prefers-reduced-motion`, nested scrollables, Radix scroll locks, and route changes). Created for smooth scrolling and custom button-like overlay scrollbars without a track background.
- `pwa/`:
  - `pwa-manager.tsx`: Root client manager rehydrating persisted settings, registering `public/sw.js` with basePath scope, capturing `beforeinstallprompt`, and subscribing to `useDownloadStore` to send throttled PWA progress, completion (with Save action), and failure notifications. Created for PWA lifecycle and download notifications.
  - `offline-banner.tsx`: Global dismissible amber/red glassmorphic status banner shown beneath `Header` when device network is offline or the server is unreachable, with Retry connection, Reload page, and Settings actions. Created for in-app offline/server-down recovery.
  - `offline-view.tsx`: Full-page offline/server-unavailable/recovered card used by `/offline` displaying live network & server badges and Try again, Reload, Home, and Settings actions. Created for offline fallback navigation.
- `settings/`:
  - `settings-view.tsx`: Client UI for `/settings` with master and sub-toggles for PWA download notifications, permission status & test button, PWA install/update/cache controls, and live connection diagnostics. Created for user settings management.
- `magic-ui/`: `animated-theme-toggler.tsx` and `grid-pattern.tsx` visual effects.
- `providers.tsx`: Client context wrapper (`ThemeProvider`, `TooltipProvider`, `SmoothScroll`, `PwaManager`, `connectDownloads`, `startConnectivityMonitor`, and Sonner `Toaster`).
