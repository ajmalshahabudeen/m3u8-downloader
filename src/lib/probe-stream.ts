import { createLogger, formatDuration } from "@logger";
import type { ProbeResult } from "@/types/download";
import { parseJsonStdout, runPython } from "@/lib/python-runner";

const probeLog = createLogger("PROBE");

type PythonProbe = ProbeResult & { error?: string };

/** Server-side probe of m3u8 master/media playlists via Python. */
export async function probeStreamUrl(
  inputUrl: string,
  referer?: string | null,
): Promise<ProbeResult> {
  const url = inputUrl.trim();
  if (!url) throw new Error("Enter a valid URL");

  const args = ["--url", url];
  const ref = referer?.trim();
  if (ref) args.push("--referer", ref);

  const stopTimer = probeLog.timer();
  probeLog.info("Probing HLS playlist", { url, hasReferer: Boolean(ref) });

  const { code, stdout, stderr } = await runPython("probe_stream.py", args, {
    timeoutMs: 45_000,
  });

  let payload: PythonProbe;
  try {
    payload = parseJsonStdout<PythonProbe>(stdout);
  } catch {
    const errMsg =
      stderr.trim() || `probe_stream.py returned invalid JSON (exit ${code})`;
    probeLog.error("Probe failed (invalid output)", {
      url,
      code,
      duration: formatDuration(stopTimer()),
      err: errMsg,
    });
    throw new Error(errMsg);
  }

  if (payload.error) {
    probeLog.warn("Probe returned error", {
      url,
      duration: formatDuration(stopTimer()),
      err: payload.error,
    });
    throw new Error(payload.error);
  }

  const result: ProbeResult = {
    url: payload.url,
    isMaster: Boolean(payload.isMaster),
    variants: Array.isArray(payload.variants) ? payload.variants : [],
    warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
  };

  probeLog.ok("Probe complete", {
    url,
    isMaster: result.isMaster,
    variants: result.variants.length,
    warnings: result.warnings.length,
    duration: formatDuration(stopTimer()),
  });

  return result;
}
