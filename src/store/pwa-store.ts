"use client";

import { create } from "zustand";
import { getAppRootPath } from "@/lib/api";
import { clearAppCaches } from "@/lib/pwa-notifications";

export type ServiceWorkerStatus =
  | "unsupported"
  | "registering"
  | "ready"
  | "update-available"
  | "error";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface PwaState {
  swStatus: ServiceWorkerStatus;
  swError: string | null;
  registration: ServiceWorkerRegistration | null;
  waitingWorker: ServiceWorker | null;
  isInstalled: boolean;
  installPrompt: BeforeInstallPromptEvent | null;
  setSwState: (partial: Partial<PwaState>) => void;
  setInstallPrompt: (event: BeforeInstallPromptEvent | null) => void;
  setInstalled: (installed: boolean) => void;
  promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  checkForUpdate: () => Promise<boolean>;
  applyUpdate: () => void;
  clearCache: () => Promise<boolean>;
}

export const usePwaStore = create<PwaState>((set, get) => ({
  swStatus: "registering",
  swError: null,
  registration: null,
  waitingWorker: null,
  isInstalled: false,
  installPrompt: null,

  setSwState: (partial) => set(partial),
  setInstallPrompt: (installPrompt) => set({ installPrompt }),
  setInstalled: (isInstalled) =>
    set({ isInstalled, ...(isInstalled ? { installPrompt: null } : {}) }),

  promptInstall: async () => {
    const promptEvent = get().installPrompt;
    if (!promptEvent) return "unavailable";
    await promptEvent.prompt();
    const result = await promptEvent.userChoice;
    set({
      installPrompt: null,
      isInstalled: result.outcome === "accepted" ? true : get().isInstalled,
    });
    return result.outcome;
  },

  checkForUpdate: async () => {
    const reg =
      get().registration ??
      ("serviceWorker" in navigator
        ? (await navigator.serviceWorker.getRegistration(getAppRootPath())) ??
          null
        : null);
    if (!reg) return false;
    try {
      await reg.update();
      if (reg.waiting) {
        set({
          registration: reg,
          waitingWorker: reg.waiting,
          swStatus: "update-available",
          swError: null,
        });
        return true;
      }
      set({ registration: reg, swStatus: "ready", swError: null });
      return false;
    } catch (error) {
      set({
        swError:
          error instanceof Error ? error.message : "Could not check for updates.",
      });
      return false;
    }
  },

  applyUpdate: () => {
    const waiting = get().waitingWorker;
    if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  },

  clearCache: async () => {
    const cleared = await clearAppCaches();
    if (cleared && get().registration?.active) {
      try {
        await get().registration?.update();
      } catch {
        // Ignore offline update check after cache clear.
      }
    }
    return cleared;
  },
}));
