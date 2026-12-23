# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app

# Must be set BEFORE `playwright install` so browsers land in this path
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=0

# System deps: ffmpeg + python + Playwright Chromium OS libraries
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    python3-venv \
    ca-certificates \
    openssl \
    build-essential \
    python3-dev \
    wget \
    gnupg \
    libnss3 \
    libnspr4 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libxkbcommon0 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libasound2 \
    libpango-1.0-0 \
    libcairo2 \
    libatspi2.0-0 \
    libwayland-client0 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxext6 \
    libxshmfence1 \
    fonts-liberation \
    fonts-unifont \
  && rm -rf /var/lib/apt/lists/*

# Python tooling + Chromium into PLAYWRIGHT_BROWSERS_PATH
COPY python/requirements.txt /tmp/requirements.txt
RUN mkdir -p /ms-playwright \
  && pip3 install --break-system-packages --no-cache-dir --upgrade \
      -r /tmp/requirements.txt \
  && python3 -m pip check \
  && downloadm3u8 --version \
  && python3 -m playwright install --with-deps chromium \
  && chmod -R a+rx /ms-playwright \
  && rm -f /tmp/requirements.txt \
  && python3 -c "import yt_dlp, yt_dlp_ejs, curl_cffi, m3u8, importlib.metadata as m; print({p: m.version(p) for p in ('yt-dlp','yt-dlp-ejs','curl-cffi','m3u8','m3u8downloader','playwright')})" \
  && python3 -c "from playwright.sync_api import sync_playwright; p=sync_playwright().start(); b=p.chromium.launch(headless=True, args=['--no-sandbox','--disable-dev-shm-usage']); b.close(); p.stop(); print('playwright-chromium-ok')"

ENV NEXT_TELEMETRY_DISABLED=1 \
    DOWNLOADS_DIR=/app/downloads \
    DATABASE_URL=file:/app/data/prod.db \
    DOWNLOADM3U8_BIN=/usr/local/bin/downloadm3u8 \
    PYTHON_BIN=python3 \
    PYTHON_SCRIPTS_DIR=/app/python \
    MAX_CONCURRENT_DOWNLOADS=2 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    REDIS_URL=redis://redis:6379/0 \
    QUEUE_BACKEND=celery

# Install Bun after heavy OS/Python layers so BuildKit cache is preserved
COPY --from=oven/bun:1.5.0-slim /usr/local/bin/bun /usr/local/bin/bun
RUN ln -sf /usr/local/bin/bun /usr/local/bin/bunx && bun --version

FROM base AS deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG APP_URL=""
ARG NEXT_PUBLIC_BASE_PATH=""
ENV NODE_ENV=production \
    APP_URL=${APP_URL} \
    NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH} \
    NEXT_BUILD_CPUS=2 \
    RAYON_NUM_THREADS=2

RUN mkdir -p /app/data /app/downloads \
  && for d in $(find /app/node_modules -type d -name better-sqlite3 ! -path '*/@types/*'); do \
       if [ -f "$d/binding.gyp" ] && [ ! -d "$d/prebuilds" ]; then \
         echo "Installing native addon: $d"; \
         (cd "$d" && bun run install); \
       fi; \
       node -e "const DB=require(process.argv[1]); const db=new DB(':memory:'); if(db.prepare('SELECT 1 AS ok').get().ok!==1) process.exit(1); db.close(); console.log('better-sqlite3-ok:', process.argv[1])" "$d"; \
     done \
  && bunx --no-install prisma generate \
  && bun run build

FROM base AS runner
WORKDIR /app

ARG APP_URL=""
ARG NEXT_PUBLIC_BASE_PATH=""
ENV NODE_ENV=production \
    PORT=38478 \
    HOSTNAME=0.0.0.0 \
    APP_URL=${APP_URL} \
    NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH} \
    PYTHON_BIN=python3 \
    PYTHON_SCRIPTS_DIR=/app/python \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

RUN mkdir -p /app/data /app/downloads \
  && chmod 777 /app/data /app/downloads

COPY --from=builder /app/public ./public
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/bun.lock ./bun.lock
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/base-path.js /app/logger.js /app/server.mjs ./
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/src/generated ./src/generated
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/python ./python
COPY --from=builder /app/docker-entrypoint.sh ./docker-entrypoint.sh

RUN chmod +x /app/docker-entrypoint.sh \
  && chmod +x /app/python/*.py /app/python/worker-entrypoint.sh 2>/dev/null || true \
  && chmod +x /app/python/worker/*.py 2>/dev/null || true

EXPOSE 38478
VOLUME ["/app/data", "/app/downloads"]

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["bun", "run", "start"]
