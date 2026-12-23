#!/usr/bin/env python3
"""Probe an m3u8 URL for master playlist variants (resolutions).

Usage:
  python probe_stream.py --url "https://.../master.m3u8"
  python probe_stream.py --url "..." --referer "https://site.com/watch/1"
  # JSON on stdout
"""
from __future__ import annotations

import argparse
import json
import re
from typing import NoReturn
from urllib.parse import urljoin

import m3u8
import requests

from logger import format_duration, get_logger
from stream_headers import browser_headers, explain_http_error

_log = get_logger("PROBE")

TIMEOUT = 20


def die(msg: str, code: int = 1) -> NoReturn:
    explained = explain_http_error(msg)
    _log.error("Probe failed", err=explained)
    print(json.dumps({"error": explained}))
    raise SystemExit(code)


def fetch_text(url: str, referer: str | None = None) -> tuple[str, str]:
    elapsed = _log.timer()
    _log.info("Fetching HLS playlist", url=url, hasReferer=bool(referer))
    try:
        r = requests.get(
            url,
            timeout=TIMEOUT,
            headers=browser_headers(url, referer=referer),
            allow_redirects=True,
        )
        r.raise_for_status()
        if r.url != url:
            _log.debug("Playlist redirected", finalUrl=r.url, status=r.status_code)
        _log.debug(
            "Fetched playlist response",
            status=r.status_code,
            bytes=len(r.content),
            duration=format_duration(elapsed()),
        )
        # Resolve relative playlists against the final URL after CDN redirects.
        return r.url, r.content.decode("utf-8-sig", errors="replace")
    except requests.Timeout:
        die("Timed out probing stream (20s)")
    except requests.RequestException as e:
        die(f"Failed to fetch playlist: {e}")


def parse_variants(master_url: str, text: str) -> list[dict]:
    playlist = m3u8.loads(text)
    variants = []
    for index, entry in enumerate(playlist.playlists):
        info = entry.stream_info
        bandwidth = info.bandwidth or info.average_bandwidth
        resolution = "x".join(map(str, info.resolution)) if info.resolution else None
        label = [resolution] if resolution else []
        if bandwidth:
            label.append(
                f"{bandwidth / 1_000_000:.1f} Mbps"
                if bandwidth >= 1_000_000 else f"{bandwidth // 1000} kbps"
            )
        variants.append({
            "id": f"v{index}",
            "url": urljoin(master_url, entry.uri),
            "bandwidth": bandwidth,
            "resolution": resolution,
            "codecs": info.codecs,
            "label": " · ".join(label) or f"variant {index + 1}",
        })
    variants.sort(key=lambda v: v["bandwidth"] or 0, reverse=True)
    return variants


def probe(url: str, referer: str | None = None) -> dict:
    url = url.strip()
    if not re.match(r"^https?://", url, re.I):
        die("Only http(s) URLs are supported")

    resolved_url, text = fetch_text(url, referer=referer)
    warnings: list[str] = []

    if "#EXT-X-STREAM-INF" in text:
        try:
            variants = parse_variants(resolved_url, text)
        except (KeyError, ValueError, IndexError, TypeError):
            # FFmpeg may still be able to open a non-standard master playlist.
            variants = []
        if not variants:
            warnings.append("Master playlist found but no variants parsed.")
            _log.warn("Master playlist had no parseable variants", url=resolved_url)
            return {
                "url": url,
                "isMaster": True,
                "variants": [
                    {
                        "id": "default",
                        "url": url,
                        "bandwidth": None,
                        "resolution": None,
                        "codecs": None,
                        "label": "Default / auto",
                    }
                ],
                "warnings": warnings,
            }
        _log.ok("Parsed master HLS playlist", variants=len(variants), url=resolved_url)
        return {
            "url": url,
            "isMaster": True,
            "variants": variants,
            "warnings": warnings,
        }

    _log.ok("Detected single-variant HLS stream", url=resolved_url)
    return {
        "url": url,
        "isMaster": False,
        "variants": [
            {
                "id": "default",
                "url": url,
                "bandwidth": None,
                "resolution": None,
                "codecs": None,
                "label": "Single stream",
            }
        ],
        "warnings": warnings,
    }


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--url", required=True)
    p.add_argument("--referer", default="")
    args = p.parse_args()
    ref = (args.referer or "").strip() or None
    print(json.dumps(probe(args.url, referer=ref), ensure_ascii=False))


if __name__ == "__main__":
    main()
