import axios from "axios";
import type { DownloadRecord } from "@/types/download";

type ApiErrorPayload = {
  error?: string;
  detail?: string;
  details?: {
    formErrors?: string[];
    fieldErrors?: Record<string, string[] | undefined>;
  };
};

export function getApiErrorMessage(
  error: unknown,
  fallback = "Something went wrong",
): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as ApiErrorPayload | undefined;
    const fieldMsg = data?.details?.fieldErrors
      ? Object.values(data.details.fieldErrors)
          .flat()
          .find((m): m is string => Boolean(m?.trim()))
      : undefined;
    const formMsg = data?.details?.formErrors?.find((m) => Boolean(m?.trim()));
    const detail = data?.detail?.trim() || fieldMsg || formMsg;
    const primary = data?.error?.trim();

    if (primary && detail && !primary.includes(detail)) {
      return `${primary}: ${detail}`;
    }
    if (detail) return detail;
    if (primary) return primary;
    return error.message || fallback;
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}

export function compactToastError(message: string, maxLength = 160): string {
  const firstLine = message.split(/\r?\n/)[0]?.trim() || message.trim();
  if (firstLine.length <= maxLength) return firstLine;
  return `${firstLine.slice(0, maxLength - 1)}…`;
}

const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

/** App root path without trailing slash for subpaths (matches Next.js trailingSlash: false). */
export function getAppRootPath(): string {
  return BASE_PATH || "/";
}

export function withBasePath(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return BASE_PATH ? `${BASE_PATH}${normalized}` : normalized;
}

export const api = axios.create({
  baseURL: withBasePath("/api"),
  headers: { "Content-Type": "application/json" },
});

export type CreateDownloadPayload = {
  title: string;
  url: string;
  format?: string;
  resolution?: string | null;
  /** Original page URL for CDN Referer header */
  referer?: string | null;
};

export async function fetchDownloads() {
  const { data } = await api.get<{ downloads: DownloadRecord[] }>("/downloads");
  return data.downloads;
}

export async function fetchAllDownloads() {
  const { data } = await api.get<{ downloads: DownloadRecord[] }>("/downloads?all=1");
  return data.downloads;
}

export async function createDownload(payload: CreateDownloadPayload) {
  const { data } = await api.post<{ download: DownloadRecord }>(
    "/downloads",
    payload,
  );
  return data.download;
}

export async function createBatchDownloads(items: CreateDownloadPayload[]) {
  const { data } = await api.post<{ downloads: DownloadRecord[] }>(
    "/downloads",
    { items },
  );
  return data.downloads;
}

export async function deleteDownload(id: string) {
  await api.delete(`/downloads/${id}`);
}

export async function deleteBatchDownloads(ids?: string[]) {
  await api.delete("/downloads", { data: { ids } });
}

export async function retryDownload(id: string) {
  const { data } = await api.patch<{ download: DownloadRecord }>(
    `/downloads/${id}`,
    { action: "retry" },
  );
  return data.download;
}

export async function renameDownload(id: string, title: string) {
  const { data } = await api.patch<{ download: DownloadRecord }>(
    `/downloads/${id}`,
    { action: "rename", title },
  );
  return data.download;
}

export function fileDownloadUrl(id: string) {
  return withBasePath(`/api/downloads/${encodeURIComponent(id)}/file`);
}

export function fileStreamUrl(id: string) {
  return withBasePath(`/api/downloads/${encodeURIComponent(id)}/file?inline=1`);
}

/** Check availability without buffering a large response in the page. */
export async function saveDownload(item: DownloadRecord) {
  const url = fileDownloadUrl(item.id);
  let check: Response;
  try {
    check = await fetch(url, { method: "HEAD", cache: "no-store", redirect: "error" });
  } catch {
    throw new Error("Could not reach the download server. Check your connection and try again.");
  }
  if (check.status === 410 || check.status === 404) {
    throw new Error("This file is no longer in server storage. Queue the video again to create a new copy.");
  }
  if (check.status === 409) throw new Error("The file is still being prepared. Try again shortly.");
  if (!check.ok || !check.headers.get("content-disposition")?.startsWith("attachment")) {
    throw new Error(`The server could not send the file (HTTP ${check.status}). Try again or check server storage.`);
  }

  const link = document.createElement("a");
  link.href = url;
  link.download = item.fileName ?? "";
  document.body.appendChild(link);
  link.click();
  link.remove();
}
