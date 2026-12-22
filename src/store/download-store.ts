"use client";

import { create } from "zustand";
import type { DownloadRecord } from "@/types/download";
import {
  createBatchDownloads,
  createDownload,
  deleteBatchDownloads,
  deleteDownload,
  fetchDownloads,
  getApiErrorMessage,
  retryDownload,
  withBasePath,
  type CreateDownloadPayload,
} from "@/lib/api";

interface DownloadState {
  downloads: DownloadRecord[];
  loading: boolean;
  error: string | null;
  connection: "connecting" | "live" | "reconnecting";
  addCreated: (downloads: DownloadRecord[]) => void;
  load: () => Promise<void>;
  addOne: (payload: CreateDownloadPayload) => Promise<DownloadRecord>;
  addMany: (items: CreateDownloadPayload[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
  removeMany: (ids?: string[]) => Promise<void>;
  retry: (id: string) => Promise<void>;
}

export const useDownloadStore = create<DownloadState>((set, get) => ({
  downloads: [],
  loading: true,
  error: null,
  connection: "connecting",

  // The worker may already have advanced the job before the POST returns.
  addCreated: (created) => set(({ downloads }) => {
    const known = new Set(downloads.map((item) => item.id));
    return {
      downloads: [...created.filter((item) => !known.has(item.id)), ...downloads].slice(0, 100),
    };
  }),

  load: async () => {
    const previous = get().downloads;
    set({ loading: true, error: null });
    try {
      const downloads = await fetchDownloads();
      set({ downloads: get().downloads === previous ? downloads : get().downloads, loading: false });
    } catch (error) {
      if (get().connection === "live") return;
      set({
        loading: false,
        error: getApiErrorMessage(error, "Failed to load downloads"),
      });
    }
  },

  addOne: async (payload) => {
    const download = await createDownload(payload);
    get().addCreated([download]);
    return download;
  },

  addMany: async (items) => {
    const created = await createBatchDownloads(items);
    get().addCreated(created);
  },

  remove: async (id) => {
    await deleteDownload(id);
    set({ downloads: get().downloads.filter((d) => d.id !== id) });
  },

  removeMany: async (ids) => {
    await deleteBatchDownloads(ids);
    if (!ids || ids.length === 0) {
      set({ downloads: [] });
    } else {
      const setIds = new Set(ids);
      set({ downloads: get().downloads.filter((d) => !setIds.has(d.id)) });
    }
  },

  retry: async (id) => {
    const updated = await retryDownload(id);
    set({
      downloads: get().downloads.map((d) =>
        d.id === id && (d.status === "FAILED" || d.fileMissing) ? updated : d,
      ),
    });
  },
}));

/** One connection for the app, kept across page changes by the root provider. */
export function connectDownloads() {
  const url = new URL(withBasePath("/api/live-downloads"), window.location.origin);
  url.protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  let socket: WebSocket;
  let timeout: number;
  let stopped = false;
  let attempts = 0;

  function reconnect() {
    if (stopped) return;
    window.clearTimeout(timeout);
    useDownloadStore.setState({ connection: "reconnecting" });
    // If a proxy blocks upgrades, keep a usable queue and a manual refresh.
    if (attempts === 0) void useDownloadStore.getState().load();
    timeout = window.setTimeout(open, Math.min(30000, 1000 * 2 ** attempts++));
  }

  function open() {
    try {
      socket = new WebSocket(url);
    } catch {
      reconnect();
      return;
    }
    timeout = window.setTimeout(() => socket.close(), 20000);
    socket.onclose = reconnect;
    socket.onmessage = (event) => {
      if (stopped) return;
      try {
        const { downloads } = JSON.parse(event.data);
        if (!Array.isArray(downloads)) throw new Error("Invalid queue");
        window.clearTimeout(timeout);
        attempts = 0;
        useDownloadStore.setState({ downloads, connection: "live", loading: false, error: null });
      } catch {
        socket.close();
      }
    };
  }

  open();
  return () => {
    stopped = true;
    window.clearTimeout(timeout);
    socket?.close();
  };
}
