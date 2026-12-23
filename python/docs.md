# `python/` Documentation

Python scripts and worker modules used by `m3u8-downloader` for URL classification, stream probing, Playwright extraction, HLS downloading, `yt-dlp` downloading, and Celery task execution.

## Files

- `logger.py`: Single centralized stdlib terminal logger (Python 3.11+ compatible) matching root `logger.js` formatting (`YYYY-MM-DD HH:MM:SS.mmm  LEVEL  [TAG]  message | key=value`), ANSI colors, byte/duration formatting, URL truncation, secret redaction, `yt-dlp` logger adapter (`make_ytdlp_logger`), and formatted child log pass-through (`forward_if_log_line`). Writes exclusively to stderr (`flush=True`) so stdout stays reserved for JSON IPC. Created to route all Python script and worker logs through one file.
- `all_video_download.py` uses yt-dlp with Node.js and the locally installed yt-dlp-ejs package for video and playlist analysis and downloads. It also supports FFmpeg, page extraction and direct HTTP streaming. Routes all action, fallback, and `yt-dlp` logs through `logger.py` and forwards child formatted log lines verbatim.
- `classify_media.py`: Deterministic rule-based media router (with optional OpenAI-compatible AI fallback via `CLASSIFY_AI_URL` / `CLASSIFY_AI_KEY`) that blocks known DRM hosts and selects `ffmpeg`, `ytdlp`, `direct`, or `auto`. Created for smart URL routing.
- `download_stream.py`: Standalone HLS downloader using `ffmpeg` (primary) or `downloadm3u8` (fallback), reporting `STAGE` and `PROGRESS` lines on stderr and a JSON summary on stdout. Created as the core HLS job runner.
- `enqueue_job.py`: CLI bridge called by Next.js (`src/lib/queue.ts`) to push `download`, `all-video`, `extract`, or `requeue-pending` tasks onto Redis via Celery. Created when introducing the Redis/Celery worker queue.
- `extract_stream.py`: Page stream extractor supporting direct `.m3u8` URLs, static HTML scraping (`requests` + `BeautifulSoup`), and headless Chromium network/iframe inspection (`Playwright`). Created for the `/extract` feature.
- `probe_stream.py` parses HLS playlists with `m3u8` and resolves variant URLs relative to the final response after redirects.
- `requirements.txt` pins the Python 3.11+ packages shared by the web and worker containers. Rebuild both services to apply changes.
- `stream_headers.py`: Shared browser `User-Agent`, CDN `Referer`/`Origin` inference rules, `ffmpeg` header flags, and HTTP error explanation helpers. Created to bypass CDN 403/412 hotlink checks.
- `worker-entrypoint.sh`: Docker entrypoint for `m3u8-worker` that waits for Redis, enables SQLite WAL mode, and launches the Celery prefork worker process. Created for the Docker worker service.
- `worker/`: Celery application package (`celery_app.py`, `db.py`, `paths.py`, `tasks.py`, `__init__.py`). See [`worker/docs.md`](worker/docs.md).
