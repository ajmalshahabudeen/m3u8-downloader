"use client";

import { useEffect, useRef } from "react";
import { fileDownloadUrl, getAppRootPath, withBasePath } from "@/lib/api";
import {
  buildProgressBar,
  showPwaNotification,
} from "@/lib/pwa-notifications";
import { useDownloadStore } from "@/store/download-store";
import {
  type BeforeInstallPromptEvent,
  usePwaStore,
} from "@/store/pwa-store";
import { useSettingsStore } from "@/store/settings-store";
import type { DownloadRecord } from "@/types/download";

interface TrackedDownload {
  status: DownloadRecord["status"];
  stage: string;
  progress: number;
  fileMissing: boolean;
  lastProgressNotifiedAt: number;
  lastProgressNotifiedValue: number;
}

const PROGRESS_STEP_PERCENT = 10;
const PROGRESS_MIN_INTERVAL_MS = 1500;

function isActiveStatus(status: DownloadRecord["status"]) {
  return status !== "COMPLETED" && status !== "FAILED";
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const mediaMatch = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const iosStandalone =
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mediaMatch || iosStandalone);
}

function compactError(error: string | null): string {
  if (!error?.trim()) return "The download could not be completed.";
  const firstLine = error.split(/\r?\n/)[0]?.trim() || error.trim();
  return firstLine.length > 140 ? `${firstLine.slice(0, 139)}…` : firstLine;
}

