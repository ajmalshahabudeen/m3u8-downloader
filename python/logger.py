"""Single centralized terminal logger for all Python scripts and Celery workers.

Every log line is written to stderr (flush=True) so stdout stays strictly reserved
for JSON IPC responses consumed by Next.js and Celery subprocess callers.

Format matches root logger.js:
  YYYY-MM-DD HH:MM:SS.mmm  LEVEL  [TAG]       message | key=value ...
"""
from __future__ import annotations

import json
import os
import re
import sys
import threading
import time
from datetime import datetime, timezone
from typing import Any

RESET = "\x1b[0m"
DIM = "\x1b[2m"
GRAY = "\x1b[90m"
BOLD = "\x1b[1m"
RED = "\x1b[31m"
GREEN = "\x1b[32m"
YELLOW = "\x1b[33m"
CYAN = "\x1b[36m"
TAG_WIDTH = 11

LEVELS: dict[str, tuple[str, int, str]] = {
    "debug": ("DEBUG", 10, "\x1b[90m"),
    "info": ("INFO ", 20, "\x1b[36m"),
    "ok": ("OK   ", 25, "\x1b[32m"),
    "stage": ("STAGE", 25, "\x1b[35m"),
    "prog": ("PROG ", 20, "\x1b[34m"),
    "warn": ("WARN ", 30, "\x1b[33m"),
    "error": ("ERROR", 40, "\x1b[1;31m"),
}

TAG_COLORS: dict[str, str] = {
    "ALL-VIDEO": "\x1b[92m",
    "CLASSIFY": "\x1b[94m",
    "DOWNLOAD": "\x1b[1;34m",
    "FFMPEG": "\x1b[32m",
    "M3U8DL": "\x1b[32m",
    "YTDLP": "\x1b[91m",
    "DIRECT": "\x1b[36m",
    "EXTRACT": "\x1b[95m",
    "BROWSER": "\x1b[95m",
    "PROBE": "\x1b[96m",
    "HEADERS": "\x1b[90m",
    "ENQUEUE": "\x1b[35m",
    "CELERY": "\x1b[35m",
    "WORKER": "\x1b[1;35m",
    "DB": "\x1b[94m",
    "PATHS": "\x1b[90m",
    "PLAYLIST": "\x1b[92m",
    "ERROR": "\x1b[1;31m",
}

FALLBACK_TAG_COLORS = (
    "\x1b[36m",
    "\x1b[32m",
    "\x1b[33m",
    "\x1b[34m",
    "\x1b[35m",
    "\x1b[96m",
    "\x1b[92m",
    "\x1b[95m",
)

ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")
FORMATTED_LOG_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\s+"
    r"(?:DEBUG|INFO|OK|STAGE|PROG|WARN|ERROR)\s+\[[A-Z0-9_-]+\]"
)
SENSITIVE_KEY_RE = re.compile(
    r"cookie|authorization|auth|token|password|passwd|secret|api[_-]?key",
    re.I,
)
SAFE_WORD_RE = re.compile(r"^[a-zA-Z0-9._:/+\-]+$")

_WRITE_LOCK = threading.Lock()


def colors_enabled() -> bool:
    no_color = os.environ.get("NO_COLOR")
    if no_color:
        return False
    log_color = (os.environ.get("LOG_COLOR") or "").strip().lower()
    if log_color in ("0", "false", "off", "never", "no"):
        return False
    if log_color in ("1", "true", "on", "always", "yes"):
        return True
    force_color = (os.environ.get("FORCE_COLOR") or "").strip().lower()
    if force_color in ("0", "false"):
        return False
    if force_color:
        return True
    if (os.environ.get("TERM") or "").lower() == "dumb":
        return False
    return True


def _min_level_rank() -> int:
    raw_level = (os.environ.get("LOG_LEVEL") or "info").strip().lower()
    if raw_level in ("debug", "trace"):
        return 10
    if raw_level == "info":
        return 20
    if raw_level in ("ok", "stage"):
        return 25
    if raw_level in ("warn", "warning"):
        return 30
    if raw_level == "error":
        return 40
    if raw_level in ("silent", "off", "none"):
        return 999
    return 20


def _paint(text: str, code: str, use_color: bool) -> str:
    return f"{code}{text}{RESET}" if use_color else text


