"use client";

import { create } from "zustand";
import { withBasePath } from "@/lib/api";
import { useDownloadStore } from "@/store/download-store";

export type ServerStatus = "unknown" | "checking" | "online" | "unreachable";

interface ConnectivityState {
  isOnline: boolean;
  serverStatus: ServerStatus;
  lastCheckedAt: string | null;
  lastError: string | null;
  retryAttempt: number;
  dismissedKey: string | null;
  checkServer: (options?: { silent?: boolean }) => Promise<boolean>;
  setOnline: (online: boolean) => void;
  markServerOnline: () => void;
  dismiss: () => void;
}

let activeCheck: Promise<boolean> | null = null;

function currentIssueKey(state: Pick<ConnectivityState, "isOnline" | "serverStatus">) {
  if (!state.isOnline) return "offline";
  if (state.serverStatus === "unreachable") return "server-unreachable";
  return null;
}

export const useConnectivityStore = create<ConnectivityState>((set, get) => ({
  isOnline: true,
  serverStatus: "unknown",
  lastCheckedAt: null,
  lastError: null,
  retryAttempt: 0,
  dismissedKey: null,

  setOnline: (online) => {
    const prev = get();
    if (prev.isOnline === online) return;
    set({
      isOnline: online,
      ...(online
        ? { lastError: null, retryAttempt: 0 }
        : {
            serverStatus: "unreachable",
            lastError: "No network connection detected on this device.",
            lastCheckedAt: new Date().toISOString(),
            dismissedKey: null,
          }),
    });
  },

  markServerOnline: () => {
    const prev = get();
    if (
      prev.isOnline &&
      prev.serverStatus === "online" &&
      prev.lastError === null &&
      prev.retryAttempt === 0
    ) {
      return;
    }
    set({
      isOnline: true,
      serverStatus: "online",
      lastCheckedAt: new Date().toISOString(),
      lastError: null,
      retryAttempt: 0,
      dismissedKey: null,
    });
  },

  dismiss: () => {
    const key = currentIssueKey(get());
    if (key) set({ dismissedKey: key });
  },

  checkServer: async (options) => {
    if (activeCheck) return activeCheck;

    const browserOnline =
      typeof navigator !== "undefined" ? navigator.onLine : true;

    if (!browserOnline) {
      set({
        isOnline: false,
        serverStatus: "unreachable",
        lastCheckedAt: new Date().toISOString(),
        lastError: "No network connection detected on this device.",
      });
      return false;
    }

    if (!options?.silent) {
      set({ serverStatus: "checking", isOnline: true });
    }

    activeCheck = (async () => {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 5000);
        try {
          const response = await fetch(withBasePath("/api/health"), {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok) {
            set((state) => ({
              isOnline: true,
              serverStatus: "unreachable",
              lastCheckedAt: new Date().toISOString(),
              lastError: `Server responded with HTTP ${response.status}.`,
              retryAttempt: state.retryAttempt + 1,
            }));
            return false;
          }
          set({
            isOnline: true,
            serverStatus: "online",
            lastCheckedAt: new Date().toISOString(),
            lastError: null,
            retryAttempt: 0,
            dismissedKey: null,
          });
          return true;
        } finally {
          window.clearTimeout(timer);
        }
      } catch (error) {
        const stillOnline =
          typeof navigator !== "undefined" ? navigator.onLine : true;
        const message = !stillOnline
          ? "No network connection detected on this device."
          : error instanceof DOMException && error.name === "AbortError"
            ? "Connection to the server timed out."
            : "Could not reach the m3u8 Downloader server.";
        set((state) => ({
          isOnline: stillOnline,
          serverStatus: "unreachable",
          lastCheckedAt: new Date().toISOString(),
          lastError: message,
          retryAttempt: state.retryAttempt + 1,
        }));
        return false;
      } finally {
        activeCheck = null;
      }
    })();

    return activeCheck;
  },
}));

/** Root connectivity monitor mounted once by Providers. */
export function startConnectivityMonitor() {
  let stopped = false;
  let retryTimer: number | undefined;
  let lastReconnectCheck = 0;

  const clearRetryTimer = () => {
    if (retryTimer !== undefined) {
      window.clearTimeout(retryTimer);
      retryTimer = undefined;
    }
  };

  const scheduleRetryIfNeeded = () => {
    clearRetryTimer();
    if (stopped || document.hidden) return;
    const { isOnline, serverStatus, retryAttempt } =
      useConnectivityStore.getState();
    if (!isOnline || serverStatus === "unreachable") {
      const delay = Math.min(30000, 5000 * 2 ** Math.min(retryAttempt, 3));
      retryTimer = window.setTimeout(async () => {
        if (stopped || document.hidden) return;
        const ok = await useConnectivityStore
          .getState()
          .checkServer({ silent: true });
        if (ok) {
          void useDownloadStore.getState().load();
        } else {
          scheduleRetryIfNeeded();
        }
      }, delay);
    }
  };

  const handleOnline = async () => {
    useConnectivityStore.getState().setOnline(true);
    const ok = await useConnectivityStore.getState().checkServer();
    if (ok) {
      void useDownloadStore.getState().load();
    } else {
      scheduleRetryIfNeeded();
    }
  };

  const handleOffline = () => {
    useConnectivityStore.getState().setOnline(false);
    clearRetryTimer();
  };

  const handleVisibility = () => {
    if (document.hidden) {
      clearRetryTimer();
      return;
    }
    const { serverStatus } = useConnectivityStore.getState();
    if (serverStatus === "unreachable") {
      void useConnectivityStore.getState().checkServer().then((ok) => {
        if (ok) void useDownloadStore.getState().load();
        else scheduleRetryIfNeeded();
      });
    }
  };

  useConnectivityStore.getState().setOnline(navigator.onLine);
  if (navigator.onLine) {
    void useConnectivityStore.getState().checkServer({ silent: true }).then((ok) => {
      if (!ok) scheduleRetryIfNeeded();
    });
  }

  let prevConnection = useDownloadStore.getState().connection;
  const unsubDownloads = useDownloadStore.subscribe((state) => {
    if (state.connection === prevConnection) return;
    prevConnection = state.connection;
    if (state.connection === "live") {
      clearRetryTimer();
      useConnectivityStore.getState().markServerOnline();
    } else if (state.connection === "reconnecting") {
      const now = Date.now();
      if (now - lastReconnectCheck < 3000) return;
      lastReconnectCheck = now;
      void useConnectivityStore.getState().checkServer({ silent: true }).then((ok) => {
        if (!ok) scheduleRetryIfNeeded();
      });
    }
  });

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  document.addEventListener("visibilitychange", handleVisibility);

  return () => {
    stopped = true;
    clearRetryTimer();
    unsubDownloads();
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}