export function PwaManager() {
  const initializedRef = useRef(false);
  const trackedRef = useRef<Map<string, TrackedDownload>>(new Map());

  // Rehydrate persisted client settings cleanly after mount to avoid SSR mismatches.
  useEffect(() => {
    void useSettingsStore.persist.rehydrate();
  }, []);

  // Register Service Worker & track installability / standalone state.
  useEffect(() => {
    const pwaStore = usePwaStore.getState();
    pwaStore.setInstalled(isStandaloneMode());

    const displayModeQuery = window.matchMedia?.("(display-mode: standalone)");
    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      usePwaStore.getState().setInstalled(event.matches);
    };
    displayModeQuery?.addEventListener?.("change", handleDisplayModeChange);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      usePwaStore
        .getState()
        .setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      usePwaStore.getState().setInstalled(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    let refreshing = false;
    const handleControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    if (!("serviceWorker" in navigator)) {
      pwaStore.setSwState({ swStatus: "unsupported", swError: null });
    } else {
      pwaStore.setSwState({ swStatus: "registering", swError: null });
      const swUrl = withBasePath("/sw.js");
      const swScope = getAppRootPath();
      const expectedScopeUrl = new URL(swScope, window.location.origin).href;

      navigator.serviceWorker
        .register(swUrl, { scope: swScope })
        .then((registration) => {
          // Remove superseded trailing-slash subpath registration (e.g. /videodownloader/).
          if (swScope !== "/" && navigator.serviceWorker.getRegistrations) {
            const legacyTrailingScope = `${expectedScopeUrl}/`;
            void navigator.serviceWorker.getRegistrations().then((regs) => {
              for (const reg of regs) {
                if (
                  reg !== registration &&
                  reg.scope === legacyTrailingScope
                ) {
                  void reg.unregister();
                }
              }
            });
          }

          const trackWaiting = (worker: ServiceWorker | null) => {
            if (!worker) return;
            usePwaStore.getState().setSwState({
              registration,
              waitingWorker: worker,
              swStatus: "update-available",
              swError: null,
            });
          };

          if (registration.waiting && navigator.serviceWorker.controller) {
            trackWaiting(registration.waiting);
          } else {
            usePwaStore.getState().setSwState({
              registration,
              swStatus: "ready",
              swError: null,
            });
          }

          registration.addEventListener("updatefound", () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (
                installing.state === "installed" &&
                navigator.serviceWorker.controller
              ) {
                trackWaiting(installing);
              }
            });
          });
        })
        .catch((error) => {
          usePwaStore.getState().setSwState({
            swStatus: "error",
            swError:
              error instanceof Error
                ? error.message
                : "Failed to register service worker.",
          });
        });

      navigator.serviceWorker.addEventListener(
        "controllerchange",
        handleControllerChange,
      );
    }

    return () => {
      displayModeQuery?.removeEventListener?.("change", handleDisplayModeChange);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          handleControllerChange,
        );
      }
    };
  }, []);

  // Watch live download queue and emit PWA notifications according to user settings.
  useEffect(() => {
    const processDownloads = (downloads: DownloadRecord[], loading: boolean) => {
      if (loading && !initializedRef.current) return;

      const tracked = trackedRef.current;

      // Seed existing records on first snapshot so old jobs never trigger alerts.
      if (!initializedRef.current) {
        initializedRef.current = true;
        const now = Date.now();
        for (const item of downloads) {
          tracked.set(item.id, {
            status: item.status,
            stage: item.stage,
            progress: item.progress,
            fileMissing: Boolean(item.fileMissing),
            lastProgressNotifiedAt: now,
            lastProgressNotifiedValue: item.progress,
          });
        }
        return;
      }

      const settings = useSettingsStore.getState();
      const canNotify =
        settings.notificationsEnabled &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted" &&
        (!settings.notifyOnlyInBackground || document.hidden);

      const seenIds = new Set<string>();
      const now = Date.now();
      const homeUrl = getAppRootPath();

      for (const item of downloads) {
        seenIds.add(item.id);
        const prev = tracked.get(item.id);
        const fileMissing = Boolean(item.fileMissing);

        if (!prev) {
          tracked.set(item.id, {
            status: item.status,
            stage: item.stage,
            progress: item.progress,
            fileMissing,
            lastProgressNotifiedAt: now,
            lastProgressNotifiedValue: item.progress,
          });

          if (canNotify && settings.notifyProgress && isActiveStatus(item.status)) {
            void showPwaNotification(item.title, {
              body: `${item.stageLabel || "Queued"} · ${buildProgressBar(item.progress)} ${item.progress}%`,
              tag: `download-${item.id}`,
              renotify: false,
              silent: true,
              data: { url: homeUrl },
            });
          } else if (
            canNotify &&
            settings.notifyCompletion &&
            item.status === "COMPLETED" &&
            !fileMissing
          ) {
            void showPwaNotification("Download complete", {
              body: `${item.title} (${item.format.toUpperCase()}) is ready to save.`,
              tag: `download-${item.id}`,
              renotify: true,
              silent: false,
              data: { url: homeUrl, fileUrl: fileDownloadUrl(item.id) },
              actions: [
                { action: "save", title: "Save file" },
                { action: "open", title: "Open app" },
              ],
            });
          }
          continue;
        }

        const transitionedToComplete =
          prev.status !== "COMPLETED" &&
          item.status === "COMPLETED" &&
          !fileMissing;
        const transitionedToFailed =
          (prev.status !== "FAILED" && item.status === "FAILED") ||
          (!prev.fileMissing && fileMissing);
        const stageChanged =
          prev.status !== item.status || prev.stage !== item.stage;
        const progressDelta = Math.abs(
          item.progress - prev.lastProgressNotifiedValue,
        );

        let lastNotifiedAt = prev.lastProgressNotifiedAt;
        let lastNotifiedValue = prev.lastProgressNotifiedValue;

        if (canNotify && settings.notifyCompletion && transitionedToComplete) {
          lastNotifiedAt = now;
          lastNotifiedValue = 100;
          void showPwaNotification("Download complete", {
            body: `${item.title} (${item.format.toUpperCase()}) is ready to save.`,
            tag: `download-${item.id}`,
            renotify: true,
            silent: false,
            data: { url: homeUrl, fileUrl: fileDownloadUrl(item.id) },
            actions: [
              { action: "save", title: "Save file" },
              { action: "open", title: "Open app" },
            ],
          });
        } else if (
          canNotify &&
          settings.notifyCompletion &&
          transitionedToFailed
        ) {
          lastNotifiedAt = now;
          lastNotifiedValue = item.progress;
          void showPwaNotification("Download failed", {
            body: `${item.title}: ${
              fileMissing
                ? "Saved file is missing from server storage."
                : compactError(item.error)
            }`,
            tag: `download-${item.id}`,
            renotify: true,
            silent: false,
            data: { url: homeUrl },
          });
        } else if (
          canNotify &&
          settings.notifyProgress &&
          isActiveStatus(item.status) &&
          (stageChanged ||
            (progressDelta >= PROGRESS_STEP_PERCENT &&
              now - prev.lastProgressNotifiedAt >= PROGRESS_MIN_INTERVAL_MS))
        ) {
          lastNotifiedAt = now;
          lastNotifiedValue = item.progress;
          void showPwaNotification(`${item.title} (${item.progress}%)`, {
            body: `${item.stageLabel || item.status} · ${buildProgressBar(item.progress)} ${item.progress}%`,
            tag: `download-${item.id}`,
            renotify: false,
            silent: true,
            data: { url: homeUrl },
          });
        }

        tracked.set(item.id, {
          status: item.status,
          stage: item.stage,
          progress: item.progress,
          fileMissing,
          lastProgressNotifiedAt: lastNotifiedAt,
          lastProgressNotifiedValue: lastNotifiedValue,
        });
      }

      for (const id of tracked.keys()) {
        if (!seenIds.has(id)) {
          tracked.delete(id);
        }
      }
    };

    const initial = useDownloadStore.getState();
    processDownloads(initial.downloads, initial.loading);

    return useDownloadStore.subscribe((state) => {
      processDownloads(state.downloads, state.loading);
    });
  }, []);

  return null;
}
