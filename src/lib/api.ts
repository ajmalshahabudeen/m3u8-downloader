import axios from "axios";
import type { DownloadRecord } from "@/types/download";

const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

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

export function fileDownloadUrl(id: string) {
  return withBasePath(`/api/downloads/${id}/file`);
}
