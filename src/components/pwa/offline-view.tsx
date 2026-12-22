"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Home,
  RefreshCw,
  Server,
  ServerOff,
  Settings,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useConnectivityStore } from "@/store/connectivity-store";
import { useDownloadStore } from "@/store/download-store";
import { cn } from "@/lib/utils";

export function OfflineView() {
  const router = useRouter();
  const { isOnline, serverStatus, lastCheckedAt, lastError, checkServer } =
    useConnectivityStore();
  const loadDownloads = useDownloadStore((s) => s.load);

  const isChecking = serverStatus === "checking";
  const isRecovered = isOnline && serverStatus === "online";
  const isNetworkOffline = !isOnline;

  const handleRetry = async () => {
    const ok = await checkServer();
    if (ok) {
      void loadDownloads();
    }
  };

  const checkedLabel = lastCheckedAt
    ? new Date(lastCheckedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "Not yet";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center justify-center py-6 sm:py-12">
      <Card
        className={cn(
          "w-full border backdrop-blur-md",
          isRecovered
            ? "border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/20"
            : isNetworkOffline
              ? "border-amber-500/30 bg-amber-500/5 dark:bg-amber-950/20"
              : "border-red-500/30 bg-red-500/5 dark:bg-red-950/20",
        )}
      >
        <CardHeader className="gap-3">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-xl border",
                isRecovered
                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                  : isNetworkOffline
                    ? "border-amber-500/30 bg-amber-500/15 text-amber-600 dark:text-amber-300"
                    : "border-red-500/30 bg-red-500/15 text-red-600 dark:text-red-300",
              )}
            >
              {isRecovered ? (
                <CheckCircle2 className="size-5" aria-hidden />
              ) : isNetworkOffline ? (
                <WifiOff className="size-5" aria-hidden />
              ) : (
                <ServerOff className="size-5" aria-hidden />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-lg">
                {isRecovered
                  ? "Connection restored"
                  : isNetworkOffline
                    ? "Network unavailable"
                    : "Server unavailable"}
              </CardTitle>
              <CardDescription className="wrap-anywhere">
                {isRecovered
                  ? "Your device is online and the m3u8 Downloader server is responding normally."
                  : isNetworkOffline
                    ? "Your device does not appear to be connected to a network right now."
                    : lastError ||
                      "The m3u8 Downloader server could not be reached. It may be stopped, restarting, or blocked by a proxy."}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-lg border bg-background/60 px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                {isOnline ? (
                  <Wifi className="size-3.5" />
                ) : (
                  <WifiOff className="size-3.5" />
                )}
                Network
              </span>
              <Badge
                variant="outline"
                className={
                  isOnline
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                }
              >
                {isOnline ? "Online" : "Offline"}
              </Badge>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border bg-background/60 px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                {serverStatus === "online" ? (
                  <Server className="size-3.5" />
                ) : (
                  <ServerOff className="size-3.5" />
                )}
                Server
              </span>
              <Badge
                variant="outline"
                className={
                  serverStatus === "online"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : serverStatus === "checking"
                      ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                      : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                }
              >
                {serverStatus === "online"
                  ? "Reachable"
                  : serverStatus === "checking"
                    ? "Checking…"
                    : "Unreachable"}
              </Badge>
            </div>
          </div>

          <div className="rounded-lg border bg-background/50 p-3 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">What you can check</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                Confirm Wi-Fi, Ethernet, mobile data, or Tailscale VPN is
                active.
              </li>
              <li>
                Verify the <code className="font-mono">m3u8-downloader</code>{" "}
                server or Docker container is running.
              </li>
              <li>
                If using a reverse proxy or subpath URL, confirm it forwards
                requests to port 38478.
              </li>
            </ul>
            <p className="mt-2 font-mono text-[11px] opacity-80">
              Last checked: {checkedLabel}
            </p>
          </div>
        </CardContent>

        <CardFooter className="flex flex-wrap gap-2">
          {isRecovered ? (
            <Button type="button" onClick={() => router.push("/")}>
              <Home className="size-4" />
              Return to downloads
            </Button>
          ) : (
            <Button
              type="button"
              disabled={isChecking}
              onClick={() => void handleRetry()}
            >
              <RefreshCw
                className={cn("size-4", isChecking && "animate-spin")}
              />
              {isChecking ? "Checking…" : "Try again"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => window.location.reload()}
          >
            Reload page
          </Button>
          <Button asChild variant="outline">
            <Link href="/">
              <Home className="size-4" />
              Home
            </Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/settings">
              <Settings className="size-4" />
              Settings
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
