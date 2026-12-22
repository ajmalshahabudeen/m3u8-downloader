"use client";

import Link from "next/link";
import { RefreshCw, ServerOff, Settings, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConnectivityStore } from "@/store/connectivity-store";
import { useDownloadStore } from "@/store/download-store";
import { cn } from "@/lib/utils";

function formatTime(iso: string | null) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return null;
  }
}

export function OfflineBanner() {
  const {
    isOnline,
    serverStatus,
    lastCheckedAt,
    lastError,
    dismissedKey,
    checkServer,
    dismiss,
  } = useConnectivityStore();
  const loadDownloads = useDownloadStore((s) => s.load);

  const issueKey = !isOnline
    ? "offline"
    : serverStatus === "unreachable"
      ? "server-unreachable"
      : null;

  if (!issueKey || dismissedKey === issueKey) return null;

  const isChecking = serverStatus === "checking";
  const isNetworkOffline = !isOnline;
  const checkedTime = formatTime(lastCheckedAt);

  const handleRetry = async () => {
    const ok = await checkServer();
    if (ok) {
      void loadDownloads();
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-4 sm:px-6">
      <div
        role="alert"
        aria-live="assertive"
        className={cn(
          "relative w-full min-w-0 rounded-xl border p-4 backdrop-blur-md transition-colors motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-200",
          isNetworkOffline
            ? "border-amber-500/30 bg-amber-500/10 text-amber-950 dark:border-amber-400/30 dark:bg-amber-950/35 dark:text-amber-50"
            : "border-red-500/30 bg-red-500/10 text-red-950 dark:border-red-400/30 dark:bg-red-950/35 dark:text-red-50",
        )}
      >
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border",
              isNetworkOffline
                ? "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300",
            )}
          >
            {isNetworkOffline ? (
              <WifiOff className="size-4" aria-hidden />
            ) : (
              <ServerOff className="size-4" aria-hidden />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-heading text-sm font-semibold">
                {isNetworkOffline
                  ? "No network connection"
                  : "Server unavailable"}
              </p>
              {checkedTime && (
                <span className="font-mono text-[11px] opacity-75">
                  Checked {checkedTime}
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed opacity-90 [overflow-wrap:anywhere]">
              {isNetworkOffline
                ? "Your device appears to be offline. Reconnect to Wi-Fi or mobile data to queue new downloads and receive live progress updates."
                : lastError ||
                  "Your network is online, but the m3u8 Downloader server could not be reached. Verify that the server container is running."}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isChecking}
                onClick={() => void handleRetry()}
                className={cn(
                  "bg-background/70 backdrop-blur-sm",
                  isNetworkOffline
                    ? "border-amber-500/30 hover:bg-amber-500/15"
                    : "border-red-500/30 hover:bg-red-500/15",
                )}
              >
                <RefreshCw
                  className={cn("size-3.5", isChecking && "animate-spin")}
                />
                {isChecking ? "Checking…" : "Retry connection"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => window.location.reload()}
              >
                Reload page
              </Button>
              <Button asChild size="sm" variant="ghost">
                <Link href="/settings">
                  <Settings className="size-3.5" />
                  Settings
                </Link>
              </Button>
            </div>
          </div>

          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss connection notice"
            className="-m-1 shrink-0 rounded-md p-1.5 opacity-70 transition-opacity hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
