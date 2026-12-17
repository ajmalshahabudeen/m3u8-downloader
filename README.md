# m3u8 Downloader

Docker + Next.js app to download HLS (`.m3u8`) streams as MP4 files — inspired by [jakiyaa/m3u8-downloader](https://github.com/jakiyaa/m3u8-downloader) and the Colab notebook that runs:

```bash
sudo apt install -y ffmpeg
pip install --user m3u8downloader
downloadm3u8 -o output.mp4 "https://…/playlist.m3u8"
```

## Features

- **Single download** (`/`) — title + m3u8 link form
- **Batch downloads** (`/batch`) — table UI for multiple jobs
- **From URL** (`/extract`) — paste a video page URL; auto-fetch title + m3u8 when present
- **All-video downloader** (`/all-video-downloader`) — public page/media URLs via **yt-dlp** + HLS/ffmpeg + direct HTTP (DRM hosts blocked)
- **YouTube playlist** (`/youtube-playlist`) — analyze playlists and batch-queue selected videos
- **Prisma + SQLite** job history and status
- **Background queue** — **Redis + Celery** process-isolated workers (prefork); parallel downloads without hanging the Next.js process
- **Cookies.txt**, playlist toggle, quality/format pickers, optional AI classify router (`CLASSIFY_AI_URL` / `CLASSIFY_AI_KEY`)
- **shadcn/ui** components + Magic UI-style grid background & animated theme toggle
- **axios · zustand · motion · react-hook-form · react-icons**

## Stack

| Layer | Tech |
|--------|------|
| UI | Next.js (App Router), Tailwind v4, shadcn/ui |
| State | Zustand + axios polling |
| DB | Prisma 7 + SQLite (`better-sqlite3` adapter, WAL for multi-worker) |
| Queue | **Redis 7** + **Celery 5** (prefork pool, late ack, time limits) |
| All-video | **yt-dlp** + smart router (`classify_media.py`) |
| Downloader | **Python** `download_stream.py` / `all_video_download.py` in isolated child processes |
| Extract | **Python** `extract_stream.py` (requests + BeautifulSoup + Playwright) |
| Deploy | Docker / Docker Compose (`web` + `redis` + `worker`) |

## Quick start (Docker)

### One-click / scripted launch (recommended)

**Windows** (double-click or from `cmd`):

```bat
run.bat
```

**Linux / macOS / Git Bash**:

```bash
chmod +x run.sh
./run.sh
```

The scripts will:

1. Verify Docker CLI is installed  
2. Wait/retry until the Docker daemon is running  
3. Detect `docker compose` (v2) or `docker-compose` (v1)  
4. **Fingerprint** app sources (`src/`, `python/`, `prisma/`, Dockerfile, compose, lockfile, …)  
5. Compare to `.docker-build-fingerprint` + container label → detect **old vs new code**  
6. If code or `.env` changed (or container missing/unhealthy): **`docker compose up -d --build --force-recreate`**  
7. If already running with matching fingerprint: fast path (no rebuild)  
8. Confirm container exists & is running (restart/create with retries)  
9. Poll health at `http://127.0.0.1:38478<basePath>/api/downloads`  
10. Open `APP_URL` from `.env` (or `http://127.0.0.1:38478<basePath>`) in your default browser  

Force a rebuild anytime:

```bash
FORCE_BUILD=1 ./run.sh
```

```bat
set FORCE_BUILD=1
run.bat
```

### Manual

```bash
docker compose up --build -d
```

Open [http://localhost:38478](http://localhost:38478) (or `http://localhost:38478<basePath>` if `APP_URL` / `NEXT_PUBLIC_BASE_PATH` specifies a subpath).

Production listens on **port `38478`** (host + container) so it won’t collide with common Next/dev ports like `3000` / `8080`. Override with `PORT` and the compose `ports:` mapping if needed.

## Subpath & Tailscale Serve Setup

Next.js mounts all pages, `/_next/static` chunks, icons, and `/api/*` routes at the subpath parsed from `APP_URL` (or explicitly set via `NEXT_PUBLIC_BASE_PATH`) at **build time** — nothing is hardcoded in `next.config.ts`.

1. Configure `.env` (copy from `.env.example` if needed):

```env
APP_URL="https://your-node.ts.net/videodownloader"
# Optional explicit override (set to "/" to force root mounting):
# NEXT_PUBLIC_BASE_PATH="/videodownloader"
```

2. Point Tailscale Serve at the **matching upstream subpath** so Tailscale does not strip `/videodownloader` before forwarding to Next.js:

```bash
tailscale serve --bg --set-path=/videodownloader http://127.0.0.1:38478/videodownloader
```

3. Rebuild the Docker image whenever `APP_URL` or `NEXT_PUBLIC_BASE_PATH` changes (Next.js inlines `basePath` and `NEXT_PUBLIC_BASE_PATH` into `.next` at build time). Running `run.bat` / `run.sh` detects `.env` changes automatically, or rebuild manually with:

```bash
docker compose up -d --build --force-recreate
```

> **Note:** To run at root `/` instead of a subpath, set `APP_URL="http://127.0.0.1:38478"` (or `NEXT_PUBLIC_BASE_PATH="/"`) in `.env` and rebuild.

Persistent volumes:

- `m3u8-data` → SQLite database
- `m3u8-downloads` → completed MP4 files

## Local development

### Prerequisites

- Node.js 20+
- ffmpeg on `PATH` (and optionally `pip install m3u8downloader`)

### Setup

```bash
bun install
cp .env.example .env
bun run db:push
bun run dev
```

App: [http://localhost:3000](http://localhost:3000) (plus `<basePath>` if configured in `.env`).

### Scripts

| Script | Description |
|--------|-------------|
| `bun run dev` | Next.js dev server |
| `bun run build` | Production build |
| `bun run start` | Start production server |
| `bun run lint` | Run ESLint |
| `bun run db:generate` | Generate Prisma client |
| `bun run db:push` | Push schema to SQLite (dev) |
| `bun run db:migrate` | Create/apply migrations |
| `bun run db:studio` | Prisma Studio |

## Environment

See `.env.example`:

```env
DATABASE_URL="file:./prisma/dev.db"
DOWNLOADS_DIR="./downloads"
MAX_CONCURRENT_DOWNLOADS=2
DOWNLOAD_TIMEOUT_MS=1800000
DOWNLOADER=ffmpeg
APP_URL="http://127.0.0.1:38478"
# APP_URL="https://your-node.ts.net/videodownloader"
# NEXT_PUBLIC_BASE_PATH="/videodownloader"
# DOWNLOADM3U8_BIN=/usr/local/bin/downloadm3u8
# FFMPEG_BIN=ffmpeg
```

## API

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/downloads` | List jobs |
| `POST` | `/api/downloads` | Create one `{ title, url }` or batch `{ items: [...] }` |
| `GET` | `/api/downloads/:id` | Job detail |
| `DELETE` | `/api/downloads/:id` | Delete job (+ file) |
| `PATCH` | `/api/downloads/:id` | `{ "action": "retry" }` |
| `GET` | `/api/downloads/:id/file` | Download completed MP4 |

## Notes

- Only download content you have the right to access.
- Some streams require cookies/headers or DRM; this tool handles plain HLS best.
- Progress is approximate when using ffmpeg without a known duration.
- Default downloader is **ffmpeg** (`DOWNLOADER=ffmpeg`). Set `DOWNLOADER=downloadm3u8` to use the Python CLI from the Colab notebook instead.
- ffmpeg is run with `-nostdin` so it works correctly as a background child process.

## License

MIT
