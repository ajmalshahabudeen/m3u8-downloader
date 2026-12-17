# `src/components/` Documentation

Client UI components for `m3u8-downloader`, built with React, Tailwind CSS v4, Motion, and Radix/shadcn primitives.

## Subdirectories

- `ui/`: Reusable design-system primitives (`alert-dialog.tsx`, `badge.tsx`, `button.tsx`, `card.tsx`, `checkbox.tsx`, `dropdown-menu.tsx`, `input.tsx`, `label.tsx`, `progress.tsx`, `select.tsx`, `separator.tsx`, `skeleton.tsx`, `sonner.tsx`, `switch.tsx`, `table.tsx`, `tabs.tsx`, `textarea.tsx`, `tooltip.tsx`) plus `error-card.tsx` (transparent, blurred red glassmorphic `ErrorCard` with strict `[overflow-wrap:anywhere]` wrapping, optional collapse/expand, copy-to-clipboard, dismiss, and retry actions so long error strings never trigger horizontal scrollbars). Created with shadcn/ui and custom component authoring.
- `downloads/`: Feature workflows and queue table:
  - `downloads-list.tsx`: Polled download queue table with selection checkboxes, batch clear/auto-save modals, wrapped cells, store refresh error display, and per-row collapsible `ErrorCard` failure details. Created as the shared download queue UI.
  - `single-download-form.tsx`: Single `.m3u8` download form with auto-probing and inline `ErrorCard` feedback.
  - `batch-download-form.tsx`: Multi-row `.m3u8` batch table form with wrapped validation messages and inline `ErrorCard` feedback.
  - `extract-form.tsx`: Video page stream scraper form with progress feedback and inline `ErrorCard` error cards.
  - `all-video-form.tsx`: Universal `yt-dlp`/HLS/direct analyzer & queue form displaying blocked/failed analysis and request errors via `ErrorCard`.
  - `youtube-playlist-form.tsx`: YouTube playlist analyzer, filterable selector, and queue form with separate analyze/queue `ErrorCard` feedback.
  - `format-resolution-fields.tsx`: Output format selector, `useStreamProbe` hook, and `ResolutionPicker` with wrapped translucent red probe error notices.
  - `status-badge.tsx`: Color-coded status badges for download stages.
- `layout/`: `header.tsx` sticky navigation bar with active route highlight and theme toggle.
- `magic-ui/`: `animated-theme-toggler.tsx` and `grid-pattern.tsx` visual effects.
- `providers.tsx`: Client context wrapper (`ThemeProvider`, `TooltipProvider`, and Sonner `Toaster`).
