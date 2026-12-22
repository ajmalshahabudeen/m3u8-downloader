import { createServer } from "node:http";
import Database from "better-sqlite3";
import path from "node:path";
import next from "next";
import { WebSocket, WebSocketServer } from "ws";
import { resolveBasePath } from "./base-path.js";

const dev = process.argv.includes("--dev");
process.env.NODE_ENV = dev ? "development" : "production";
const port = Number(process.env.PORT || 3000);
const app = next({ dev, port });
await app.prepare();
const server = createServer(app.getRequestHandler());
const basePath = resolveBasePath() ?? "";
// Keep upgrades outside /api/downloads/[id], which Next also tries to route.
const endpoint = basePath + "/api/live-downloads";
const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
const appOrigin = appUrl && URL.canParse(appUrl) ? new URL(appUrl).origin : null;
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });

// Next handles its own development upgrades (including hot reload).
server.on("upgrade", (request, socket, head) => {
  if (request.url?.split("?")[0] !== endpoint) return;
  const { origin, host } = request.headers;
  if (!origin || ![appOrigin, "https://" + host, "http://" + host].includes(origin)) {
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    return;
  }
  sockets.handleUpgrade(request, socket, head, (client) => {
    sockets.emit("connection", client);
  });
});

// One read-only connection detects commits from both Prisma and Celery, even
// when the OS does not emit filesystem events for writes to an open WAL.
const dbPath = path.resolve((process.env.DATABASE_URL || "file:./prisma/dev.db").replace(/^file:/, ""));
let db;
let timer;
let version;
let reading = false;
let previous;

async function refresh() {
  if (reading || !sockets.clients.size) return;
  reading = true;
  try {
    db ??= new Database(dbPath, { readonly: true, timeout: 100 });
    const current = db.pragma("data_version", { simple: true });
    let snapshot = previous;
    if (current !== version || !snapshot) {
      const response = await fetch(`http://127.0.0.1:${port}${basePath}/api/downloads`, {
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`Queue returned ${response.status}`);
      snapshot = await response.text();
      if (!db) return;
      version = current;
    }
    for (const client of sockets.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (client.initialized && snapshot === previous) continue;
      if (client.bufferedAmount > 1024 * 1024) {
        client.terminate();
        continue;
      }
      client.send(snapshot);
      client.initialized = true;
    }
    previous = snapshot;
  } catch (error) {
    console.error("Could not refresh download queue", error);
    for (const client of sockets.clients) client.close(1011, "Queue unavailable");
  } finally {
    reading = false;
  }
}

sockets.on("connection", (client) => {
  client.alive = true;
  client.on("pong", () => { client.alive = true; });
  client.on("error", () => client.terminate());
  client.on("close", () => {
    if (sockets.clients.size) return;
    clearInterval(timer);
    timer = undefined;
    db?.close();
    db = undefined;
    previous = undefined;
    version = undefined;
  });
  timer ??= setInterval(refresh, 300);
  void refresh();
});

// Drop half-open connections.
setInterval(() => {
  for (const client of sockets.clients) {
    if (!client.alive) client.terminate();
    else {
      client.alive = false;
      client.ping();
    }
  }
}, 25000).unref();

server.listen(port, () => console.log(`Listening on port ${port}${basePath}`));
