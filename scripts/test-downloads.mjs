// Run after npm run build. All records and files live in a fresh temporary directory.
import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import WebSocket from "ws";

test("live worker changes and browser file transfers", { timeout: 90000 }, async (t) => {
  const { basePath } = JSON.parse(readFileSync(".next/routes-manifest.json", "utf8"));
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  const origin = "http://127.0.0.1:" + port;
  const api = origin + basePath + "/api/downloads";
  const dir = mkdtempSync(join(tmpdir(), "download-test-"));
  const path = join(dir, "test.db");
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  for (const migration of readdirSync("prisma/migrations", { withFileTypes: true })) {
    if (migration.isDirectory()) {
      db.exec(readFileSync(join("prisma/migrations", migration.name, "migration.sql"), "utf8"));
    }
  }
  const server = spawn(process.execPath, ["server.mjs"], {
    env: {
      ...process.env,
      DATABASE_URL: "file:" + path,
      DOWNLOADS_DIR: dir,
      QUEUE_BACKEND: "inline",
      MAX_CONCURRENT_DOWNLOADS: "0", // Test retry state without contacting a source.
      NEXT_PUBLIC_BASE_PATH: basePath || "/",
      PORT: String(port),
    },
    stdio: ["ignore", "pipe", "inherit"],
    windowsHide: true,
  });
  let socket;
  t.after(async () => {
    socket?.terminate();
    if (server.exitCode === null && !server.signalCode) {
      const exit = once(server, "exit");
      server.kill();
      await exit;
    }
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  for await (const data of server.stdout) {
    if (data.toString().includes("Listening on port")) break;
  }
  const connect = () => new WebSocket(origin.replace("http:", "ws:") + basePath + "/api/live-downloads", { origin });
  const snapshot = async (step) => {
    t.diagnostic("Waiting for " + step);
    const [message] = await once(socket, "message", { signal: AbortSignal.timeout(15000) });
    return JSON.parse(message).downloads;
  };
  socket = connect();
  assert.deepEqual(await snapshot("initial queue"), []);

  const file = api + "/sample/file";
  const name = "旅行 – café 100% (1) 🎬.mp4";
  const bytes = Buffer.alloc(256 * 1024, "0123456789abcdef");
  const output = join(dir, name);
  writeFileSync(output, bytes);
  db.prepare(`INSERT INTO Download (id,title,url,status,progress,updatedAt)
    VALUES ('sample','Test','https://example.org','DOWNLOADING',42,?)`).run(new Date().toISOString());
  assert.equal((await snapshot("worker progress"))[0].progress, 42);
  assert.equal((await fetch(file, { method: "HEAD" })).status, 409);

  db.prepare(`UPDATE Download SET status='COMPLETED',progress=100,fileName=?,filePath=?,fileSize=?`)
    .run(name, output, bytes.length);
  assert.equal((await snapshot("worker completion"))[0].status, "COMPLETED");
  const head = await fetch(file, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), String(bytes.length));
  const header = head.headers.get("content-disposition");
  assert.match(header, /^attachment; filename="[ -~]+"; filename\*=UTF-8''/);
  assert.equal(decodeURIComponent(header.split("UTF-8''")[1]), name);
  const full = await fetch(file);
  assert.equal(full.status, 200);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);

  for (const [range, start, end] of [
    ["bytes=13-27", 13, 27],
    ["bytes=65536-", 65536, bytes.length - 1],
    ["bytes=-15", bytes.length - 15, bytes.length - 1],
  ]) {
    const part = await fetch(file, { headers: { range } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), `bytes ${start}-${end}/${bytes.length}`);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(start, end + 1));
  }
  assert.equal((await fetch(file, { headers: { range: "bytes=999999-" } })).status, 416);
  const retry = () => fetch(api + "/sample", {
    method: "PATCH",
    body: JSON.stringify({ action: "retry" }),
  });
  assert.equal((await retry()).status, 400);
  rmSync(output);
  assert.equal((await fetch(file, { method: "HEAD" })).status, 410);
  assert.equal((await fetch(file)).status, 410);
  socket.terminate();
  socket = connect();
  assert.equal((await snapshot("reconnect"))[0].fileName, name);
  const queue = await (await fetch(api)).json();
  assert.equal(queue.downloads[0].fileMissing, true);
  assert.equal((await retry()).status, 200);
  assert.equal((await snapshot("missing file retry"))[0].status, "PENDING");
  const other = join(dir, "Test (1).mp4");
  writeFileSync(other, bytes);
  assert.equal((await fetch(api + "/sample", { method: "DELETE" })).status, 200);
  assert.deepEqual(readFileSync(other), bytes);
  assert.deepEqual(await snapshot("removed download"), []);
  assert.equal((await fetch(file)).status, 404);
});
