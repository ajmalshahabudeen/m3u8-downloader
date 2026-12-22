"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  RefreshCw,
  Server,
  ServerOff,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  type NotificationSupportStatus,
  getNotificationPermission,
  requestNotificationPermission,
  showPwaNotification,
} from "@/lib/pwa-notifications";
import { withBasePath } from "@/lib/api";
import { useConnectivityStore } from "@/store/connectivity-store";
import { useDownloadStore } from "@/store/download-store";
import { usePwaStore } from "@/store/pwa-store";
import { useSettingsStore } from "@/store/settings-store";

const emptySubscribe = () => () => {};

function permissionBadge(status: NotificationSupportStatus) {
  switch (status) {
    case "granted":
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
        >
          Allowed
        </Badge>
      );
    case "denied":
      return (
        <Badge
          variant="outline"
          className="border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
        >
          Blocked
        </Badge>
      );
    case "default":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
        >
          Not requested
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Unsupported
        </Badge>
      );
  }
}

export function SettingsView() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const {
    notificationsEnabled,
    notifyProgress,
    notifyCompletion,
    notifyOnlyInBackground,
    setNotificationsEnabled,
    setNotifyProgress,
    setNotifyCompletion,
    setNotifyOnlyInBackground,
  } = useSettingsStore();

  const {
    swStatus,
    swError,
    isInstalled,
    installPrompt,
    promptInstall,
    checkForUpdate,
    applyUpdate,
    clearCache,
  } = usePwaStore();

  const { isOnline, serverStatus, lastCheckedAt, checkServer } =
    useConnectivityStore();
  const loadDownloads = useDownloadStore((s) => s.load);

  const [permission, setPermission] = useState<NotificationSupportStatus>(() =>
    mounted ? getNotificationPermission() : "default",
  );
  const [testingNotification, setTestingNotification] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  const currentPermission = mounted ? getNotificationPermission() : permission;
  const effectivePermission =
    currentPermission !== "default" ? currentPermission : permission;

  const handleToggleMasterNotifications = async (checked: boolean) => {
    if (!checked) {
      setNotificationsEnabled(false);
      toast.message("Download notifications disabled");
      return;
    }

    const result = await requestNotificationPermission();
    setPermission(result);

    if (result === "unsupported") {
      toast.error("This browser does not support PWA notifications.");
      return;
    }

    if (result === "denied") {
      setNotificationsEnabled(false);
      toast.error(
        "Notifications are blocked by your browser. Allow them in site settings first.",
      );
      return;
    }

    setNotificationsEnabled(true);
    toast.success("Download notifications enabled");
  };

  const handleSendTest = async () => {
    setTestingNotification(true);
    try {
      const ok = await showPwaNotification("m3u8 Downloader", {
        body: "Notifications are active. You'll receive download progress and completion alerts.",
        tag: "test-notification",
        renotify: true,
        data: { url: withBasePath("/settings") },
      });
      if (ok) {
        toast.success("Test notification sent");
      } else {
        toast.error(
          "Could not display notification. Check browser permission settings.",
        );
      }
    } finally {
      setTestingNotification(false);
    }
  };

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      toast.success("App installation accepted");
    } else if (outcome === "unavailable") {
      toast.message(
        "Use your browser's Install / Add to Home Screen menu option.",
      );
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const hasUpdate = await checkForUpdate();
      if (hasUpdate) {
        toast.success("A new app version is ready. Click Update & reload.");
      } else {
        toast.message("You are running the latest cached version.");
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const cleared = await clearCache();
      if (cleared) {
        toast.success("Offline cache cleared");
      } else {
        toast.error("Cache storage is unavailable in this browser.");
      }
    } finally {
      setClearingCache(false);
    }
  };

  const handleCheckServer = async () => {
    const ok = await checkServer();
    if (ok) {
      void loadDownloads();
      toast.success("Server is reachable");
    } else {
      toast.error("Server could not be reached");
    }
  };

  const notificationsActive =
    mounted && notificationsEnabled && effectivePermission === "granted";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure PWA download notifications, app installation, and offline
          connection status.
        </p>
      </div>

      {/* PWA Notifications */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {notificationsActive ? (
                <Bell className="size-4 text-primary" />
              ) : (
                <BellOff className="size-4 text-muted-foreground" />
              )}
              <CardTitle>Download Notifications</CardTitle>
            </div>
            {mounted && permissionBadge(effectivePermission)}
          </div>
          <CardDescription>
            Receive native PWA notifications for queued downloads, live progress
            updates, completions, and failures.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="toggle-notifications">
                Enable PWA notifications
              </Label>
              <p className="text-xs text-muted-foreground">
                Turns browser/system notifications on or off for downloads.
              </p>
            </div>
            <Switch
              id="toggle-notifications"
              checked={mounted ? notificationsEnabled : false}
              disabled={!mounted || effectivePermission === "unsupported"}
              onCheckedChange={(checked) =>
                void handleToggleMasterNotifications(checked)
              }
            />
          </div>

          {mounted && effectivePermission === "denied" && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs leading-relaxed text-red-900 dark:text-red-200">
              Notification permission is blocked in your browser. Open this
              site&apos;s permissions menu in the address bar, set Notifications
              to <strong>Allow</strong>, and toggle this switch again.
            </div>
          )}

          {mounted && effectivePermission === "unsupported" && (
            <div className="rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
              This browser or context does not expose the Notification API.
              Notifications require HTTPS (or localhost) and, on iOS, installing
              the app to your Home Screen first.
            </div>
          )}

          <Separator />

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label
                  htmlFor="toggle-progress"
                  className={!notificationsActive ? "opacity-60" : undefined}
                >
                  Progress updates
                </Label>
                <p className="text-xs text-muted-foreground">
                  Quietly updates each download&apos;s notification as stages
                  and percentages advance.
                </p>
              </div>
              <Switch
                id="toggle-progress"
                checked={mounted ? notifyProgress : true}
                disabled={!notificationsActive}
                onCheckedChange={setNotifyProgress}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label
                  htmlFor="toggle-completion"
                  className={!notificationsActive ? "opacity-60" : undefined}
                >
                  Completion &amp; failure alerts
                </Label>
                <p className="text-xs text-muted-foreground">
                  Sends an alert with a quick Save action when a file finishes
                  or fails.
                </p>
              </div>
              <Switch
                id="toggle-completion"
                checked={mounted ? notifyCompletion : true}
                disabled={!notificationsActive}
                onCheckedChange={setNotifyCompletion}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label
                  htmlFor="toggle-background-only"
                  className={!notificationsActive ? "opacity-60" : undefined}
                >
                  Only notify when tab is hidden
                </Label>
                <p className="text-xs text-muted-foreground">
                  Suppress notifications while you are actively viewing this
                  page.
                </p>
              </div>
              <Switch
                id="toggle-background-only"
                checked={mounted ? notifyOnlyInBackground : false}
                disabled={!notificationsActive}
                onCheckedChange={setNotifyOnlyInBackground}
              />
            </div>
          </div>

          <Separator />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Verify how notifications appear on this device.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!notificationsActive || testingNotification}
              onClick={() => void handleSendTest()}
            >
              <Bell className="size-3.5" />
              {testingNotification ? "Sending…" : "Send test notification"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* PWA App & Offline Cache */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="size-4 text-primary" />
              <CardTitle>Progressive Web App</CardTitle>
            </div>
            <Badge
              variant="outline"
              className={
                swStatus === "ready" || swStatus === "update-available"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : swStatus === "error"
                    ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                    : "text-muted-foreground"
              }
            >
              {swStatus === "ready"
                ? "Service worker active"
                : swStatus === "update-available"
                  ? "Update ready"
                  : swStatus === "registering"
                    ? "Registering…"
                    : swStatus === "error"
                      ? "SW error"
                      : "Unsupported"}
            </Badge>
          </div>
          <CardDescription>
            Install m3u8 Downloader as a standalone app and manage cached
            offline assets.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {swError && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-900 wrap-anywhere dark:text-red-200">
              {swError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 text-sm">
              <p className="font-medium">
                {isInstalled ? "Installed on this device" : "Run as an app"}
              </p>
              <p className="text-xs text-muted-foreground">
                {isInstalled
                  ? "Running in standalone app mode."
                  : installPrompt
                    ? "Ready to install to your desktop or home screen."
                    : "Use your browser menu (Install app / Add to Home Screen) to install."}
              </p>
            </div>
            {isInstalled ? (
              <Badge
                variant="outline"
                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              >
                <CheckCircle2 className="mr-1 size-3.5" />
                Installed
              </Badge>
            ) : installPrompt ? (
              <Button
                type="button"
                size="sm"
                onClick={() => void handleInstall()}
              >
                <Download className="size-3.5" />
                Install app
              </Button>
            ) : null}
          </div>

          <Separator />

          <div className="flex flex-wrap items-center gap-2">
            {swStatus === "update-available" ? (
              <Button type="button" size="sm" onClick={applyUpdate}>
                <RefreshCw className="size-3.5" />
                Update &amp; reload
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={checkingUpdate || swStatus === "unsupported"}
                onClick={() => void handleCheckUpdate()}
              >
                <RefreshCw
                  className={
                    checkingUpdate ? "size-3.5 animate-spin" : "size-3.5"
                  }
                />
                {checkingUpdate ? "Checking…" : "Check for updates"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={clearingCache}
              onClick={() => void handleClearCache()}
            >
              <Trash2 className="size-3.5" />
              {clearingCache ? "Clearing…" : "Clear offline cache"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Connection & Offline Diagnostics */}
      <Card>
        <CardHeader>
          <CardTitle>Connection Status</CardTitle>
          <CardDescription>
            Check whether your device network and the m3u8 Downloader server are
            reachable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                {isOnline ? (
                  <Wifi className="size-4" />
                ) : (
                  <WifiOff className="size-4" />
                )}
                Device network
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

            <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                {serverStatus === "online" ? (
                  <Server className="size-4" />
                ) : (
                  <ServerOff className="size-4" />
                )}
                App server
              </span>
              <Badge
                variant="outline"
                className={
                  serverStatus === "online"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : serverStatus === "checking"
                      ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                      : serverStatus === "unknown"
                        ? "text-muted-foreground"
                        : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                }
              >
                {serverStatus === "online"
                  ? "Reachable"
                  : serverStatus === "checking"
                    ? "Checking…"
                    : serverStatus === "unknown"
                      ? "Unknown"
                      : "Unreachable"}
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-xs text-muted-foreground">
              Last checked:{" "}
              {lastCheckedAt
                ? new Date(lastCheckedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })
                : "Not yet"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={serverStatus === "checking"}
                onClick={() => void handleCheckServer()}
              >
                <RefreshCw
                  className={
                    serverStatus === "checking"
                      ? "size-3.5 animate-spin"
                      : "size-3.5"
                  }
                />
                Check server
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href="/offline">Offline status page</Link>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
