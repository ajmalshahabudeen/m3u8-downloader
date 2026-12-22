"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface SettingsState {
  notificationsEnabled: boolean;
  notifyProgress: boolean;
  notifyCompletion: boolean;
  notifyOnlyInBackground: boolean;
  setNotificationsEnabled: (enabled: boolean) => void;
  setNotifyProgress: (enabled: boolean) => void;
  setNotifyCompletion: (enabled: boolean) => void;
  setNotifyOnlyInBackground: (enabled: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      notificationsEnabled: false,
      notifyProgress: true,
      notifyCompletion: true,
      notifyOnlyInBackground: false,
      setNotificationsEnabled: (notificationsEnabled) =>
        set({ notificationsEnabled }),
      setNotifyProgress: (notifyProgress) => set({ notifyProgress }),
      setNotifyCompletion: (notifyCompletion) => set({ notifyCompletion }),
      setNotifyOnlyInBackground: (notifyOnlyInBackground) =>
        set({ notifyOnlyInBackground }),
    }),
    {
      name: "m3u8-downloader-settings-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
    },
  ),
);