def _timestamp() -> str:
    use_utc = (os.environ.get("LOG_TZ") or "local").strip().lower() == "utc"
    now = datetime.now(timezone.utc) if use_utc else datetime.now()
    ms = now.microsecond // 1000
    return f"{now.strftime('%Y-%m-%d %H:%M:%S')}.{ms:03d}"


def _tag_color(tag: str) -> str:
    if tag in TAG_COLORS:
        return TAG_COLORS[tag]
    h = 0
    for ch in tag:
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return FALLBACK_TAG_COLORS[h % len(FALLBACK_TAG_COLORS)]


def format_bytes(num_bytes: int | float | None) -> str:
    if num_bytes is None:
        return "?"
    try:
        n = float(num_bytes)
    except (TypeError, ValueError):
        return str(num_bytes)
    if n < 0:
        return str(num_bytes)
    if n < 1024:
        return f"{int(round(n))} B"
    if n < 1024 * 1024:
        return f"{n / 1024:.1f} KiB"
    if n < 1024 * 1024 * 1024:
        return f"{n / (1024 * 1024):.1f} MiB"
    return f"{n / (1024 * 1024 * 1024):.2f} GiB"


def format_duration(seconds: float | None) -> str:
    if seconds is None:
        return "?"
    try:
        s = float(seconds)
    except (TypeError, ValueError):
        return str(seconds)
    if s < 0:
        return str(seconds)
    if s < 1.0:
        return f"{int(round(s * 1000))}ms"
    if s < 60.0:
        return f"{s:.2f}s"
    total = int(round(s))
    mins, secs = divmod(total, 60)
    return f"{mins}m{secs:02d}s"


def truncate(value: Any, max_len: int = 180) -> str:
    text = re.sub(r"\s+", " ", str(value if value is not None else "")).strip()
    if len(text) <= max_len:
        return text
    return f"{text[: max_len - 1]}…"


def strip_ansi(text: str) -> str:
    return ANSI_RE.sub("", text or "")


def is_formatted_log_line(line: str) -> bool:
    return bool(FORMATTED_LOG_RE.match(strip_ansi(line or "")))


def _safe_write_stderr(text: str) -> None:
    try:
        sys.stderr.write(text)
        sys.stderr.flush()
    except (BrokenPipeError, OSError):
        pass


def raw(line: str) -> None:
    """Forward a pre-formatted child log line verbatim to stderr."""
    if not line:
        return
    clean = line.rstrip("\r\n")
    if not clean:
        return
    with _WRITE_LOCK:
        _safe_write_stderr(f"{clean}\n")


def forward_if_log_line(line: str) -> bool:
    """If line was already produced by logger.py/logger.js, emit it verbatim and return True."""
    if is_formatted_log_line(line):
        raw(line)
        return True
    return False


def _format_value(value: Any, key: str = "") -> str:
    if SENSITIVE_KEY_RE.search(key):
        if isinstance(value, bool) or isinstance(value, (int, float)):
            return str(value)
        if value is None or value == "":
            return str(value)
        if isinstance(value, str) and re.match(
            r"^(yes|no|present|none|saved|temp|missing)$", value, re.I
        ):
            return value
        return "[redacted]"
    if isinstance(value, BaseException):
        return json.dumps(truncate(str(value) or type(value).__name__, 260), ensure_ascii=False)
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    if value is None:
        return "null"
    if isinstance(value, str):
        limit = 140 if "url" in key.lower() else 200
        clean = truncate(value, limit)
        if clean and SAFE_WORD_RE.match(clean):
            return clean
        return json.dumps(clean, ensure_ascii=False)
    if isinstance(value, (list, tuple)):
        items = [_format_value(x) for x in list(value)[:8]]
        suffix = f",+{len(value) - 8}" if len(value) > 8 else ""
        return f"[{','.join(items)}{suffix}]"
    try:
        return truncate(json.dumps(value, ensure_ascii=False, default=str), 220)
    except Exception:
        return truncate(repr(value), 220)


