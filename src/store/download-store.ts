"use client";

import { create } from "zustand";
import type { DownloadRecord } from "@/types/download";
import {
  createBatchDownloads,
  createDownload,
  deleteBatchDownloads,
  deleteDownload,
  fetchAllDownloads,
  fetchDownloads,
  getApiErrorMessage,
  renameDownload,
  retryDownload,
  withBasePath,
  type CreateDownloadPayload,
} from "@/lib/api";

const LIVE_SNAPSHOT_LIMIT = 100;

function mergeLiveIntoHistory(
  live: DownloadRecord[],
  existingHistory: DownloadRecord[],
  historyLoaded: boolean,
): DownloadRecord[] {
  if (!historyLoaded) return live;
  if (live.length < LIVE_SNAPSHOT_LIMIT) return live;

  const liveIds = new Set(live.map((item) => item.id));
  const oldestLiveMs = live.reduce(
    (min, item) => Math.min(min, new Date(item.createdAt).getTime()),
    Infinity,
  );
  const older = existingHistory.filter(
    (item) =>
      !liveIds.has(item.id) &&
      new Date(item.createdAt).getTime() <= oldestLiveMs,
  );
  return [...live, ...older];
}

interface DownloadState {
  downloads: DownloadRecord[];
  history: DownloadRecord[];
  historyLoaded: boolean;
  historyLoading: boolean;
  historyError: string | null;
  loading: boolean;
  error: string | null;
  connection: "connecting" | "live" | "reconnecting";
  addCreated: (downloads: DownloadRecord[]) => void;
  load: () => Promise<void>;
  loadAll: () => Promise<void>;
  addOne: (payload: CreateDownloadPayload) => Promise<DownloadRecord>;
  addMany: (items: CreateDownloadPayload[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
  removeMany: (ids?: string[]) => Promise<void>;
  retry: (id: string) => Promise<void>;
  rename: (id: string, title: string) => Promise<DownloadRecord>;
}

export const useDownloadStore = create<DownloadState>((set, get) => ({
  downloads: [],
  history: [],
  historyLoaded: false,
  historyLoading: false,
  historyError: null,
  loading: true,
  error: null,
  connection: "connecting",

  // The worker may already have advanced the job before the POST returns.
  addCreated: (created) =>
    set(({ downloads, history, historyLoaded }) => {
      const known = new Set(downloads.map((item) => item.id));
      const fresh = created.filter((item) => !known.has(item.id));
      const nextDownloads = [...fresh, ...downloads].slice(0, LIVE_SNAPSHOT_LIMIT);

      const knownHistory = new Set(history.map((item) => item.id));
      const freshHistory = created.filter((item) => !knownHistory.has(item.id));
      const nextHistory = historyLoaded
        ? [...freshHistory, ...history]
        : nextDownloads;

      return {
        downloads: nextDownloads,
        history: nextHistory,
      };
    }),

  load: async () => {
    const previous = get().downloads;
    set({ loading: true, error: null });
    try {
      const downloads = await fetchDownloads();
      set((state) => {
        const nextDownloads = state.downloads === previous ? downloads : state.downloads;
        const autoFull = nextDownloads.length < LIVE_SNAPSHOT_LIMIT;
        const nextHistoryLoaded = state.historyLoaded || autoFull;
        return {
          downloads: nextDownloads,
          history: mergeLiveIntoHistory(nextDownloads, state.history, nextHistoryLoaded),
          historyLoaded: nextHistoryLoaded,
          loading: false,
        };
      });
    } catch (error) {
      if (get().connection === "live") return;
      set({
        loading: false,
        error: getApiErrorMessage(error, "Failed to load downloads"),
      });
    }
  },

  loadAll: async () => {
    set({ historyLoading: true, historyError: null });
    try {
      const all = await fetchAllDownloads();
      set((state) => {
        const liveById = new Map(state.downloads.map((item) => [item.id, item]));
        const allIds = new Set(all.map((item) => item.id));
        const extraLive = state.downloads.filter((item) => !allIds.has(item.id));
        const merged = [
          ...extraLive,
          ...all.map((item) => liveById.get(item.id) ?? item),
        ];
        return {
          history: merged,
          historyLoaded: true,
          historyLoading: false,
          historyError: null,
        };
      });
    } catch (error) {
      set({
        historyLoading: false,
        historyError: getApiErrorMessage(error, "Failed to load full download history"),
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
    set((state) => ({
      downloads: state.downloads.filter((d) => d.id !== id),
      history: state.history.filter((d) => d.id !== id),
    }));
  },

  removeMany: async (ids) => {
    await deleteBatchDownloads(ids);
    if (!ids || ids.length === 0) {
      set({ downloads: [], history: [] });
    } else {
      const setIds = new Set(ids);
      set((state) => ({
        downloads: state.downloads.filter((d) => !setIds.has(d.id)),
        history: state.history.filter((d) => !setIds.has(d.id)),
      }));
    }
  },

  retry: async (id) => {
    const updated = await retryDownload(id);
    const apply = (d: DownloadRecord) =>
      d.id === id && (d.status === "FAILED" || d.fileMissing) ? updated : d;
    set((state) => ({
      downloads: state.downloads.map(apply),
      history: state.history.map(apply),
    }));
  },

  rename: async (id, title) => {
    const updated = await renameDownload(id, title);
    const apply = (d: DownloadRecord) => (d.id === id ? updated : d);
    set((state) => ({
      downloads: state.downloads.map(apply),
      history: state.history.map(apply),
    }));
    return updated;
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
        useDownloadStore.setState((state) => {
          const autoFull = downloads.length < LIVE_SNAPSHOT_LIMIT;
          const nextHistoryLoaded = state.historyLoaded || autoFull;
          return {
            downloads,
            history: mergeLiveIntoHistory(downloads, state.history, nextHistoryLoaded),
            historyLoaded: nextHistoryLoaded,
            connection: "live",
            loading: false,
            error: null,
          };
        });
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
