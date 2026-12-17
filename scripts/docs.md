# `scripts/` Documentation

Utility and verification scripts run outside the main Next.js runtime.

## Files

- `test-extract.mts`: TypeScript smoke-test script (executed via tsx/bun) that tests `python/extract_stream.py` against a live sample `.m3u8` URL and a local temporary HTTP server serving mock HTML containing a `.m3u8` script variable. Created for local verification of stream extraction.