def _format_meta(meta: dict[str, Any], use_color: bool) -> str:
    if not meta:
        return ""
    parts: list[str] = []
    for k, v in meta.items():
        if v is None and k not in ("error", "err"):
            continue
        formatted = _format_value(v, k)
        if formatted == "":
            continue
        key_str = _paint(f"{k}=", GRAY, use_color)
        val_str = _paint(formatted, RED, use_color) if k in ("err", "error") else formatted
        parts.append(f"{key_str}{val_str}")
    if not parts:
        return ""
    return f" {_paint('|', DIM, use_color)} {' '.join(parts)}"


def log(
    level: str,
    tag: str,
    message: str,
    *,
    err: BaseException | str | None = None,
    **meta: Any,
) -> None:
    lvl_key = level.lower()
    label, rank, lvl_color = LEVELS.get(lvl_key, LEVELS["info"])
    if rank < _min_level_rank():
        return

    use_color = colors_enabled()
    norm_tag = (tag or "PY").upper()
    padded_tag = f"[{norm_tag}]".ljust(TAG_WIDTH + 2)

    fields = dict(meta)
    if err is not None and "err" not in fields and "error" not in fields:
        fields["err"] = err

    ts = _paint(_timestamp(), GRAY, use_color)
    lvl = _paint(label, lvl_color, use_color)
    tg = _paint(padded_tag, _tag_color(norm_tag), use_color)
    msg = (
        _paint(message, RED, use_color)
        if lvl_key == "error"
        else _paint(message, YELLOW, use_color)
        if lvl_key == "warn"
        else message
    )
    line = f"{ts}  {lvl}  {tg}{msg}{_format_meta(fields, use_color)}\n"
    with _WRITE_LOCK:
        _safe_write_stderr(line)


class Logger:
    """Scoped logger bound to a single uppercase tag."""

    def __init__(self, tag: str) -> None:
        self.tag = (tag or "PY").upper()

    def debug(self, message: str, **meta: Any) -> None:
        log("debug", self.tag, message, **meta)

    def info(self, message: str, **meta: Any) -> None:
        log("info", self.tag, message, **meta)

    def ok(self, message: str, **meta: Any) -> None:
        log("ok", self.tag, message, **meta)

    def stage(self, message: str, **meta: Any) -> None:
        log("stage", self.tag, message, **meta)

    def prog(self, message: str, **meta: Any) -> None:
        log("prog", self.tag, message, **meta)

    def warn(
        self, message: str, *, err: BaseException | str | None = None, **meta: Any
    ) -> None:
        log("warn", self.tag, message, err=err, **meta)

    def error(
        self, message: str, *, err: BaseException | str | None = None, **meta: Any
    ) -> None:
        log("error", self.tag, message, err=err, **meta)

    def timer(self):
        start = time.monotonic()
        return lambda: time.monotonic() - start


def get_logger(tag: str) -> Logger:
    return Logger(tag)


class YtDlpLogger:
    """Adapter routing yt-dlp internal messages through python/logger.py."""

    def __init__(self, tag: str = "YTDLP") -> None:
        self._log = get_logger(tag)

    def debug(self, msg: str) -> None:
        clean = (msg or "").strip()
        if not clean:
            return
        # yt-dlp sends "[debug] ..." for verbose lines and plain lines for info.
        if clean.startswith("[debug] "):
            self._log.debug(clean[8:])
        elif clean.startswith("[download]"):
            # Progress hook handles download progress; keep raw lines at debug.
            self._log.debug(clean)
        else:
            self._log.info(clean)

    def info(self, msg: str) -> None:
        clean = (msg or "").strip()
        if clean:
            self._log.info(clean)

    def warning(self, msg: str) -> None:
        clean = (msg or "").strip()
        if clean:
            self._log.warn(clean)

    def error(self, msg: str) -> None:
        clean = (msg or "").strip()
        if clean:
            self._log.error(clean)


def make_ytdlp_logger(tag: str = "YTDLP") -> YtDlpLogger:
    return YtDlpLogger(tag)


def summarize_args(args: list[str]) -> str:
    """Format CLI args safely for logging (masking cookie paths/values)."""
    out: list[str] = []
    redact_next = False
    for arg in args:
        if redact_next:
            out.append("[present]" if arg else "")
            redact_next = False
            continue
        if arg in ("--cookies",):
            out.append(arg)
            redact_next = True
            continue
        out.append(truncate(arg, 120))
    return " ".join(out)
