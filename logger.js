// Single centralized server logger for Next.js (API routes, server libs) and server.mjs.
// Pure CommonJS with JSDoc types so both Node ESM (server.mjs) and Turbopack/TypeScript
// share one implementation with zero duplication (same pattern as base-path.js).

const LEVELS = /** @type {const} */ ({
  debug: { label: "DEBUG", rank: 10, color: "\x1b[90m", stream: "stdout" },
  info: { label: "INFO ", rank: 20, color: "\x1b[36m", stream: "stdout" },
  ok: { label: "OK   ", rank: 25, color: "\x1b[32m", stream: "stdout" },
  stage: { label: "STAGE", rank: 25, color: "\x1b[35m", stream: "stdout" },
  prog: { label: "PROG ", rank: 20, color: "\x1b[34m", stream: "stdout" },
  warn: { label: "WARN ", rank: 30, color: "\x1b[33m", stream: "stderr" },
  error: { label: "ERROR", rank: 40, color: "\x1b[1;31m", stream: "stderr" },
});

const RESET = "\x1b[0m";
const DIM = "\x1b[2m";
const GRAY = "\x1b[90m";
const BOLD = "\x1b[1m";
const RED = "\x1b[31m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const TAG_WIDTH = 11;

const TAG_COLORS = {
  SERVER: "\x1b[1;36m",
  HTTP: "\x1b[36m",
  WS: "\x1b[96m",
  API: "\x1b[34m",
  DB: "\x1b[94m",
  QUEUE: "\x1b[35m",
  INLINE: "\x1b[95m",
  PYTHON: "\x1b[33m",
  FILE: "\x1b[32m",
  CLEANUP: "\x1b[93m",
  EXTRACT: "\x1b[95m",
  PROBE: "\x1b[96m",
  "ALL-VIDEO": "\x1b[92m",
  PLAYLIST: "\x1b[92m",
  COOKIES: "\x1b[33m",
  HEALTH: "\x1b[90m",
  ICON: "\x1b[90m",
  WORKER: "\x1b[1;35m",
  DOWNLOAD: "\x1b[1;34m",
  CLASSIFY: "\x1b[94m",
  CELERY: "\x1b[35m",
  ENQUEUE: "\x1b[35m",
  YTDLP: "\x1b[91m",
  FFMPEG: "\x1b[32m",
  M3U8DL: "\x1b[32m",
  DIRECT: "\x1b[36m",
  BROWSER: "\x1b[95m",
  HEADERS: "\x1b[90m",
  PATHS: "\x1b[90m",
  ERROR: "\x1b[1;31m",
};

const FALLBACK_TAG_COLORS = [
  "\x1b[36m",
  "\x1b[32m",
  "\x1b[33m",
  "\x1b[34m",
  "\x1b[35m",
  "\x1b[96m",
  "\x1b[92m",
  "\x1b[95m",
];

