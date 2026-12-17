# `python/worker/` Documentation

Celery worker package providing process-isolated background execution for HLS, all-video, and extraction jobs.

## Files

- `__init__.py`: Marks `worker` as a Python package. Created with the Celery worker setup.
- `celery_app.py`: Configures the Celery instance (`m3u8_downloader`) with Redis broker/backend, JSON serialization, `task_acks_late=True`, `task_reject_on_worker_lost=True`, time limits, and queue routing (`downloads`, `extracts`). Created for Celery initialization.
- `db.py`: Direct SQLite (`PRAGMA journal_mode=WAL`) helpers for claiming `PENDING` rows, updating job `stage`/`progress`/`status`, and listing stale pending IDs in the Prisma `Download` table. Created for worker-side persistence.
- `paths.py`: Output filename sanitization and collision-safe path generation mirroring `src/lib/paths.ts`. Created to keep downloaded filenames consistent with the Next.js app.
- `tasks.py`: Celery task definitions (`run_download`, `run_all_video`, `run_extract`, `requeue_stale_pending`) that spawn isolated Python subprocesses (`download_stream.py`, `all_video_download.py`, `extract_stream.py`) and stream stderr progress into SQLite. Created for concurrent job execution.
