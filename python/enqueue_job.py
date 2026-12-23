#!/usr/bin/env python3
"""Enqueue jobs onto Redis/Celery from the Next.js API or CLI.

Usage:
  python enqueue_job.py --type download --id <cuid>
  python enqueue_job.py --type all-video --id <cuid>
  python enqueue_job.py --type download --id a --id b
  python enqueue_job.py --type extract --url https://...
  python enqueue_job.py --type requeue-pending
"""
from __future__ import annotations

import argparse
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from logger import format_duration, get_logger  # noqa: E402

_log = get_logger("ENQUEUE")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument(
        "--type",
        required=True,
        choices=("download", "all-video", "extract", "requeue-pending"),
    )
    p.add_argument("--id", action="append", default=[], dest="ids")
    p.add_argument("--url", default="")
    p.add_argument("--deep", action="store_true", default=True)
    p.add_argument("--no-deep", action="store_true")
    args = p.parse_args()

    from worker.celery_app import app

    deep = False if args.no_deep else True
    elapsed = _log.timer()

    try:
        conn = app.connection()
        conn.ensure_connection(max_retries=3)
        conn.release()
        _log.debug("Connected to Redis/Celery broker", type=args.type)
    except Exception as e:  # noqa: BLE001
        _log.error("Redis/broker unavailable", type=args.type, err=e)
        print(json.dumps({"ok": False, "error": f"Redis/broker unavailable: {e}"}))
        raise SystemExit(2)

    if args.type in ("download", "all-video"):
        if not args.ids:
            _log.warn("Enqueue called without --id", type=args.type)
            print(json.dumps({"ok": False, "error": "Provide at least one --id"}))
            raise SystemExit(1)
        task_name = (
            "worker.tasks.run_all_video"
            if args.type == "all-video"
            else "worker.tasks.run_download"
        )
        task_ids = []
        for did in args.ids:
            async_result = app.send_task(task_name, args=[did], queue="downloads")
            task_ids.append({"downloadId": did, "taskId": async_result.id, "task": task_name})
            _log.ok(
                "Task dispatched to Celery",
                type=args.type,
                task=task_name,
                id=did,
                taskId=async_result.id[:8],
                queue="downloads",
            )
        _log.debug("Enqueue batch finished", count=len(task_ids), duration=format_duration(elapsed()))
        print(json.dumps({"ok": True, "type": args.type, "tasks": task_ids}))
        return

    if args.type == "extract":
        if not args.url.strip():
            _log.warn("Extract enqueue called without --url")
            print(json.dumps({"ok": False, "error": "--url required"}))
            raise SystemExit(1)
        async_result = app.send_task(
            "worker.tasks.run_extract",
            args=[args.url.strip(), deep],
            queue="extracts",
        )
        _log.ok(
            "Extract task dispatched to Celery",
            url=args.url.strip(),
            deep=deep,
            taskId=async_result.id[:8],
            queue="extracts",
        )
        print(json.dumps({"ok": True, "type": "extract", "taskId": async_result.id}))
        return

    if args.type == "requeue-pending":
        async_result = app.send_task(
            "worker.tasks.requeue_stale_pending",
            queue="downloads",
        )
        _log.ok(
            "Requeue-pending task dispatched",
            taskId=async_result.id[:8],
            queue="downloads",
        )
        print(json.dumps({"ok": True, "type": "requeue-pending", "taskId": async_result.id}))
        return


if __name__ == "__main__":
    main()