const ANSI_RE = /\x1b\[[0-9;]*m/g;
const FORMATTED_LOG_RE =
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\s+(?:DEBUG|INFO|OK|STAGE|PROG|WARN|ERROR)\s+\[[A-Z0-9_-]+\]/;
const SENSITIVE_KEY_RE =
  /cookie|authorization|auth|token|password|passwd|secret|api[_-]?key/i;

const PIPE_GUARD = Symbol.for("m3u8.logger.pipeGuard");

/**
 * Guard stdout/stderr against EPIPE when a pipe consumer disconnects early.
 * @param {NodeJS.WriteStream} stream
 */
function ensurePipeGuard(stream) {
  if (!stream || stream[PIPE_GUARD]) return;
  stream[PIPE_GUARD] = true;
  stream.on("error", (err) => {
    if (err && (err.code === "EPIPE" || err.code === "ERR_STREAM_DESTROYED")) {
      return;
    }
  });
}

/**
 * @param {NodeJS.WriteStream} stream
 * @param {string} text
 */
function safeWrite(stream, text) {
  if (!stream || stream.destroyed || stream.writable === false) return;
  ensurePipeGuard(stream);
  try {
    stream.write(text);
  } catch (err) {
    const code = err && typeof err === "object" ? err.code : undefined;
    if (code === "EPIPE" || code === "ERR_STREAM_DESTROYED") return;
    throw err;
  }
}

/** @typedef {"debug" | "info" | "ok" | "stage" | "prog" | "warn" | "error"} LogLevel */
/** @typedef {Record<string, unknown>} LogMeta */

/** @returns {boolean} */
function colorsEnabled() {
  const noColor = process.env.NO_COLOR;
  if (noColor !== undefined && noColor !== "") return false;
  const logColor = (process.env.LOG_COLOR || "").trim().toLowerCase();
  if (["0", "false", "off", "never", "no"].includes(logColor)) return false;
  if (["1", "true", "on", "always", "yes"].includes(logColor)) return true;
  const forceColor = (process.env.FORCE_COLOR || "").trim().toLowerCase();
  if (forceColor === "0" || forceColor === "false") return false;
  if (forceColor !== "") return true;
  if ((process.env.TERM || "").toLowerCase() === "dumb") return false;
  return true;
}

/** @returns {number} */
function minLevelRank() {
  const raw = (process.env.LOG_LEVEL || "info").trim().toLowerCase();
  if (raw === "debug" || raw === "trace") return LEVELS.debug.rank;
  if (raw === "info") return LEVELS.info.rank;
  if (raw === "ok" || raw === "stage") return LEVELS.ok.rank;
  if (raw === "warn" || raw === "warning") return LEVELS.warn.rank;
  if (raw === "error") return LEVELS.error.rank;
  if (raw === "silent" || raw === "off" || raw === "none") return 999;
  return LEVELS.info.rank;
}

/**
 * @param {string} s
 * @param {string} code
 * @param {boolean} useColor
 * @returns {string}
 */
function paint(s, code, useColor) {
  return useColor ? `${code}${s}${RESET}` : s;
}

/**
 * @param {Date} [date]
 * @returns {string}
 */
function formatTimestamp(date = new Date()) {
  const useUtc = (process.env.LOG_TZ || "local").trim().toLowerCase() === "utc";
  const pad = (/** @type {number} */ n, w = 2) => String(n).padStart(w, "0");
  const y = useUtc ? date.getUTCFullYear() : date.getFullYear();
  const m = useUtc ? date.getUTCMonth() + 1 : date.getMonth() + 1;
  const d = useUtc ? date.getUTCDate() : date.getDate();
  const hh = useUtc ? date.getUTCHours() : date.getHours();
  const mm = useUtc ? date.getUTCMinutes() : date.getMinutes();
  const ss = useUtc ? date.getUTCSeconds() : date.getSeconds();
  const ms = useUtc ? date.getUTCMilliseconds() : date.getMilliseconds();
  return `${y}-${pad(m)}-${pad(d)} ${pad(hh)}:${pad(mm)}:${pad(ss)}.${pad(ms, 3)}`;
}

/**
 * @param {string} tag
 * @returns {string}
 */
function tagColor(tag) {
  const known = TAG_COLORS[/** @type {keyof typeof TAG_COLORS} */ (tag)];
  if (known) return known;
  let hash = 0;
  for (let i = 0; i < tag.length; i += 1) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TAG_COLORS[hash % FALLBACK_TAG_COLORS.length] || CYAN;
}

/**
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return String(bytes);
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}

/**
 * @param {number} ms
 * @returns {string}
 */
function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return String(ms);
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`;
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m${String(secs).padStart(2, "0")}s`;
}

/**
 * @param {unknown} value
 * @param {number} [maxLen]
 * @returns {string}
 */
function truncate(value, maxLen = 180) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

/**
 * @param {unknown} value
 * @param {string} [key]
 * @returns {string}
 */
