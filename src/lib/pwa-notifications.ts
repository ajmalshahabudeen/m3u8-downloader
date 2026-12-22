"use client";

import { getAppRootPath, withBasePath } from "@/lib/api";

export type NotificationSupportStatus = NotificationPermission | "unsupported";

export interface PwaNotificationAction {
  action: string;
  title: string;
  icon?: string;
}

export interface PwaNotificationOptions extends NotificationOptions {
  renotify?: boolean;
  actions?: PwaNotificationAction[];
}

export function isNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getNotificationPermission(): NotificationSupportStatus {
  if (!isNotificationSupported()) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationSupportStatus> {
  if (!isNotificationSupported()) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return Notification.requestPermission();
}

export function buildProgressBar(progress: number, width = 10): string {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const filled = Math.round((clamped / 100) * width);
  return `${"▓".repeat(filled)}${"░".repeat(width - filled)}`;
}

/** Shows a notification via the Service Worker when available (required on Android/PWAs). */
export async function showPwaNotification(
  title: string,
  options: PwaNotificationOptions = {},
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== "granted") {
    return false;
  }

  const normalizedOptions: PwaNotificationOptions = {
    icon: withBasePath("/pwa-icon/192"),
    badge: withBasePath("/icon"),
    ...options,
  };

  if ("serviceWorker" in navigator) {
    try {
      const registration =
        (await navigator.serviceWorker.getRegistration(getAppRootPath())) ??
        (await navigator.serviceWorker.ready);
      if (registration?.showNotification) {
        await registration.showNotification(
          title,
          normalizedOptions as NotificationOptions,
        );
        return true;
      }
    } catch {
      // Fall back to window Notification below when SW cannot show it.
    }
  }

  try {
    const { actions: _actions, ...windowSafeOptions } = normalizedOptions;
    void _actions;
    const notification = new Notification(title, windowSafeOptions);
    notification.onclick = () => {
      window.focus();
      const targetUrl =
        typeof windowSafeOptions.data?.url === "string"
          ? windowSafeOptions.data.url
          : undefined;
      if (targetUrl && targetUrl !== window.location.href) {
        window.location.href = targetUrl;
      }
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function clearAppCaches(): Promise<boolean> {
  if (typeof window === "undefined" || !("caches" in window)) return false;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith("m3u8-dl-"))
        .map((key) => caches.delete(key)),
    );
    return true;
  } catch {
    return false;
  }
}
