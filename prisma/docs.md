# `prisma/` Documentation

Prisma 7 database configuration, SQLite schema, and migration history for `m3u8-downloader`.

## Files

- `schema.prisma`: Defines the `sqlite` datasource, `prisma-client` generator outputting to `../src/generated/prisma`, `DownloadStatus` enum, and `Download` model (tracking HLS and `all_video` jobs, `referer`, `format`, `resolution`, `stage`, `progress`, `engine`, `extractor`, `cookiePath`, `playlist`, and `ytdlpFormat`). Created during project initialization and extended across feature migrations.
- `migrations/`: Sequential SQL migrations (`20260725163320_init`, `20260725200000_add_format_stage_resolution`, `20260726120000_add_referer`, `20260726210000_all_video_fields`) plus `migration_lock.toml`. Created via Prisma Migrate.
- `dev.db`: Local SQLite development database file (gitignored).