function formatValue(value, key = "") {
  if (SENSITIVE_KEY_RE.test(key)) {
    if (value === undefined || value === null || value === "" || value === false) {
      return String(value);
    }
    if (typeof value === "boolean") return String(value);
    if (typeof value === "number") return String(value);
    if (typeof value === "string" && /^(yes|no|present|none|saved|temp|missing)$/i.test(value)) {
      return value;
    }
    return "[redacted]";
  }
  if (value instanceof Error) {
    return JSON.stringify(truncate(value.message || value.name, 260));
  }
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  if (value === null) return "null";
  if (value === undefined) return "";
  if (typeof value === "string") {
    const clean = truncate(value, key.toLowerCase().includes("url") ? 140 : 200);
    if (/^[a-zA-Z0-9._:/+-]+$/.test(clean) && clean.length > 0) return clean;
    return JSON.stringify(clean);
  }
  if (Array.isArray(value)) {
    const items = value.slice(0, 8).map((item) => formatValue(item));
    const suffix = value.length > 8 ? `,+${value.length - 8}` : "";
    return `[${items.join(",")}${suffix}]`;
  }
  try {
    return truncate(JSON.stringify(value), 220);
  } catch {
    return "[unserializable]";
  }
}

/**
 * @param {LogMeta | undefined} meta
 * @param {boolean} useColor
 * @returns {string}
 */
function formatMeta(meta, useColor) {
  if (!meta) return "";
  const parts = [];
  for (const [key, value] of Object.entries(meta)) {
    if (value === undefined) continue;
    const formatted = formatValue(value, key);
    if (formatted === "") continue;
    const k = paint(`${key}=`, GRAY, useColor);
    const v =
      key === "err" || key === "error"
        ? paint(formatted, RED, useColor)
        : formatted;
    parts.push(`${k}${v}`);
  }
  if (!parts.length) return "";
  return ` ${paint("|", DIM, useColor)} ${parts.join(" ")}`;
}

/**
 * @param {number} status
 * @param {boolean} useColor
 * @returns {string}
 */
function colorStatus(status, useColor) {
  if (status >= 500) return paint(String(status), `${BOLD}${RED}`, useColor);
  if (status >= 400) return paint(String(status), YELLOW, useColor);
  if (status >= 300) return paint(String(status), CYAN, useColor);
  if (status >= 200) return paint(String(status), GREEN, useColor);
  return String(status);
}

/**
 * Detect whether a line was already formatted by logger.js or python/logger.py.
 * @param {string} line
 * @returns {boolean}
 */
function isFormattedLogLine(line) {
  const plain = String(line || "").replace(ANSI_RE, "");
  return FORMATTED_LOG_RE.test(plain);
}

/**
 * Strip ANSI escape codes (useful for clean error payloads).
 * @param {string} text
 * @returns {string}
 */
function stripAnsi(text) {
  return String(text || "").replace(ANSI_RE, "");
}

/**
 * Write a pre-formatted line (such as a Python child log line) verbatim.
 * @param {string} line
 * @param {"stdout" | "stderr"} [stream]
 */
