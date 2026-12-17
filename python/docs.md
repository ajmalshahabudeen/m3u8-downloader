# `python/` Documentation

Python scripts and worker modules used by `m3u8-downloader` for URL classification, stream probing, Playwright extraction, HLS downloading, `yt-dlp` downloading, and Celery task execution.

## Files

- `all_video_download.py`: Universal media analyzer and downloader (`analyze`, `playlist_analyze`, `download` modes) combining `yt-dlp` (with Node.js `js_runtimes` and `ejs:github` remote components), `ffmpeg`/`download_stream.py`, `extract_stream.py`, and direct HTTP streaming. Created for the `/all-video-downloader` and `/youtube-playlist` workflows.
- `classify_media.py`: Deterministic rule-based media router (with optional OpenAI-compatible AI fallback via `CLASSIFY_AI_URL` / `CLASSIFY_AI_KEY`) that blocks known DRM hosts and selects `ffmpeg`, `ytdlp`, `direct`, or `auto`. Created for smart URL routing.
- `download_stream.py`: Standalone HLS downloader using `ffmpeg` (primary) or `downloadm3u8` (fallback), reporting `STAGE` and `PROGRESS` lines on stderr and a JSON summary on stdout. Created as the core HLS job runner.
- `enqueue_job.py`: CLI bridge called by Next.js (`src/lib/queue.ts`) to push `download`, `all-video`, `extract`, or `requeue-pending` tasks onto Redis via Celery. Created when introducing the Redis/Celery worker queue.
- `extract_stream.py`: Page stream extractor supporting direct `.m3u8` URLs, static HTML scraping (`requests` + `BeautifulSoup`), and headless Chromium network/iframe inspection (`Playwright`). Created for the `/extract` feature.
- `probe_stream.py`: Fetches and parses HLS master playlists (`#EXT-X-STREAM-INF`) into sorted resolution/bitrate variants. Created for stream quality selection.
- `requirements.txt`: Python package dependencies installed in Docker (`Dockerfile`) and local Python environments (`celery[redis]>=5.7.0`, `redis>=8.2.1`, `requests>=2.34.2`, `beautifulsoup4>=4.15.0`, `lxml>=6.2.1`, `playwright>=1.66.0`, `yt-dlp[default,curl-cffi]>=2026.12.12`, `m3u8downloader>=0.11.3`). Created for Python environment provisioning and updated to pull latest `yt-dlp` extras (`yt-dlp-ejs`, `curl-cffi`, `mutagen`, `pycryptodomex`, `brotli`, `websockets`) and `m3u8downloader`.
- `stream_headers.py`: Shared browser `User-Agent`, CDN `Referer`/`Origin` inference rules, `ffmpeg` header flags, and HTTP error explanation helpers. Created to bypass CDN 403/412 hotlink checks.
- `worker-entrypoint.sh`: Docker entrypoint for `m3u8-worker` that waits for Redis, enables SQLite WAL mode, and launches the Celery prefork worker process. Created for the Docker worker service.
- `worker/`: Celery application package (`celery_app.py`, `db.py`, `paths.py`, `tasks.py`, `__init__.py`). See [`worker/docs.md`](worker/docs.md).
