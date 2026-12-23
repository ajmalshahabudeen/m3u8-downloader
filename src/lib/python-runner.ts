import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  createLogger,
  formatBytes,
  formatDuration,
  isFormattedLogLine,
  raw,
} from "@logger";

const pyLog = createLogger("PYTHON");

const cwd = /* turbopackIgnore: true */ process.cwd();

let cachedPython: string | null = null;

function canImportBs4(bin: string, extraArgs: string[] = []) {
  const r = spawnSync(bin, [...extraArgs, "-c", "import bs4,requests"], {
    encoding: "utf8",
    timeout: 8000,
    windowsHide: true,
  });
  return r.status === 0;
}

export function getPythonBin() {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  if (cachedPython) return cachedPython;

  if (process.platform === "win32") {
    if (canImportBs4("py", ["-3"])) {
      cachedPython = "py -3";
      pyLog.info("Resolved Python binary", { bin: cachedPython });
      return cachedPython;
    }
    for (const c of ["python", "python3"]) {
      if (canImportBs4(c)) {
        cachedPython = c;
        pyLog.info("Resolved Python binary", { bin: cachedPython });
        return c;
      }
    }
    cachedPython = "python";
    pyLog.warn("Falling back to default Python binary (bs4 probe failed)", {
      bin: cachedPython,
    });
    return cachedPython;
  }

  for (const c of ["python3", "python"]) {
    if (canImportBs4(c)) {
      cachedPython = c;
      pyLog.info("Resolved Python binary", { bin: cachedPython });
      return c;
    }
  }
  cachedPython = "python3";
  pyLog.warn("Falling back to default Python binary (bs4 probe failed)", {
    bin: cachedPython,
  });
  return cachedPython;
}

export type PythonScriptName =
  | "extract_stream.py"
  | "download_stream.py"
  | "probe_stream.py"
  | "enqueue_job.py"
  | "all_video_download.py"
  | "classify_media.py";

export function getPythonScript(name: PythonScriptName) {
  const overrideDir = process.env.PYTHON_SCRIPTS_DIR;
  const candidates = [
    overrideDir ? path.join(overrideDir, name) : null,
    path.join(cwd, "python", name),
    path.join(cwd, "scripts", "python", name),
    `/app/python/${name}`,
  ].filter(Boolean) as string[];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  pyLog.error("Python script not found", { script: name, candidates });
  throw new Error(
    `Python script not found: ${name}. Looked in: ${candidates.join(", ")}`,
  );
}

export type PythonRunResult = {
  code: number | null;
  stdout: string;
  stderr: string;
};

function summarizeArgs(args: string[]) {
  const out: string[] = [];
  let maskNext = false;
  for (const arg of args) {
    if (maskNext) {
      out.push(arg ? "[present]" : "");
      maskNext = false;
      continue;
    }
    if (arg === "--cookies") {
      out.push(arg);
      maskNext = true;
      continue;
    }
    out.push(arg.length > 100 ? `${arg.slice(0, 99)}…` : arg);
  }
  return out.join(" ");
}

export function runPython(
  scriptName: PythonScriptName,
  args: string[],
  options?: {
    timeoutMs?: number;
    onStderrLine?: (line: string) => void;
  },
): Promise<PythonRunResult> {
  const binSpec = getPythonBin();
  const script = getPythonScript(scriptName);
  const timeoutMs = options?.timeoutMs ?? 60_000;

  const parts = binSpec.split(/\s+/);
  const command = parts[0]!;
  const prefixArgs = parts.slice(1);
  const stopTimer = pyLog.timer();

  pyLog.info(`Spawning ${scriptName}`, {
    bin: binSpec,
    timeout: formatDuration(timeoutMs),
    args: summarizeArgs(args),
  });

  return new Promise((resolve, reject) => {
    const child = spawn(command, [...prefixArgs, script, ...args], {
      cwd,
      env: process.env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let stderrBuf = "";
    let settled = false;

    const handleStderrLine = (line: string) => {
      const clean = line.replace(/\r$/, "");
      if (!clean.trim()) return;
      if (isFormattedLogLine(clean)) {
        raw(clean);
        return;
      }
      stderr += `${clean}\n`;
      if (options?.onStderrLine) {
        options.onStderrLine(clean);
      }
    };

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      pyLog.error(`${scriptName} timed out`, {
        timeout: formatDuration(timeoutMs),
        elapsed: formatDuration(stopTimer()),
      });
      finish(() =>
        reject(
          new Error(
            `Python ${scriptName} timed out after ${Math.round(timeoutMs / 1000)}s`,
          ),
        ),
      );
    }, timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderrBuf += chunk.toString();
      const lines = stderrBuf.split(/\r?\n/);
      stderrBuf = lines.pop() ?? "";
      for (const line of lines) {
        handleStderrLine(line);
      }
    });

    child.on("error", (err) => {
      pyLog.error(`Failed spawning ${scriptName}`, { bin: binSpec }, err);
      finish(() => reject(err));
    });

    child.on("close", (code) => {
      if (stderrBuf) {
        handleStderrLine(stderrBuf);
        stderrBuf = "";
      }
      const elapsed = stopTimer();
      if (code === 0) {
        pyLog.ok(`${scriptName} exited`, {
          code,
          duration: formatDuration(elapsed),
          stdout: formatBytes(Buffer.byteLength(stdout)),
        });
      } else {
        pyLog.warn(`${scriptName} exited non-zero`, {
          code,
          duration: formatDuration(elapsed),
          stdout: formatBytes(Buffer.byteLength(stdout)),
          stderr: stderr.trim() ? stderr.trim().slice(-240) : undefined,
        });
      }
      finish(() => resolve({ code, stdout, stderr }));
    });
  });
}

export function parseJsonStdout<T>(stdout: string): T {
  const text = stdout.trim();
  if (!text) throw new Error("Python produced empty stdout");

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const last = lines[lines.length - 1] ?? text;

  try {
    return JSON.parse(last) as T;
  } catch {
    return JSON.parse(text) as T;
  }
}