function raw(line, stream = "stdout") {
  if (!line) return;
  const plain = stripAnsi(line);
  const target =
    stream === "stderr" || /\s+(?:WARN|ERROR)\s+\[/.test(plain)
      ? process.stderr
      : process.stdout;
  safeWrite(target, `${line.replace(/\r?\n$/, "")}\n`);
}

/**
 * Emit a single structured, human-readable colored log line to the terminal.
 * @param {LogLevel} level
 * @param {string} tag
 * @param {string} message
 * @param {LogMeta} [meta]
 * @param {unknown} [err]
 */
function writeLog(level, tag, message, meta, err) {
  const spec = LEVELS[level] || LEVELS.info;
  if (spec.rank < minLevelRank()) return;

  const useColor = colorsEnabled();
  const normalizedTag = String(tag || "APP").toUpperCase();
  const paddedTag = `[${normalizedTag}]`.padEnd(TAG_WIDTH + 2, " ");

  /** @type {LogMeta | undefined} */
  let mergedMeta = meta ? { ...meta } : undefined;
  let stack = "";
  if (err !== undefined && err !== null) {
    mergedMeta = mergedMeta || {};
    if (err instanceof Error) {
      if (mergedMeta.err === undefined && mergedMeta.error === undefined) {
        mergedMeta.err = err.message || err.name;
      }
      if (level === "error" && err.stack) {
        const lines = err.stack.split(/\r?\n/).slice(1, 6);
        if (lines.length) {
          stack = `\n${paint(lines.map((l) => `    ${l.trim()}`).join("\n"), GRAY, useColor)}`;
        }
      }
    } else if (mergedMeta.err === undefined && mergedMeta.error === undefined) {
      mergedMeta.err = String(err);
    }
  }

  const ts = paint(formatTimestamp(), GRAY, useColor);
  const lvl = paint(spec.label, spec.color, useColor);
  const tg = paint(paddedTag, tagColor(normalizedTag), useColor);
  const msg =
    level === "error"
      ? paint(message, RED, useColor)
      : level === "warn"
        ? paint(message, YELLOW, useColor)
        : level === "ok"
          ? message
          : message;
  const line = `${ts}  ${lvl}  ${tg}${msg}${formatMeta(mergedMeta, useColor)}${stack}\n`;

  const out = spec.stream === "stderr" ? process.stderr : process.stdout;
  safeWrite(out, line);
}

/**
 * Create a scoped logger bound to a single uppercase tag.
 * @param {string} tag
 */
function createLogger(tag) {
  const normalized = String(tag || "APP").toUpperCase();
  return {
    tag: normalized,
    /** @param {string} message @param {LogMeta} [meta] */
    debug: (message, meta) => writeLog("debug", normalized, message, meta),
    /** @param {string} message @param {LogMeta} [meta] */
    info: (message, meta) => writeLog("info", normalized, message, meta),
    /** @param {string} message @param {LogMeta} [meta] */
    ok: (message, meta) => writeLog("ok", normalized, message, meta),
    /** @param {string} message @param {LogMeta} [meta] */
    stage: (message, meta) => writeLog("stage", normalized, message, meta),
    /** @param {string} message @param {LogMeta} [meta] */
    prog: (message, meta) => writeLog("prog", normalized, message, meta),
    /** @param {string} message @param {LogMeta} [meta] @param {unknown} [err] */
    warn: (message, meta, err) => writeLog("warn", normalized, message, meta, err),
    /** @param {string} message @param {LogMeta} [meta] @param {unknown} [err] */
    error: (message, meta, err) => writeLog("error", normalized, message, meta, err),
    /**
     * Log an HTTP request summary line with colorized status and elapsed duration.
     * @param {LogLevel} level
     * @param {string} method
     * @param {string} pathname
     * @param {number} status
     * @param {number} durationMs
     * @param {LogMeta} [meta]
     */
    http: (level, method, pathname, status, durationMs, meta) => {
      const useColor = colorsEnabled();
      const methodLabel = paint(method.padEnd(6, " "), BOLD, useColor);
      const arrow = paint("→", GRAY, useColor);
      const statusLabel = colorStatus(status, useColor);
      const elapsed = paint(`(${formatDuration(durationMs)})`, GRAY, useColor);
      writeLog(
        level,
        normalized,
        `${methodLabel} ${pathname} ${arrow} ${statusLabel} ${elapsed}`,
        meta,
      );
    },
    /** Start a monotonic timer returning elapsed milliseconds. */
    timer: () => {
      const start = performance.now();
      return () => performance.now() - start;
    },
  };
}

const logger = createLogger("APP");

module.exports = {
  createLogger,
  logger,
  log: writeLog,
  raw,
  isFormattedLogLine,
  stripAnsi,
  formatBytes,
  formatDuration,
  truncate,
  colorStatus,
  colorsEnabled,
};
