import { createServer } from "node:http";
import Database from "better-sqlite3";
import path from "node:path";
import next from "next";
import { WebSocket, WebSocketServer } from "ws";
import { resolveBasePath } from "./base-path.js";
import { createLogger, formatBytes, formatDuration } from "./logger.js";

const serverLog = createLogger("SERVER");
const httpLog = createLogger("HTTP");
const wsLog = createLogger("WS");

const dev = process.argv.includes("--dev");
process.env.NODE_ENV = dev ? "development" : "production";
const port = Number(process.env.PORT || 3000);
const basePath = resolveBasePath() ?? "";
const dbPath = path.resolve((process.env.DATABASE_URL || "file:./prisma/dev.db").replace(/^file:/, ""));

const STATIC_ASSET_RE = /\/_next\/static\/|\/_next\/image|\/favicon\.ico$|\/pwa-icon\//;

serverLog.info("Preparing Next.js server", {
  mode: dev ? "dev" : "production",
  port,
  basePath: basePath || "/",
  queueBackend: process.env.QUEUE_BACKEND || "celery",
  logLevel: process.env.LOG_LEVEL || "info",
});

const app = next({ dev, port });
await app.prepare();
const nextHandler = app.getRequestHandler();

const server = createServer((req, res) => {
  const stopTimer = httpLog.timer();
  const method = req.method || "GET";
  const rawUrl = req.url || "/";
  const pathname = rawUrl.split("?")[0] || "/";
  const isInternalPoll = req.headers["x-internal-poll"] === "1";
  const isHealth = pathname === `${basePath}/api/health` || pathname === "/api/health";
  const isStatic = STATIC_ASSET_RE.test(pathname);
  const isFileStream = /\/api\/downloads\/[^/]+\/file$/.test(pathname);

  let logged = false;
  const record = (aborted) => {
    if (logged) return;
    logged = true;
    const elapsed = stopTimer();
    const status = res.statusCode || 200;
    const range = req.headers.range;
    const meta = {};
    if (aborted) meta.aborted = true;
    if (range) meta.range = range;
    if (isInternalPoll) meta.internal = true;

    if (aborted && !isStatic) {
      httpLog.warn(`${method.padEnd(6, " ")} ${pathname} aborted (${formatDuration(elapsed)})`, meta);
      return;
    }
    // Keep health checks, internal WS queue polls, static assets, and mid-file
    // chunks calm while logging every real action at info/warn/error.
    const quiet =
      isInternalPoll ||
      (isHealth && status < 400) ||
      (isStatic && status < 400) ||
      (isFileStream && status === 206 && typeof range === "string" && !range.startsWith("bytes=0-"));
    const level =
      status >= 500
        ? "error"
        : status >= 400
          ? "warn"
          : quiet
            ? "debug"
            : "info";
    httpLog.http(level, method, pathname, status, elapsed, Object.keys(meta).length ? meta : undefined);
  };

  res.once("finish", () => record(false));
  res.once("close", () => {
    if (!res.writableEnded) record(true);
  });

  nextHandler(req, res);
});

// Keep upgrades outside /api/downloads/[id], which Next also tries to route.
const endpoint = basePath + "/api/live-downloads";
const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
const appOrigin = appUrl && URL.canParse(appUrl) ? new URL(appUrl).origin : null;
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });

// Next handles its own development upgrades (including hot reload).
server.on("upgrade", (request, socket, head) => {
  const pathOnly = request.url?.split("?")[0];
  if (pathOnly !== endpoint) return;
  const { origin, host } = request.headers;
  if (!origin || ![appOrigin, "https://" + host, "http://" + host].includes(origin)) {
    wsLog.warn("Rejected WebSocket upgrade (forbidden origin)", {
      path: pathOnly,
      origin: origin || "missing",
      host: host || "missing",
    });
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    return;
  }
  sockets.handleUpgrade(request, socket, head, (client) => {
    sockets.emit("connection", client, request);
  });
});

// One read-only connection detects commits from both Prisma and Celery, even
// when the OS does not emit filesystem events for writes to an open WAL.
let db;
let timer;
let version;
let reading = false;
let previous;

async function refresh() {
  if (reading || !sockets.clients.size) return;
  reading = true;
  const stopTimer = wsLog.timer();
  try {
    db ??= new Database(dbPath, { readonly: true, timeout: 100 });
    const current = db.pragma("data_version", { simple: true });
    let snapshot = previous;
    let fetched = false;
    if (current !== version || !snapshot) {
      const response = await fetch(`http://127.0.0.1:${port}${basePath}/api/downloads`, {
        signal: AbortSignal.timeout(15000),
        headers: { "x-internal-poll": "1" },
      });
      if (!response.ok) throw new Error(`Queue returned ${response.status}`);
      snapshot = await response.text();
      if (!db) return;
      version = current;
      fetched = true;
    }
    let delivered = 0;
    for (const client of sockets.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (client.initialized && snapshot === previous) continue;
      if (client.bufferedAmount > 1024 * 1024) {
        wsLog.warn("Terminating slow WebSocket client", {
          buffered: formatBytes(client.bufferedAmount),
        });
        client.terminate();
        continue;
      }
      client.send(snapshot);
      client.initialized = true;
      delivered += 1;
    }
    if (fetched || delivered > 0) {
      wsLog.debug("Broadcasted download queue snapshot", {
        dbVersion: current,
        size: formatBytes(Buffer.byteLength(snapshot)),
        sent: delivered,
        clients: sockets.clients.size,
        duration: formatDuration(stopTimer()),
      });
    }
    previous = snapshot;
  } catch (error) {
    wsLog.error("Could not refresh download queue", { clients: sockets.clients.size }, error);
    for (const client of sockets.clients) client.close(1011, "Queue unavailable");
  } finally {
    reading = false;
  }
}

sockets.on("connection", (client, request) => {
  client.alive = true;
  wsLog.info("Client connected to live queue", {
    clients: sockets.clients.size,
    origin: request?.headers?.origin || "unknown",
  });
  client.on("pong", () => {
    client.alive = true;
  });
  client.on("error", (err) => {
    wsLog.warn("WebSocket client error; terminating", undefined, err);
    client.terminate();
  });
  client.on("close", (code) => {
    wsLog.info("Client disconnected from live queue", {
      code,
      clients: sockets.clients.size,
    });
    if (sockets.clients.size) return;
    clearInterval(timer);
    timer = undefined;
    db?.close();
    db = undefined;
    previous = undefined;
    version = undefined;
    wsLog.debug("Stopped queue watcher (no connected clients)");
  });
  timer ??= setInterval(refresh, 300);
  void refresh();
});

// Drop half-open connections.
setInterval(() => {
  for (const client of sockets.clients) {
    if (!client.alive) {
      wsLog.warn("Dropping unresponsive WebSocket client (missed pong)", {
        clients: sockets.clients.size,
      });
      client.terminate();
    } else {
      client.alive = false;
      client.ping();
    }
  }
}, 25000).unref();

process.on("uncaughtException", (err) => {
  serverLog.error("Uncaught exception", undefined, err);
});

process.on("unhandledRejection", (reason) => {
  serverLog.error("Unhandled promise rejection", undefined, reason);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    serverLog.warn(`Received ${signal} — shutting down server`);
    db?.close();
    server.close(() => {
      serverLog.info("HTTP server closed");
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  });
}

server.listen(port, () => {
  serverLog.ok(`Listening on port ${port}${basePath}`, {
    env: process.env.NODE_ENV,
    db: dbPath,
    wsEndpoint: endpoint,
  });
});
