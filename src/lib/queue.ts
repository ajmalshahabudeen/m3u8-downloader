import { createLogger, formatDuration } from "@logger";
import { parseJsonStdout, runPython } from "@/lib/python-runner";

const queueLog = createLogger("QUEUE");

export type EnqueueDownloadResult =
  | {
      ok: true;
      type: string;
      tasks: { downloadId: string; taskId: string }[];
      backend: "celery";
    }
  | { ok: false; error: string };

/**
 * Push download job(s) onto Redis via Celery (process-isolated Python workers).
 */
export async function enqueueDownloadJobs(
  ids: string | string[],
  kind: "download" | "all-video" = "download",
): Promise<EnqueueDownloadResult> {
  const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  if (list.length === 0) {
    queueLog.warn("enqueueDownloadJobs called with no IDs", { kind });
    return { ok: false, error: "No download ids" };
  }

  const stopTimer = queueLog.timer();
  queueLog.info("Dispatching job(s) to Celery", {
    kind,
    count: list.length,
    ids: list,
  });

  const args = [
    "--type",
    kind,
    ...list.flatMap((id) => ["--id", id]),
  ];

  try {
    const { code, stdout, stderr } = await runPython("enqueue_job.py", args, {
      timeoutMs: 15_000,
    });
    let payload: EnqueueDownloadResult & { tasks?: unknown };
    try {
      payload = parseJsonStdout(stdout);
    } catch {
      const errMsg =
        stderr.trim() || `enqueue_job.py invalid JSON (exit ${code})`;
      queueLog.error("Failed parsing enqueue_job.py response", {
        kind,
        code,
        duration: formatDuration(stopTimer()),
        err: errMsg,
      });
      return { ok: false, error: errMsg };
    }
    if (!payload.ok) {
      queueLog.warn("Celery enqueue rejected", {
        kind,
        duration: formatDuration(stopTimer()),
        err: payload.error || "enqueue failed",
      });
      return { ok: false, error: payload.error || "enqueue failed" };
    }
    const tasks = (payload as { tasks: { downloadId: string; taskId: string }[] })
      .tasks;
    queueLog.ok("Celery accepted job(s)", {
      kind,
      count: tasks.length,
      duration: formatDuration(stopTimer()),
      tasks: tasks.map((t) => `${t.downloadId}:${t.taskId.slice(0, 8)}`),
    });
    return {
      ok: true,
      type: kind,
      tasks,
      backend: "celery",
    };
  } catch (error) {
    queueLog.error(
      "Celery enqueue threw error",
      { kind, duration: formatDuration(stopTimer()) },
      error,
    );
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function enqueueRequeuePending(): Promise<void> {
  queueLog.info("Requesting Celery requeue-pending sweep");
  try {
    await runPython(
      "enqueue_job.py",
      ["--type", "requeue-pending"],
      { timeoutMs: 15_000 },
    );
    queueLog.ok("requeue-pending task dispatched");
  } catch (error) {
    queueLog.warn("requeue-pending failed", undefined, error);
  }
}
